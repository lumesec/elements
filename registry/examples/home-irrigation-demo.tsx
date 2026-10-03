"use client";

import * as React from "react";

import { HomeIrrigation } from "@/components/lumesec/home-irrigation";

const DEMO_BUTTON =
  "h-[30px] cursor-pointer rounded-lg border border-border bg-card px-[11px] font-[inherit] text-[12.5px] font-medium text-foreground outline-none hover:border-[color-mix(in_srgb,var(--lumesec)_50%,var(--border))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-lumesec";

const RAIN = "6 mm rain expected";

export default function HomeIrrigationDemo() {
  const [rain, setRain] = React.useState<string | null>(null);

  return (
    <div className="grid w-full max-w-[660px] justify-items-center gap-2.5">
      <HomeIrrigation defaultRunning="lawn-front" timeScale={60} usedToday={124} rainDelay={rain} />
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" className={DEMO_BUTTON} onClick={() => setRain((current) => (current === null ? RAIN : null))}>
          {rain === null ? "Rain" : "Clear"}
        </button>
      </div>
    </div>
  );
}
