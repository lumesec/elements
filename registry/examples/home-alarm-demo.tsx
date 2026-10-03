"use client";

import * as React from "react";

import { DEFAULT_ALARM_ENTRY, DEFAULT_ALARM_OUTLINE, DEFAULT_ALARM_ZONES, HomeAlarm } from "@/components/lumesec/home-alarm";

const DEMO_BUTTON =
  "h-[30px] cursor-pointer rounded-lg border border-border bg-card px-[11px] font-[inherit] text-[12.5px] font-medium text-foreground outline-none hover:border-[color-mix(in_srgb,var(--lumesec)_50%,var(--border))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-lumesec disabled:cursor-not-allowed disabled:opacity-50";

export default function HomeAlarmDemo() {
  // The panel stays uncontrolled; the demo only follows whether it is armed, so the garage can trigger.
  const [run, setRun] = React.useState(0);
  const [kitchenOpen, setKitchenOpen] = React.useState(true);
  const [armed, setArmed] = React.useState(false);
  const [alarm, setAlarm] = React.useState<string | null>(null);
  const zones = React.useMemo(
    () => DEFAULT_ALARM_ZONES.map((zone) => (zone.id === "kitchen" ? { ...zone, open: kitchenOpen } : zone)),
    [kitchenOpen],
  );

  function handleModeChange() {
    setArmed(false);
    setAlarm(null);
  }

  function reset() {
    setRun((value) => value + 1);
    setKitchenOpen(true);
    setArmed(false);
    setAlarm(null);
  }

  return (
    <div className="grid w-full max-w-[660px] justify-items-center gap-2.5">
      <HomeAlarm
        key={run}
        zones={zones}
        outline={DEFAULT_ALARM_OUTLINE}
        entry={DEFAULT_ALARM_ENTRY}
        exitDelay={8}
        alarmZone={alarm}
        onModeChange={handleModeChange}
        onArmed={() => setArmed(true)}
      />
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" className={DEMO_BUTTON} onClick={() => setKitchenOpen((open) => !open)}>
          {kitchenOpen ? "Close kitchen window" : "Open kitchen window"}
        </button>
        <button type="button" className={DEMO_BUTTON} disabled={!armed || alarm !== null} onClick={() => setAlarm("garage")}>
          Trigger garage
        </button>
        <button type="button" className={DEMO_BUTTON} onClick={reset}>
          Reset
        </button>
      </div>
    </div>
  );
}
