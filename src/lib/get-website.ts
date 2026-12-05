// src/lib/get-website.ts
import { db } from "@/lib/firebase";
import { doc, getDoc } from "firebase/firestore";
import { unstable_cache } from "next/cache";

export const getWebsiteData = (slug: string) => {
  if (!slug || typeof slug !== "string") return Promise.resolve(null);

  return unstable_cache(
    async () => {
      try {
        const snap = await getDoc(doc(db, "websites", slug));
        return snap.exists() ? snap.data() : null;
      } catch (error) {
        console.error("Error fetching website:", error);
        return null;
      }
    },
    [`website-data-${slug}`],
    {
      tags: [`website-${slug}`],
      revalidate: false,
    }
  )();
};