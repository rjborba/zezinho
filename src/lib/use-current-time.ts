"use client";

import { useSyncExternalStore } from "react";

const TICK_MS = 15_000;
const listeners = new Set<() => void>();
let currentTime: number | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const getSnapshot = () => currentTime;
const getServerSnapshot = () => null;

export function refreshCurrentTime(now = Date.now()) {
  if (now === currentTime) return;
  currentTime = now;
  listeners.forEach((listener) => listener());
}

function syncClock() {
  clearTimeout(timer);
  timer = undefined;
  if (document.hidden) return;
  const now = Date.now();
  // Align to wall-clock boundaries so an HH:mm dose updates at :00.
  timer = setTimeout(syncClock, TICK_MS - (now % TICK_MS));
  refreshCurrentTime(now);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    syncClock();
    document.addEventListener("visibilitychange", syncClock);
    window.addEventListener("focus", syncClock);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size) return;
    clearTimeout(timer);
    timer = undefined;
    document.removeEventListener("visibilitychange", syncClock);
    window.removeEventListener("focus", syncClock);
  };
}

export function useCurrentTime() {
  // The stable server snapshot keeps cached pages from freezing the clock.
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
