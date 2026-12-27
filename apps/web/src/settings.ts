import { useState } from "react";

/** ブラウザごとの設定。ほかの人には影響しない */
export interface Settings {
  fontSize: 12 | 14 | 16;
  animation: boolean;
  html: boolean;
  fit: boolean;
}
const KEY = "anken-sugoroku:settings";
const DEFAULTS: Settings = { fontSize: 14, animation: true, html: true, fit: true };

export function useSettings(): [Settings, (change: Partial<Settings>) => void] {
  const [settings, set] = useState<Settings>(() => {
    try {
      return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
    } catch {
      return DEFAULTS;
    }
  });
  const change = (part: Partial<Settings>) => {
    const next = { ...settings, ...part };
    set(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch { /* 保存できなくても、開いている間は効く */ }
  };
  return [settings, change];
}
