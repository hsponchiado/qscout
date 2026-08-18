"use client";

import { useEffect, useState } from "react";

/** "never" renders a single static frame (reduced-motion preference, or tab hidden); "always" animates. */
export function useCanvasFrameloop(): "always" | "never" {
  const [frameloop, setFrameloop] = useState<"always" | "never">("always");

  useEffect(() => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setFrameloop(reduceMotion.matches || document.hidden ? "never" : "always");
    update();
    reduceMotion.addEventListener("change", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      reduceMotion.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  return frameloop;
}
