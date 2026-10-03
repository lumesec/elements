"use client";

import * as React from "react";

import { HomePhaseMeter, type PhaseReading, type PhaseReadings } from "@/components/lumesec/home-phase-meter";
import { useInView, useInterval } from "@/lib/lumesec/motion";

const DEMO_BUTTON =
  "h-[30px] cursor-pointer rounded-lg border border-border bg-card px-[11px] font-[inherit] text-[12.5px] font-medium text-foreground outline-none hover:border-[color-mix(in_srgb,var(--lumesec)_50%,var(--border))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-lumesec aria-pressed:border-[color-mix(in_srgb,var(--lumesec)_65%,var(--border))]";

/** A home with a few loads running on each phase. */
const BASE: PhaseReadings = [
  { voltage: 230.8, current: 6.3, powerFactor: 0.95 },
  { voltage: 229.6, current: 6.0, powerFactor: 0.93 },
  { voltage: 231.4, current: 6.4, powerFactor: 0.96 },
];

/** The oven is a resistive load on L1: 14 A in phase with the voltage. */
const OVEN_AMPS = 14;

/** Each second the currents move to within ±0.3 A of their base and the voltages to within ±0.4 V. */
function drift(): PhaseReadings {
  const jitter = (reading: PhaseReading): PhaseReading => ({
    ...reading,
    voltage: Math.round((reading.voltage + (Math.random() - 0.5) * 0.8) * 10) / 10,
    current: Math.round((reading.current + (Math.random() - 0.5) * 0.6) * 100) / 100,
  });
  return [jitter(BASE[0]), jitter(BASE[1]), jitter(BASE[2])];
}

/** Adds a resistive load to a phase: the currents add as phasors, so the power factor moves toward 1. */
function withOven(reading: PhaseReading): PhaseReading {
  const lag = Math.acos(reading.powerFactor);
  const inPhase = reading.current * Math.cos(lag) + OVEN_AMPS;
  const quadrature = reading.current * Math.sin(lag);
  const current = Math.hypot(inPhase, quadrature);
  return { voltage: reading.voltage, current: Math.round(current * 100) / 100, powerFactor: Math.round((inPhase / current) * 1000) / 1000 };
}

export default function HomePhaseMeterDemo() {
  const rootRef = React.useRef<HTMLDivElement>(null);
  const [readings, setReadings] = React.useState<PhaseReadings>(BASE);
  const [oven, setOven] = React.useState(false);
  const [rotate, setRotate] = React.useState(false);
  const inView = useInView(rootRef);

  useInterval(() => setReadings(drift()), 1000, inView);

  const phases = React.useMemo<PhaseReadings>(() => (oven ? [withOven(readings[0]), readings[1], readings[2]] : readings), [oven, readings]);

  return (
    <div ref={rootRef} className="grid w-full max-w-[400px] justify-items-center gap-2.5">
      <HomePhaseMeter phases={phases} rotate={rotate} />
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" className={DEMO_BUTTON} onClick={() => setOven((on) => !on)}>
          {oven ? "Oven off" : "Oven on"}
        </button>
        <button type="button" aria-pressed={rotate} className={DEMO_BUTTON} onClick={() => setRotate((on) => !on)}>
          Rotate
        </button>
      </div>
    </div>
  );
}
