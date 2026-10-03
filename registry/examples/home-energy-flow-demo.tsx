"use client";

import * as React from "react";

import { HomeEnergyFlow } from "@/components/lumesec/home-energy-flow";
import { clamp, TAU } from "@/lib/lumesec/math";
import { useInView, useInterval } from "@/lib/lumesec/motion";

const DEMO_BUTTON =
  "h-[30px] cursor-pointer rounded-lg border border-border bg-card px-[11px] font-[inherit] text-[12.5px] font-medium text-foreground outline-none hover:border-[color-mix(in_srgb,var(--lumesec)_50%,var(--border))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-lumesec aria-pressed:border-[color-mix(in_srgb,var(--lumesec)_65%,var(--border))]";

type Weather = "sun" | "cloud" | "evening";

const WEATHER: readonly { id: Weather; label: string }[] = [
  { id: "sun", label: "Sun" },
  { id: "cloud", label: "Cloud" },
  { id: "evening", label: "Evening" },
];

interface Reading {
  solar: number;
  grid: number;
  battery: number;
  home: number;
}

/** In sunshine the battery takes this share of the surplus and the grid the rest: 1.6 of 3 kW at the start. */
const CHARGE_SHARE = 1600 / 3000;

const round10 = (watts: number) => Math.round(watts / 10) * 10;

/**
 * The house at second `tick`, the same on server and client. The home draws about 1.2 kW. Sun: solar follows a slow
 * sine between 3.6 and 4.6 kW (4.2 kW at the start) and the battery and the grid absorb the surplus. Cloud: 500 W of
 * solar, the battery rests and the grid covers the rest. Evening: no solar, the battery discharges 900 W.
 */
function readingAt(weather: Weather, tick: number, soc: number): Reading {
  const home = round10(1200 + 70 * Math.sin((tick * TAU) / 19));
  if (weather === "cloud") {
    const solar = round10(500 + 40 * Math.sin((tick * TAU) / 13));
    return { solar, grid: home - solar, battery: 0, home };
  }
  if (weather === "evening") {
    const battery = soc > 5 ? 900 : 0;
    return { solar: 0, grid: home - battery, battery, home };
  }
  const solar = round10(4100 + 500 * Math.sin((tick * TAU) / 48 + 0.2014));
  const surplus = solar - home;
  const battery = soc < 100 ? -round10(surplus * CHARGE_SHARE) : 0;
  return { solar, grid: -(surplus + battery), battery, home };
}

export default function HomeEnergyFlowDemo() {
  const rootRef = React.useRef<HTMLDivElement>(null);
  const [weather, setWeather] = React.useState<Weather>("sun");
  const [clock, setClock] = React.useState({ tick: 0, soc: 64 });
  const inView = useInView(rootRef);
  const reading = readingAt(weather, clock.tick, clock.soc);

  // Once a second the values drift, and the battery's charge follows its power (sped up so it moves).
  useInterval(
    () =>
      setClock((previous) => {
        const now = readingAt(weather, previous.tick, previous.soc);
        return { tick: previous.tick + 1, soc: clamp(previous.soc - now.battery / 16000, 5, 100) };
      }),
    1000,
    inView,
  );

  return (
    <div ref={rootRef} className="grid w-full max-w-[660px] justify-items-center gap-2.5">
      <HomeEnergyFlow
        solar={reading.solar}
        grid={reading.grid}
        battery={reading.battery}
        home={reading.home}
        batterySoc={Math.round(clock.soc)}
      />
      <div className="flex flex-wrap justify-center gap-2">
        {WEATHER.map((item) => (
          <button key={item.id} type="button" aria-pressed={item.id === weather} className={DEMO_BUTTON} onClick={() => setWeather(item.id)}>
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
}
