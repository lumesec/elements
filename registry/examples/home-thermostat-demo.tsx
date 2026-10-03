"use client";

import * as React from "react";

import { deriveThermostatAction, HomeThermostat, type ThermostatMode } from "@/components/lumesec/home-thermostat";
import { useInterval } from "@/lib/lumesec/motion";

const DEMO_BUTTON =
  "h-[30px] cursor-pointer rounded-lg border border-border bg-card px-[11px] font-[inherit] text-[12.5px] font-medium text-foreground outline-none hover:border-[color-mix(in_srgb,var(--lumesec)_50%,var(--border))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-lumesec";

/** While the thermostat heats or cools, the room moves this many °C toward the target every 1.5 s. */
const DRIFT = 0.1;

const roundTenth = (value: number) => Math.round(value * 10) / 10;

export default function HomeThermostatDemo() {
  const [target, setTarget] = React.useState(21.5);
  const [mode, setMode] = React.useState<ThermostatMode>("heat");
  const [room, setRoom] = React.useState(19.2);
  const action = deriveThermostatAction(mode, room, target);

  // The room follows the thermostat, so the shimmer or the frost stops once it arrives.
  useInterval(
    () => {
      if (action === "heating") setRoom((value) => roundTenth(value + DRIFT));
      else if (action === "cooling") setRoom((value) => roundTenth(value - DRIFT));
    },
    1500,
    action !== "idle",
  );

  return (
    <div className="grid w-full max-w-[380px] justify-items-center gap-2.5">
      <HomeThermostat value={target} onValueChange={setTarget} mode={mode} onModeChange={setMode} currentTemperature={room} />
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" className={DEMO_BUTTON} onClick={() => setRoom(16)}>
          Cold room
        </button>
        <button type="button" className={DEMO_BUTTON} onClick={() => setRoom(25)}>
          Warm room
        </button>
      </div>
    </div>
  );
}
