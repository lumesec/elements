"use client";

import * as React from "react";

import { HomeLock, type LockState } from "@/components/lumesec/home-lock";

const DEMO_BUTTON =
  "h-[30px] cursor-pointer rounded-lg border border-border bg-card px-[11px] font-[inherit] text-[12.5px] font-medium text-foreground outline-none hover:border-[color-mix(in_srgb,var(--lumesec)_50%,var(--border))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-lumesec disabled:cursor-not-allowed disabled:opacity-50 aria-pressed:border-[color-mix(in_srgb,var(--lumesec)_65%,var(--border))]";

export default function HomeLockDemo() {
  // The lock stays uncontrolled; the demo only follows its state, because a locked door cannot be opened.
  const [state, setState] = React.useState<LockState>("locked");
  const [doorOpen, setDoorOpen] = React.useState(false);
  const [jammed, setJammed] = React.useState(false);

  return (
    <div className="grid w-full max-w-[380px] justify-items-center gap-2.5">
      <HomeLock defaultValue="locked" autoLockSeconds={10} doorOpen={doorOpen} jammed={jammed} onValueChange={setState} />
      <div className="flex flex-wrap justify-center gap-2">
        <button
          type="button"
          className={DEMO_BUTTON}
          disabled={!doorOpen && state === "locked"}
          onClick={() => setDoorOpen((open) => !open)}
        >
          {doorOpen ? "Close door" : "Open door"}
        </button>
        <button type="button" aria-pressed={jammed} className={DEMO_BUTTON} onClick={() => setJammed((value) => !value)}>
          {jammed ? "Clear jam" : "Jam"}
        </button>
      </div>
    </div>
  );
}
