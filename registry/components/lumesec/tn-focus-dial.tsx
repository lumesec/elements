"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type TnFocusDialProps = React.ComponentProps<"div">;

/** Placeholder: Pomodoro dial. Being implemented. */
export function TnFocusDial({ className, ...props }: TnFocusDialProps) {
  return (
    <div data-slot="tn-focus-dial" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Pomodoro dial
    </div>
  );
}
