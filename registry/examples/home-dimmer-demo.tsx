"use client";

import * as React from "react";

import { HomeDimmer } from "@/components/lumesec/home-dimmer";
import { HOME_CARD } from "@/lib/lumesec/home";
import { cn } from "@/lib/utils";

const DEMO_BUTTON =
  "h-[30px] cursor-pointer rounded-lg border border-border bg-card px-[11px] font-[inherit] text-[12.5px] font-medium text-foreground outline-none hover:border-[color-mix(in_srgb,var(--lumesec)_50%,var(--border))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-lumesec";

const PRESETS = [
  { label: "Off", level: 0 },
  { label: "50 %", level: 50 },
  { label: "Full", level: 100 },
] as const;

const levelText = (level: number) => (level > 0 ? `${level} %` : "Off");

export default function HomeDimmerDemo() {
  const [ceiling, setCeiling] = React.useState(60);
  const [reading, setReading] = React.useState(100);

  return (
    <div className="grid w-full max-w-[400px] justify-items-center gap-2.5">
      <div className={cn(HOME_CARD, "grid w-full justify-items-center gap-2.5 px-5 py-4")}>
        <div className="flex justify-center gap-x-6">
          <HomeDimmer label="Ceiling light" value={ceiling} onValueChange={setCeiling} />
          <HomeDimmer label="Reading lamp" tone="light" kelvin={2400} defaultValue={100} onValueChange={setReading} />
        </div>
        <p className="m-0 font-mono text-[12px] leading-[18px] text-muted-foreground tabular-nums">
          Ceiling {levelText(ceiling)} · Reading {levelText(reading)}
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        {PRESETS.map((preset) => (
          <button key={preset.label} type="button" className={DEMO_BUTTON} onClick={() => setCeiling(preset.level)}>
            {preset.label}
          </button>
        ))}
      </div>
    </div>
  );
}
