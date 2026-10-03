"use client";

import * as React from "react";

import { HomeLedStrip, type LedLayout } from "@/components/lumesec/home-led-strip";

const DEMO_BUTTON =
  "h-[30px] cursor-pointer rounded-lg border border-border bg-card px-[11px] font-[inherit] text-[12.5px] font-medium text-foreground outline-none hover:border-[color-mix(in_srgb,var(--lumesec)_50%,var(--border))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-lumesec aria-pressed:border-[color-mix(in_srgb,var(--lumesec)_50%,var(--border))]";

const LAYOUTS: readonly { value: LedLayout; label: string }[] = [
  { value: "line", label: "Line" },
  { value: "wave", label: "Wave" },
  { value: "loop", label: "Loop" },
];

export default function HomeLedStripDemo() {
  const [layout, setLayout] = React.useState<LedLayout>("wave");

  return (
    <div className="grid w-full max-w-[660px] justify-items-center gap-2.5">
      <HomeLedStrip layout={layout} />
      <div className="flex flex-wrap justify-center gap-2">
        {LAYOUTS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={layout === option.value}
            className={DEMO_BUTTON}
            onClick={() => setLayout(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
