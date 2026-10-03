"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type HomeMotionProps = React.ComponentProps<"div">;

/** Placeholder: Motion sensor. Being implemented. */
export function HomeMotion({ className, ...props }: HomeMotionProps) {
  return (
    <div data-slot="home-motion" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Motion sensor
    </div>
  );
}
