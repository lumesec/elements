"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type TnRecurrenceProps = React.ComponentProps<"div">;

/** Placeholder: Recurrence picker. Being implemented. */
export function TnRecurrence({ className, ...props }: TnRecurrenceProps) {
  return (
    <div data-slot="tn-recurrence" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Recurrence picker
    </div>
  );
}
