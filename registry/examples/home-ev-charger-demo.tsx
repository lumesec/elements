"use client";

import * as React from "react";

import { HomeEvCharger, type EvStatus } from "@/components/lumesec/home-ev-charger";

const DEMO_BUTTON =
  "h-[30px] cursor-pointer rounded-lg border border-border bg-card px-[11px] font-[inherit] text-[12.5px] font-medium text-foreground outline-none hover:border-[color-mix(in_srgb,var(--lumesec)_50%,var(--border))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-lumesec disabled:cursor-not-allowed disabled:opacity-50";

interface DemoAction {
  label: string;
  status: EvStatus;
}

const ACTIONS: readonly DemoAction[] = [
  { label: "Unplug", status: "idle" },
  { label: "Plug in", status: "charging" },
  { label: "Fault", status: "fault" },
];

export default function HomeEvChargerDemo() {
  const [status, setStatus] = React.useState<EvStatus>("charging");

  return (
    <div className="grid w-full max-w-[660px] justify-items-center gap-2.5">
      <HomeEvCharger status={status} defaultCurrent={16} defaultPhases={3} simulate timeScale={600} />
      <div className="flex flex-wrap justify-center gap-2">
        {ACTIONS.map((action) => (
          <button key={action.label} type="button" className={DEMO_BUTTON} disabled={action.status === status} onClick={() => setStatus(action.status)}>
            {action.label}
          </button>
        ))}
      </div>
    </div>
  );
}
