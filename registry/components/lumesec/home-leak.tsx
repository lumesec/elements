"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type HomeLeakProps = React.ComponentProps<"div">;

/** Placeholder: Leak sensor. Being implemented. */
export function HomeLeak({ className, ...props }: HomeLeakProps) {
  return (
    <div data-slot="home-leak" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Leak sensor
    </div>
  );
}
