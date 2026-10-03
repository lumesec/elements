"use client";

import * as React from "react";

import { HomeShutter, type ShutterVariant } from "@/components/lumesec/home-shutter";

const DEMO_BUTTON =
  "h-[30px] cursor-pointer rounded-lg border border-border bg-card px-[11px] font-[inherit] text-[12.5px] font-medium text-foreground outline-none hover:border-[color-mix(in_srgb,var(--lumesec)_50%,var(--border))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-lumesec";

export default function HomeShutterDemo() {
  const [variant, setVariant] = React.useState<ShutterVariant>("venetian");

  return (
    <div className="grid w-full max-w-[400px] justify-items-center gap-2.5">
      <HomeShutter variant={variant} travelSeconds={12} />
      <div className="flex flex-wrap justify-center gap-2">
        <button
          type="button"
          className={DEMO_BUTTON}
          onClick={() => setVariant((current) => (current === "venetian" ? "roller" : "venetian"))}
        >
          {variant === "venetian" ? "Show roller shutter" : "Show venetian blind"}
        </button>
      </div>
    </div>
  );
}
