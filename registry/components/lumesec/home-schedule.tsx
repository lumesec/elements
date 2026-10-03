"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type HomeScheduleProps = React.ComponentProps<"div">;

/** Placeholder: Weekly schedule. Being implemented. */
export function HomeSchedule({ className, ...props }: HomeScheduleProps) {
  return (
    <div data-slot="home-schedule" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Weekly schedule
    </div>
  );
}
