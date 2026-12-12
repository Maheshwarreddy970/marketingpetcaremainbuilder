"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/* ------------------------------------------------------------------ */
/* Config: edit these freely                                           */
/* ------------------------------------------------------------------ */

const VIDEO_ID = "CKsXhMPOwHA"; // https://www.youtube.com/shorts/CKsXhMPOwHA
const YOUTUBE_URL = `https://www.youtube.com/shorts/${VIDEO_ID}`;
const GIF_SRC = "/reviewgif.gif"; // put reviewgif.gif in /public

const CHAPTERS = [
  { time: 0, label: "0:00", title: "Meet Helen Everett (The Dog and Cat Teeth Cleaning Boutique)" },
  { time: 25, label: "0:25", title: "Modern, sleek design & fast load speed" },
  { time: 45, label: "0:45", title: "50% online bookings & ~25% business growth" },
  { time: 69, label: "1:09", title: "Zero-delay support & “website dummy-proof” setup" },
  { time: 108, label: "1:48", title: "Ordering a second website with NexPet Care" },
];

/* ------------------------------------------------------------------ */
/* YouTube IFrame API loader (loaded once, only when the popup opens)  */
/* ------------------------------------------------------------------ */

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<any> | null = null;

function loadYouTubeApi(): Promise<any> {
  if (typeof window === "undefined") return Promise.reject(new Error("no window"));
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      resolve(window.YT);
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = () => {
      ytApiPromise = null;
      reject(new Error("YouTube API failed to load"));
    };
    document.head.appendChild(script);
  });
  return ytApiPromise;
}

/* ------------------------------------------------------------------ */
/* Small pieces                                                        */
/* ------------------------------------------------------------------ */

function PlayIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l11.03-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14Z" />
    </svg>
  );
}

function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Close video"
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gray-100 text-gray-600 transition-colors hover:bg-gray-200 hover:text-gray-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2462EA]"
    >
      <svg width="14" height="14" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */

