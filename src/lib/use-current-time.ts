"use client";

import { useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
let currentTime: number | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
const getSnapshot = () => currentTime;
const getServerSnapshot = () => null;

export function refreshCurrentTime() {
  currentTime = Date.now();
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (timer === null) {
    refreshCurrentTime();
    timer = setInterval(refreshCurrentTime, 15_000);
    document.addEventListener("visibilitychange", refreshCurrentTime);
    window.addEventListener("focus", refreshCurrentTime);
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size && timer !== null) {
      clearInterval(timer);
      timer = null;
      document.removeEventListener("visibilitychange", refreshCurrentTime);
      window.removeEventListener("focus", refreshCurrentTime);
    }
  };
}

export function useCurrentTime() {
  // The stable server snapshot keeps cached pages from freezing the clock.
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
