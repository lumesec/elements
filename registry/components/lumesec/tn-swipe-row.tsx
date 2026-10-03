"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type TnSwipeRowProps = React.ComponentProps<"div">;

/** Placeholder: Swipe actions. Being implemented. */
export function TnSwipeRow({ className, ...props }: TnSwipeRowProps) {
  return (
    <div data-slot="tn-swipe-row" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Swipe actions
    </div>
  );
}
