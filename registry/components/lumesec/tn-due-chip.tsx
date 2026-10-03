"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type TnDueChipProps = React.ComponentProps<"div">;

/** Placeholder: Due chip. Being implemented. */
export function TnDueChip({ className, ...props }: TnDueChipProps) {
  return (
    <div data-slot="tn-due-chip" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Due chip
    </div>
  );
}
