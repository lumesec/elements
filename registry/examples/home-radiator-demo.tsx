"use client";

import * as React from "react";

import { estimateRadiatorValve, HomeRadiator, type RadiatorMode } from "@/components/lumesec/home-radiator";
import { useInterval } from "@/lib/lumesec/motion";

const DEMO_BUTTON =
  "h-[30px] cursor-pointer rounded-lg border border-border bg-card px-[11px] font-[inherit] text-[12.5px] font-medium text-foreground outline-none hover:border-[color-mix(in_srgb,var(--lumesec)_50%,var(--border))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-lumesec";

/** The simulated room stays between these, so a long Boost does not run away. */
const ROOM_MIN = 12;
const ROOM_MAX = 26;

const roundTenth = (value: number) => Math.round(value * 10) / 10;

export default function HomeRadiatorDemo() {
  const [target, setTarget] = React.useState(21);
  const [mode, setMode] = React.useState<RadiatorMode>("auto");
  const [room, setRoom] = React.useState(19.2);
  const [windowOpen, setWindowOpen] = React.useState(false);
  const valve = estimateRadiatorValve(mode, room, target, windowOpen);

  // The room warms while the valve is open and cools while the window is open.
  useInterval(() => setRoom((value) => Math.min(ROOM_MAX, roundTenth(value + 0.1))), 2000, valve > 0);
  useInterval(() => setRoom((value) => Math.max(ROOM_MIN, roundTenth(value - 0.1))), 4000, windowOpen);

  return (
    <div className="grid w-full max-w-[380px] justify-items-center gap-2.5">
      <HomeRadiator
        value={target}
        onValueChange={setTarget}
        mode={mode}
        onModeChange={setMode}
        currentTemperature={room}
        windowOpen={windowOpen}
      />
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" className={DEMO_BUTTON} onClick={() => setWindowOpen((open) => !open)}>
          {windowOpen ? "Close window" : "Open window"}
        </button>
      </div>
    </div>
  );
}
