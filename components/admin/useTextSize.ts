"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

export type TextSize = "normal" | "large" | "xlarge";

export const TEXT_SIZES: { key: TextSize; label: string; percent: number }[] = [
  { key: "normal", label: "Normal text", percent: 100 },
  { key: "large", label: "Large text", percent: 112.5 },
  { key: "xlarge", label: "Extra large text", percent: 125 },
];

const STORAGE_KEY = "mebp-admin-text";
const DEFAULT_SIZE: TextSize = "large";

const listeners = new Set<() => void>();
let remembered: TextSize | null = null;

function isSize(value: unknown): value is TextSize {
  return value === "normal" || value === "large" || value === "xlarge";
}

function read(): TextSize {
  if (remembered) return remembered;

  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (isSize(stored)) return stored;
  } catch {
    // Storage can be blocked; the default size is used instead.
  }

  return DEFAULT_SIZE;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * The admin's chosen text size. It starts "large" because the admin team
 * includes older users, and is remembered in this browser only.
 */
export function useTextSize(): [TextSize, (size: TextSize) => void] {
  const size = useSyncExternalStore(subscribe, read, () => DEFAULT_SIZE);

  const setSize = useCallback((next: TextSize) => {
    remembered = next;

    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Not saved, but the size still changes for this visit.
    }

    listeners.forEach((listener) => listener());
  }, []);

  // Scales everything: the site's sizes are all in rem, so changing the page
  // root text size makes text, buttons and spacing grow together.
  useEffect(() => {
    const percent =
      TEXT_SIZES.find((item) => item.key === size)?.percent ?? 100;
    const root = document.documentElement;

    root.style.fontSize = `${percent}%`;

    return () => {
      root.style.fontSize = "";
    };
  }, [size]);

  return [size, setSize];
}
