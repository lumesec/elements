"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type TnYearSpiralProps = React.ComponentProps<"div">;

/** Placeholder: Year spiral. Being implemented. */
export function TnYearSpiral({ className, ...props }: TnYearSpiralProps) {
  return (
    <div data-slot="tn-year-spiral" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Year spiral
    </div>
  );
}
