"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type TnStickyBoardProps = React.ComponentProps<"div">;

/** Placeholder: Sticky board. Being implemented. */
export function TnStickyBoard({ className, ...props }: TnStickyBoardProps) {
  return (
    <div data-slot="tn-sticky-board" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Sticky board
    </div>
  );
}
