"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type TnWeekPlanProps = React.ComponentProps<"div">;

/** Placeholder: Week planner. Being implemented. */
export function TnWeekPlan({ className, ...props }: TnWeekPlanProps) {
  return (
    <div data-slot="tn-week-plan" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Week planner
    </div>
  );
}
