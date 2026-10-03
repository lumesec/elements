"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type TnSnoozeProps = React.ComponentProps<"div">;

/** Placeholder: Snooze menu. Being implemented. */
export function TnSnooze({ className, ...props }: TnSnoozeProps) {
  return (
    <div data-slot="tn-snooze" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Snooze menu
    </div>
  );
}
