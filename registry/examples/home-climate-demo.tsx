"use client";

import * as React from "react";

import { createDemoClimateHistory, HomeClimate, type ClimateSample } from "@/components/lumesec/home-climate";
import { useNow } from "@/lib/lumesec/home";
import { clamp } from "@/lib/lumesec/math";
import { useInterval } from "@/lib/lumesec/motion";

const DEMO_BUTTON =
  "h-[30px] cursor-pointer rounded-lg border border-border bg-card px-[11px] font-[inherit] text-[12.5px] font-medium text-foreground outline-none hover:border-[color-mix(in_srgb,var(--lumesec)_50%,var(--border))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-lumesec disabled:pointer-events-none disabled:opacity-50";

const HOUR_MS = 3_600_000;

const timeOf = (sample: ClimateSample) => (typeof sample.time === "number" ? sample.time : sample.time.getTime());

/** The next hour of a small random walk that drifts back toward 22 °C and 48 %, kept within 18-27 °C and 30-70 %. */
function nextSample(last: ClimateSample): ClimateSample {
  const temperature = clamp(last.temperature + (22 - last.temperature) * 0.12 + (Math.random() - 0.5) * 0.9, 18, 27);
  const humidity = clamp(last.humidity + (48 - last.humidity) * 0.18 + (Math.random() - 0.5) * 7, 30, 70);
  return { time: timeOf(last) + HOUR_MS, temperature: Math.round(temperature * 10) / 10, humidity: Math.round(humidity) };
}

export default function HomeClimateDemo() {
  const now = useNow(60_000);
  // The built-in demo day, created once the local clock is known; each new sample is the next hour.
  const [samples, setSamples] = React.useState<ClimateSample[] | null>(null);
  if (samples === null && now !== null) setSamples(createDemoClimateHistory(now));
  const latest = samples ? samples[samples.length - 1] : undefined;

  function append(sample: ClimateSample) {
    setSamples((list) => (list ? [...list.slice(1), sample] : list));
  }

  useInterval(
    () => {
      if (latest) append(nextSample(latest));
    },
    3000,
    latest !== undefined,
  );

  return (
    <div className="grid w-full max-w-[400px] justify-items-center gap-2.5">
      <HomeClimate history={samples ?? undefined} temperature={latest?.temperature} humidity={latest?.humidity} />
      <div className="flex flex-wrap justify-center gap-2">
        <button
          type="button"
          className={DEMO_BUTTON}
          disabled={!latest}
          onClick={() => {
            if (latest) append({ time: timeOf(latest) + HOUR_MS, temperature: Math.round((latest.temperature + 0.6) * 10) / 10, humidity: 72 });
          }}
        >
          Shower
        </button>
        <button
          type="button"
          className={DEMO_BUTTON}
          disabled={!latest}
          onClick={() => {
            if (latest) append({ time: timeOf(latest) + HOUR_MS, temperature: 17.2, humidity: 36 });
          }}
        >
          Open window
        </button>
      </div>
    </div>
  );
}
