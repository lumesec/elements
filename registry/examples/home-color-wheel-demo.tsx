"use client";

import * as React from "react";

import { HomeColorWheel, type HomeColor } from "@/components/lumesec/home-color-wheel";

const DEMO_BUTTON =
  "h-[30px] cursor-pointer rounded-lg border border-border bg-card px-[11px] font-[inherit] text-[12.5px] font-medium text-foreground outline-none hover:border-[color-mix(in_srgb,var(--lumesec)_50%,var(--border))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-lumesec";

const VIOLET: HomeColor = { hue: 268, saturation: 78, brightness: 90, white: 0 };

export default function HomeColorWheelDemo() {
  const [color, setColor] = React.useState<HomeColor>(VIOLET);

  return (
    <div className="grid w-full max-w-[400px] justify-items-center gap-2.5">
      <HomeColorWheel value={color} onValueChange={setColor} />
      <p className="m-0 font-mono text-[12px] leading-[18px] text-muted-foreground tabular-nums">
        Applied: H {Math.round(color.hue)}° · S {Math.round(color.saturation)} · B {Math.round(color.brightness)} · W {Math.round(color.white)}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" className={DEMO_BUTTON} onClick={() => setColor((previous) => ({ ...previous, saturation: 0, white: 80 }))}>
          Warm white
        </button>
        <button type="button" className={DEMO_BUTTON} onClick={() => setColor(VIOLET)}>
          Violet
        </button>
      </div>
    </div>
  );
}
