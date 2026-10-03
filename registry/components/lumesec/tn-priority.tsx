"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type TnPriorityProps = React.ComponentProps<"div">;

/** Placeholder: Priority picker. Being implemented. */
export function TnPriority({ className, ...props }: TnPriorityProps) {
  return (
    <div data-slot="tn-priority" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Priority picker
    </div>
  );
}
