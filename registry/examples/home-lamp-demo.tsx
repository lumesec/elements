"use client";

import * as React from "react";

import { HomeLamp, LAMP_SHADES, type LampShade } from "@/components/lumesec/home-lamp";

const DEMO_BUTTON =
  "h-[30px] cursor-pointer rounded-lg border border-border bg-card px-[11px] font-[inherit] text-[12.5px] font-medium text-foreground outline-none hover:border-[color-mix(in_srgb,var(--lumesec)_50%,var(--border))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-lumesec aria-pressed:border-[color-mix(in_srgb,var(--lumesec)_50%,var(--border))]";

const WHITES = [
  { label: "Warm 2200 K", kelvin: 2200 },
  { label: "Neutral 4000 K", kelvin: 4000 },
] as const;

const DEFAULT_KELVIN = 2700;

export default function HomeLampDemo() {
  const [kelvin, setKelvin] = React.useState<number>(DEFAULT_KELVIN);
  const [shade, setShade] = React.useState<LampShade>("dome");

  const nextShade = () => setShade((current) => LAMP_SHADES[(LAMP_SHADES.indexOf(current) + 1) % LAMP_SHADES.length]);

  return (
    <div className="grid w-full max-w-[380px] justify-items-center gap-2.5">
      <HomeLamp kelvin={kelvin} shade={shade} />
      <div className="flex flex-wrap justify-center gap-2">
        {WHITES.map((white) => (
          <button
            key={white.kelvin}
            type="button"
            aria-pressed={kelvin === white.kelvin}
            className={DEMO_BUTTON}
            onClick={() => setKelvin((current) => (current === white.kelvin ? DEFAULT_KELVIN : white.kelvin))}
          >
            {white.label}
          </button>
        ))}
        <button type="button" className={DEMO_BUTTON} onClick={nextShade}>
          Next shade
        </button>
      </div>
    </div>
  );
}
