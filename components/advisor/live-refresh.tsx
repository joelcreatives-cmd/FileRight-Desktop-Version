"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Invisible component that keeps advisor data live without a browser reload.
 * - Refreshes when the window regains focus (user tabs back after an import/entry)
 * - Refreshes on a timer while the page is visible (default: every 60 seconds)
 */
export function LiveRefresh({ intervalMs = 60_000 }: { intervalMs?: number }) {
  const router = useRouter();

  useEffect(() => {
    const refresh = () => router.refresh();

    // Tab/window focus: fires when user switches back from another tab
    window.addEventListener("focus", refresh);

    // Periodic: keeps data current while the user stays on the page
    const id = setInterval(refresh, intervalMs);

    return () => {
      window.removeEventListener("focus", refresh);
      clearInterval(id);
    };
  }, [router, intervalMs]);

  return null;
}
