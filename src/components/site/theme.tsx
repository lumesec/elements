"use client";

import * as React from "react";

import { MonitorIcon, MoonIcon, SunIcon } from "@/components/icons";
import { cn } from "@/lib/utils";

export type ThemePref = "system" | "light" | "dark";

/** Runs before paint so the first frame already has the right theme. */
export const themeScript = `(function(){try{var p=localStorage.getItem("theme")||"system";var d=p==="dark"||(p==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);var r=document.documentElement;r.classList.add("js");r.dataset.theme=d?"dark":"light";r.style.colorScheme=d?"dark":"light";if(localStorage.getItem("layout")==="full")r.dataset.layout="full"}catch(e){}})()`;

const ThemeContext = React.createContext<{ pref: ThemePref; resolved: "light" | "dark"; setPref: (p: ThemePref) => void } | null>(null);

function apply(pref: ThemePref) {
  const dark = pref === "dark" || (pref === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  const root = document.documentElement;
  // no transition flash while every token swaps
  root.dataset.switching = "";
  root.dataset.theme = dark ? "dark" : "light";
  root.style.colorScheme = dark ? "dark" : "light";
  requestAnimationFrame(() => requestAnimationFrame(() => delete root.dataset.switching));
  return dark ? "dark" : "light";
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [pref, setPrefState] = React.useState<ThemePref>("system");
  const [resolved, setResolved] = React.useState<"light" | "dark">("dark");

  React.useEffect(() => {
    let stored: ThemePref = "system";
    try {
      stored = (localStorage.getItem("theme") as ThemePref) || "system";
    } catch {}
    setPrefState(stored);
    setResolved(document.documentElement.dataset.theme === "light" ? "light" : "dark");
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      let p: ThemePref = "system";
      try {
        p = (localStorage.getItem("theme") as ThemePref) || "system";
      } catch {}
      if (p === "system") setResolved(apply("system"));
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const setPref = React.useCallback((p: ThemePref) => {
    try {
      localStorage.setItem("theme", p);
    } catch {}
    setPrefState(p);
    setResolved(apply(p));
  }, []);

  const value = React.useMemo(() => ({ pref, resolved, setPref }), [pref, resolved, setPref]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = React.useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme outside ThemeProvider");
  return ctx;
}

/** Header button: flips between light and dark with a rotating glyph. */
export function ThemeToggle({ className }: { className?: string }) {
  const { resolved, setPref } = useTheme();
  const next = resolved === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
      onClick={() => setPref(next)}
      className={cn(
        "group relative inline-flex size-8 items-center justify-center overflow-hidden rounded-lg text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground",
        className,
      )}
    >
      <SunIcon className="absolute transition-all duration-500 ease-[var(--ease-expo)] [[data-theme=light]_&]:rotate-0 [[data-theme=light]_&]:opacity-100 [[data-theme=dark]_&]:-rotate-90 [[data-theme=dark]_&]:scale-50 [[data-theme=dark]_&]:opacity-0" />
      <MoonIcon className="absolute transition-all duration-500 ease-[var(--ease-expo)] [[data-theme=dark]_&]:rotate-0 [[data-theme=dark]_&]:opacity-100 [[data-theme=light]_&]:rotate-90 [[data-theme=light]_&]:scale-50 [[data-theme=light]_&]:opacity-0" />
    </button>
  );
}

/** Footer control: system, light, dark. */
export function ThemeSegmented({ className }: { className?: string }) {
  const { pref, setPref } = useTheme();
  const options: { id: ThemePref; label: string; Icon: typeof SunIcon }[] = [
    { id: "system", label: "System theme", Icon: MonitorIcon },
    { id: "light", label: "Light theme", Icon: SunIcon },
    { id: "dark", label: "Dark theme", Icon: MoonIcon },
  ];
  return (
    <div role="radiogroup" aria-label="Theme" className={cn("inline-flex items-center gap-0.5 rounded-full border border-border p-0.5", className)}>
      {options.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={pref === id}
          aria-label={label}
          title={label}
          onClick={() => setPref(id)}
          className={cn(
            "inline-flex size-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground",
            pref === id && "bg-muted text-foreground",
          )}
        >
          <Icon size={14} />
        </button>
      ))}
    </div>
  );
}
