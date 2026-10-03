"use client";

import * as React from "react";

import { HomeTariff } from "@/components/lumesec/home-tariff";

const DEMO_BUTTON =
  "h-[30px] cursor-pointer rounded-lg border border-border bg-card px-[11px] font-[inherit] text-[12.5px] font-medium text-foreground outline-none hover:border-[color-mix(in_srgb,var(--lumesec)_50%,var(--border))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-lumesec aria-pressed:border-[color-mix(in_srgb,var(--lumesec)_65%,var(--border))] aria-pressed:bg-lumesec/10";

/** 09:40 local time on a fixed day, so the dimmed past and the valid starts are the same for every viewer. */
const DEMO_NOW = new Date(2026, 9, 3, 9, 40);
/** The run has to be done by 13:00. */
const DEMO_DEADLINE = 13 * 60;

export default function HomeTariffDemo() {
  const [deadline, setDeadline] = React.useState<number | undefined>(undefined);

  return (
    <div className="grid w-full max-w-[660px] justify-items-center gap-2.5">
      <HomeTariff now={DEMO_NOW} deadline={deadline} />
      <div className="flex flex-wrap justify-center gap-2">
        <button
          type="button"
          className={DEMO_BUTTON}
          aria-pressed={deadline !== undefined}
          onClick={() => setDeadline((current) => (current === undefined ? DEMO_DEADLINE : undefined))}
        >
          Ready by 13:00
        </button>
      </div>
    </div>
  );
}
