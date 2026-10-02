import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function absoluteUrl(path = "/") {
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://elements.lumesec.ai").replace(/\/$/, "");
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

export const pad2 = (n: number) => String(n).padStart(2, "0");

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/** `4` → `"four"` (up to ten, digits above); `capital` gives `"Four"`. For counts that change with the catalog. */
export function countWord(n: number, capital = false) {
  const w = NUMBER_WORDS[n] ?? String(n);
  return capital ? w[0].toUpperCase() + w.slice(1) : w;
}

export function formatDate(iso: string) {
  return new Date(iso).toISOString().slice(0, 10);
}
