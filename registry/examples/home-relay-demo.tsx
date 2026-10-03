"use client";

import * as React from "react";

import { HomeRelay, type RelayLoad } from "@/components/lumesec/home-relay";
import { seededRandom } from "@/lib/lumesec/home";
import { useInView, useInterval } from "@/lib/lumesec/motion";

const DEMO_BUTTON =
  "h-[30px] cursor-pointer rounded-lg border border-border bg-card px-[11px] font-[inherit] text-[12.5px] font-medium text-foreground outline-none hover:border-[color-mix(in_srgb,var(--lumesec)_50%,var(--border))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-lumesec aria-pressed:border-[color-mix(in_srgb,var(--lumesec)_65%,var(--border))]";

interface Preset {
  id: string;
  button: string;
  label: string;
  load: RelayLoad;
  watts: number;
}

const PRESETS: readonly Preset[] = [
  { id: "lamp", button: "Lamp (64 W)", label: "Hall lights", load: "lamp", watts: 64 },
  { id: "heater", button: "Heater (1,800 W)", label: "Bathroom heater", load: "heater", watts: 1800 },
  { id: "kettle", button: "Kettle (2,600 W)", label: "Kitchen socket", load: "appliance", watts: 2600 },
];

/** A reading within ±3 % of the load's draw. */
const wobble = (watts: number, random: number) => Math.round(watts * (1 + (random - 0.5) * 0.06) * 10) / 10;

/** A minute of readings for the first load, the same on server and client, ending on its exact draw. */
function seedHistory(watts: number): number[] {
  const random = seededRandom(5);
  const samples = Array.from({ length: 60 }, () => wobble(watts, random()));
  samples[samples.length - 1] = watts;
  return samples;
}

export default function HomeRelayDemo() {
  const rootRef = React.useRef<HTMLDivElement>(null);
  const [on, setOn] = React.useState(true);
  const [preset, setPreset] = React.useState<Preset>(PRESETS[0]);
  const [power, setPower] = React.useState(PRESETS[0].watts);
  const [history, setHistory] = React.useState<number[]>(() => seedHistory(PRESETS[0].watts));
  const inView = useInView(rootRef);

  // The meter reports once a second: the load wobbles around its draw, and the history records 0 while off.
  useInterval(
    () => {
      const next = wobble(preset.watts, Math.random());
      setPower(next);
      setHistory((list) => [...list.slice(1), on ? next : 0]);
    },
    1000,
    inView,
  );

  function choose(next: Preset) {
    setPreset(next);
    setPower(next.watts);
    setOn(true);
  }

  return (
    <div ref={rootRef} className="grid w-full max-w-[380px] justify-items-center gap-2.5">
      <HomeRelay label={preset.label} load={preset.load} power={power} history={history} checked={on} onCheckedChange={setOn} autoOff />
      <div className="flex flex-wrap justify-center gap-2">
        {PRESETS.map((item) => (
          <button key={item.id} type="button" aria-pressed={item.id === preset.id} className={DEMO_BUTTON} onClick={() => choose(item)}>
            {item.button}
          </button>
        ))}
      </div>
    </div>
  );
}
