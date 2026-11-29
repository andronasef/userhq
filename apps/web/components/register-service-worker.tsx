"use client";

import * as React from "react";

/** Registers /sw.js (same call as the account page, idempotent) so the installed dashboard app has push ready. */
export function RegisterServiceWorker(): null {
  React.useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((e) => {
      console.error("Service worker registration failed:", e);
    });
  }, []);
  return null;
}
