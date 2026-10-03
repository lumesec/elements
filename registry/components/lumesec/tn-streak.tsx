"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type TnStreakProps = React.ComponentProps<"div">;

/** Placeholder: Streak chain. Being implemented. */
export function TnStreak({ className, ...props }: TnStreakProps) {
  return (
    <div data-slot="tn-streak" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Streak chain
    </div>
  );
}
