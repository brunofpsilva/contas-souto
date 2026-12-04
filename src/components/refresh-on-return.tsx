"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Time in the background after which the screen's data counts as old. */
const STALE_AFTER_MS = 5 * 60 * 1000;

/**
 * The app installed on the phone has no reload button, and iOS brings it back as it was when it
 * went to the background. Coming back after a while, the screen asks the server for the latest
 * data again (what is typed in a form stays).
 */
export function RefreshOnReturn() {
  const router = useRouter();
  useEffect(() => {
    let hiddenAt: number | null = null;
    function onVisibilityChange() {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt !== null && Date.now() - hiddenAt >= STALE_AFTER_MS) router.refresh();
      hiddenAt = null;
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [router]);
  return null;
}