export default function ReviewVideoBadge() {
  // `mounted` keeps the popup in the DOM while it fades out; `visible` drives the transition.
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [ready, setReady] = useState(false); // YouTube player is ready
  const [started, setStarted] = useState(false); // hides the poster + play button
  const [active, setActive] = useState(0); // current chapter index
  const [progress, setProgress] = useState(0); // 0..1 through the current chapter
  const [error, setError] = useState(false);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const playerWrapRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const chipRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const playerRef = useRef<any>(null);
  const pendingSeekRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | undefined>(undefined);
  const wasMountedRef = useRef(false);

  /* ---------- open / close with a CSS transition ---------- */

  const openModal = useCallback(() => {
    window.clearTimeout(closeTimerRef.current);
    setMounted(true);
  }, []);

  const closeModal = useCallback(() => {
    setVisible(false);
    window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => setMounted(false), 200);
  }, []);

  // Flip `visible` on after the hidden state has painted, so the fade-in actually animates.
  useEffect(() => {
    if (!mounted) return;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setVisible(true);
        dialogRef.current?.focus({ preventScroll: true });
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [mounted]);

  // Give focus back to the card after the popup closes.
  useEffect(() => {
    if (!mounted && wasMountedRef.current) triggerRef.current?.focus({ preventScroll: true });
    wasMountedRef.current = mounted;
  }, [mounted]);

  useEffect(() => () => window.clearTimeout(closeTimerRef.current), []);

  // Escape to close + lock page scroll while open (without the page jumping sideways).
  useEffect(() => {
    if (!mounted) return;
    const html = document.documentElement;
    const body = document.body;
    const prev = {
      htmlOverflow: html.style.overflow,
      bodyOverflow: body.style.overflow,
      bodyPaddingRight: body.style.paddingRight,
    };
    const scrollbar = window.innerWidth - html.clientWidth;
    if (scrollbar > 0) {
      const current = parseFloat(getComputedStyle(body).paddingRight) || 0;
      body.style.paddingRight = `${current + scrollbar}px`;
    }
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeModal();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      html.style.overflow = prev.htmlOverflow;
      body.style.overflow = prev.bodyOverflow;
      body.style.paddingRight = prev.bodyPaddingRight;
      document.removeEventListener("keydown", onKey);
    };
  }, [mounted, closeModal]);

  /* ---------- YouTube player lifecycle ---------- */

  useEffect(() => {
    if (!mounted) return;
    const wrapper = playerWrapRef.current;
    let cancelled = false;
    let player: any = null;

    loadYouTubeApi()
      .then((YT) => {
        if (cancelled || !wrapper) return;
        // YT replaces the element we give it, so hand it a throwaway child
        // (keeps React's own DOM nodes untouched).
        const host = document.createElement("div");
        wrapper.appendChild(host);

        player = new YT.Player(host, {
          videoId: VIDEO_ID,
          width: "100%",
          height: "100%",
          playerVars: {
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            iv_load_policy: 3,
            enablejsapi: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (e: any) => {
              playerRef.current = e.target;
              setReady(true);
              if (pendingSeekRef.current !== null) {
                e.target.seekTo(pendingSeekRef.current, true);
                e.target.playVideo();
                pendingSeekRef.current = null;
              }
            },
            onStateChange: (e: any) => {
              const S = window.YT?.PlayerState;
              if (!S) return;
              if (e.data === S.PLAYING) setStarted(true);
              if (e.data === S.ENDED) setStarted(false); // poster returns, play button = replay
            },
            onError: () => setError(true),
          },
        });
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });

    return () => {
      cancelled = true;
      try {
        player?.destroy?.();
      } catch {}
      playerRef.current = null;
      pendingSeekRef.current = null;
      if (wrapper) wrapper.innerHTML = "";
      setReady(false);
      setStarted(false);
      setError(false);
      setActive(0);
      setProgress(0);
    };
  }, [mounted]);

  // Follow playback: highlight the matching timestamp and fill its progress line.
  useEffect(() => {
    if (!ready) return;
    const id = window.setInterval(() => {
      const p = playerRef.current;
      if (!p?.getCurrentTime) return;
      const t: number = p.getCurrentTime();
      let idx = 0;
      for (let i = 0; i < CHAPTERS.length; i++) if (t + 0.5 >= CHAPTERS[i].time) idx = i;

      const start = CHAPTERS[idx].time;
      const end = idx < CHAPTERS.length - 1 ? CHAPTERS[idx + 1].time : p.getDuration?.() || 0;
      const pct = end > start ? Math.min(1, Math.max(0, (t - start) / (end - start))) : 0;

      setActive(idx);
      setProgress(pct);
    }, 400);
    return () => window.clearInterval(id);
  }, [ready]);

  // Keep the active timestamp in view inside its own list (never scrolls the page).
  useEffect(() => {
    if (!started) return;
    const list = listRef.current;
    const chip = chipRefs.current[active];
    if (!list || !chip) return;
    if (list.scrollWidth > list.clientWidth + 1) {
      list.scrollTo({
        left: chip.offsetLeft - (list.clientWidth - chip.offsetWidth) / 2,
        behavior: "smooth",
      });
    } else if (list.scrollHeight > list.clientHeight + 1) {
      list.scrollTo({
        top: chip.offsetTop - (list.clientHeight - chip.offsetHeight) / 2,
        behavior: "smooth",
      });
    }
  }, [active, started]);

  /* ---------- actions ---------- */

  const seekAndPlay = useCallback((seconds: number) => {
    setStarted(true);
    const p = playerRef.current;
    if (p?.seekTo) {
      p.seekTo(seconds, true);
      p.playVideo();
    } else {
      pendingSeekRef.current = seconds; // player still loading: apply on ready
    }
  }, []);

  const handlePlay = () => {
    setActive(0);
    setProgress(0);
    seekAndPlay(0);
  };

  const handleChapter = (index: number) => {
    setActive(index);
    setProgress(0);
    seekAndPlay(CHAPTERS[index].time);
  };

  /* ---------- render ---------- */

  return (
    <>
      {/* Vertical card, bottom-left. On phones it sits above the dashboard bar. */}
      <button
        ref={triggerRef}
        type="button"
        onClick={openModal}
        aria-haspopup="dialog"
        aria-label="Watch Helen Everett’s review of NexPet Care"
        className="group fixed bottom-[7rem] right-4 z-[9998] w-[5.5rem] overflow-hidden rounded-2xl border border-gray-200 bg-white p-1 text-left shadow-xl transition-all duration-200 hover:-translate-y-0.5 hover:shadow-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2462EA] motion-reduce:transition-none motion-reduce:hover:translate-y-0 md:bottom-6 md:left-6 md:w-[6.75rem]"
      >
        <span className="relative block aspect-[9/16] overflow-hidden rounded-xl bg-gray-100">
          <img
            src={GIF_SRC}
            alt=""
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transform-none"
          />
          <span className="absolute inset-0 bg-[linear-gradient(to_top,rgba(0,0,0,0.65),rgba(0,0,0,0)_55%)]" />
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-[#0A1F4D] shadow-lg transition-transform duration-200 group-hover:scale-110 motion-reduce:transform-none">
              <PlayIcon className="h-3.5 w-3.5 translate-x-px" />
            </span>
          </span>
          <span className="absolute inset-x-0 bottom-0 px-2 pb-2 text-[11px] font-semibold leading-tight text-white">
            Helen’s story
          </span>
        </span>
      </button>

      {/* Popup: always fits the screen, nothing scrolls except the timestamp list itself */}
      {mounted && (
        <div
          className={`fixed inset-0 z-[10000] flex h-[100dvh] items-center justify-center overflow-hidden overscroll-contain bg-black/60 p-3 backdrop-blur-sm transition-opacity duration-200 motion-reduce:transition-none md:p-6 ${
            visible ? "opacity-100" : "opacity-0"
          }`}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
        >
          <div
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label="Helen Everett’s review of NexPet Care"
            className={`relative flex h-full max-h-[46rem] w-full max-w-sm flex-col overflow-hidden rounded-2xl bg-white shadow-2xl outline-none transition-all duration-200 ease-out motion-reduce:transition-none md:h-[min(100%,40rem)] md:max-h-none md:max-w-3xl md:flex-row ${
              visible ? "translate-y-0 scale-100 opacity-100" : "translate-y-4 scale-95 opacity-0"
            }`}
          >
            {/* Phone header (desktop has its own in the side panel) */}
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-gray-100 px-4 py-2.5 md:hidden">
              <div className="min-w-0">
                <h2 className="truncate text-sm font-bold leading-tight text-[#0A1F4D]">Helen Everett</h2>
                <p className="truncate text-xs text-gray-600">The Dog and Cat Teeth Cleaning Boutique</p>
              </div>
              <CloseButton onClick={closeModal} />
            </div>

            {/* Video pane: fills the leftover height; the player itself is always 9:16 */}
            <div className="relative min-h-0 flex-1 bg-black md:aspect-[9/16] md:h-full md:flex-none">
              <div className="absolute inset-y-0 left-1/2 aspect-[9/16] max-w-full -translate-x-1/2 overflow-hidden bg-black">
                <div
                  ref={playerWrapRef}
                  className="absolute inset-0 [&_iframe]:absolute [&_iframe]:inset-0 [&_iframe]:h-full [&_iframe]:w-full"
                />

                {/* Poster + play button */}
                <button
                  type="button"
                  onClick={handlePlay}
                  aria-label="Play video"
                  aria-hidden={started}
                  tabIndex={started ? -1 : 0}
                  className={`group absolute inset-0 flex items-center justify-center bg-black transition-opacity duration-300 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-[#2462EA] motion-reduce:transition-none ${
                    started ? "pointer-events-none opacity-0" : "opacity-100"
                  }`}
                >
                  <img src={GIF_SRC} alt="" className="absolute inset-0 h-full w-full object-cover" />
                  <span className="absolute inset-0 bg-black/20 transition-colors group-hover:bg-black/30" />
                  <span className="relative flex h-16 w-16 items-center justify-center rounded-full bg-white text-[#0A1F4D] shadow-xl ring-8 ring-white/30 transition-transform duration-200 group-hover:scale-110 group-active:scale-95 motion-reduce:transform-none">
                    <PlayIcon className="h-6 w-6 translate-x-0.5" />
                  </span>
                </button>

                {error && (
                  <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-black px-6 text-center">
                    <p className="text-sm text-white">The player couldn’t load.</p>
                    <a
                      href={YOUTUBE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm font-semibold text-white underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                    >
                      Watch it on YouTube
                    </a>
                  </div>
                )}
              </div>
            </div>

            {/* Side panel on desktop, bottom strip on phones */}
            <div className="shrink-0 md:flex md:min-h-0 md:min-w-0 md:flex-1 md:flex-col">
              <div className="hidden items-start justify-between gap-3 px-5 pb-4 pt-5 md:flex">
                <div className="min-w-0">
                  <h2 className="text-base font-bold leading-tight text-[#0A1F4D]">Helen Everett on her new website</h2>
                  <p className="mt-1 text-xs text-gray-600">The Dog and Cat Teeth Cleaning Boutique</p>
                </div>
                <CloseButton onClick={closeModal} />
              </div>

              <p className="hidden px-5 pb-2 text-xs font-semibold text-gray-600 md:block">Jump to a moment</p>

              <ol
                ref={listRef}
                className="relative flex gap-2 overflow-x-auto overscroll-contain px-3 pb-3 pt-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:min-h-0 md:flex-1 md:flex-col md:gap-1 md:overflow-y-auto md:overflow-x-hidden md:px-3 md:pb-4 md:pt-0"
              >
                {CHAPTERS.map((chapter, i) => {
                  const isActive = i === active && started;
                  return (
                    <li key={chapter.time} className="w-[10.5rem] shrink-0 md:w-full md:shrink">
                      <button
                        ref={(el) => {
                          chipRefs.current[i] = el;
                        }}
                        type="button"
                        onClick={() => handleChapter(i)}
                        aria-current={isActive ? "true" : undefined}
                        className={`relative flex h-full w-full flex-col items-start gap-1.5 overflow-hidden rounded-xl border p-2.5 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#2462EA] motion-reduce:transition-none md:flex-row md:gap-3 md:px-3 md:py-2.5 ${
                          isActive
                            ? "border-[#2462EA]/40 bg-[#2462EA]/5"
                            : "border-gray-200 hover:bg-gray-50 md:border-transparent"
                        }`}
                      >
                        <span
                          className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums transition-colors motion-reduce:transition-none ${
                            isActive ? "bg-[#2462EA] text-white" : "bg-[#2462EA]/10 text-[#2462EA]"
                          }`}
                        >
                          {chapter.label}
                        </span>
                        <span
                          className={`line-clamp-3 text-xs leading-4 md:line-clamp-none md:text-sm md:leading-5 ${
                            isActive ? "font-semibold text-[#0A1F4D]" : "text-gray-800"
                          }`}
                        >
                          {chapter.title}
                        </span>

                        {isActive && (
                          <span
                            aria-hidden="true"
                            className="absolute bottom-0 left-0 h-0.5 bg-[#2462EA] transition-[width] duration-[400ms] ease-linear motion-reduce:transition-none"
                            style={{ width: `${progress * 100}%` }}
                          />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
        </div>
      )}
    </>
  );
}