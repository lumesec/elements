"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type TnUndoBarProps = React.ComponentProps<"div">;

/** Placeholder: Undo bar. Being implemented. */
export function TnUndoBar({ className, ...props }: TnUndoBarProps) {
  return (
    <div data-slot="tn-undo-bar" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Undo bar
    </div>
  );
}
