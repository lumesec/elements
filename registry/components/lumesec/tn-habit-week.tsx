"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type TnHabitWeekProps = React.ComponentProps<"div">;

/** Placeholder: Habit week. Being implemented. */
export function TnHabitWeek({ className, ...props }: TnHabitWeekProps) {
  return (
    <div data-slot="tn-habit-week" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Habit week
    </div>
  );
}
