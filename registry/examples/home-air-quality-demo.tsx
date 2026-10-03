"use client";

import * as React from "react";

import { HomeAirQuality } from "@/components/lumesec/home-air-quality";

const DEMO_BUTTON =
  "h-[30px] cursor-pointer rounded-lg border border-border bg-card px-[11px] font-[inherit] text-[12.5px] font-medium text-foreground outline-none hover:border-[color-mix(in_srgb,var(--lumesec)_50%,var(--border))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-lumesec disabled:pointer-events-none disabled:opacity-50";

const DEFAULT_PM25 = 14;
const DEFAULT_VOC = 160;

export default function HomeAirQualityDemo() {
  const [pm25, setPm25] = React.useState(DEFAULT_PM25);
  const [voc, setVoc] = React.useState(DEFAULT_VOC);
  // Reset starts the card over, including the simulated CO₂ level and the window.
  const [run, setRun] = React.useState(0);
  const cooking = pm25 !== DEFAULT_PM25 || voc !== DEFAULT_VOC;

  return (
    <div className="grid w-full max-w-[660px] justify-items-center gap-2.5">
      <HomeAirQuality key={run} pm25={pm25} voc={voc} />
      <div className="flex flex-wrap justify-center gap-2">
        <button
          type="button"
          className={DEMO_BUTTON}
          disabled={cooking}
          onClick={() => {
            setPm25(48);
            setVoc(260);
          }}
        >
          Cooking
        </button>
        <button
          type="button"
          className={DEMO_BUTTON}
          onClick={() => {
            setPm25(DEFAULT_PM25);
            setVoc(DEFAULT_VOC);
            setRun((value) => value + 1);
          }}
        >
          Reset
        </button>
      </div>
    </div>
  );
}
