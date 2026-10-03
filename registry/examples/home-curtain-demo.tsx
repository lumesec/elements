"use client";

import * as React from "react";

import { HomeCurtain, type CurtainFabric, type CurtainSplit } from "@/components/lumesec/home-curtain";

const DEMO_BUTTON =
  "h-[30px] cursor-pointer rounded-lg border border-border bg-card px-[11px] font-[inherit] text-[12.5px] font-medium text-foreground outline-none hover:border-[color-mix(in_srgb,var(--lumesec)_50%,var(--border))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-lumesec";

export default function HomeCurtainDemo() {
  const [split, setSplit] = React.useState<CurtainSplit>("center");
  const [fabric, setFabric] = React.useState<CurtainFabric>("sheer");

  return (
    <div className="grid w-full max-w-[400px] justify-items-center gap-2.5">
      <HomeCurtain split={split} fabric={fabric} />
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" className={DEMO_BUTTON} onClick={() => setSplit((current) => (current === "center" ? "left" : "center"))}>
          {split === "center" ? "One side" : "Both sides"}
        </button>
        <button type="button" className={DEMO_BUTTON} onClick={() => setFabric((current) => (current === "sheer" ? "blackout" : "sheer"))}>
          {fabric === "sheer" ? "Blackout" : "Sheer"}
        </button>
      </div>
    </div>
  );
}
