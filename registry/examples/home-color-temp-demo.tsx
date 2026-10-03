"use client";

import * as React from "react";

import { HomeColorTemp } from "@/components/lumesec/home-color-temp";

export default function HomeColorTempDemo() {
  const [applied, setApplied] = React.useState(2700);

  return (
    <div className="grid w-full max-w-[380px] justify-items-center gap-2.5">
      <HomeColorTemp defaultValue={2700} onValueChange={setApplied} />
      <p className="m-0 font-mono text-[12px] leading-[18px] text-muted-foreground tabular-nums">Applied: {applied} K</p>
    </div>
  );
}
