"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type TnNoteGridProps = React.ComponentProps<"div">;

/** Placeholder: Note grid. Being implemented. */
export function TnNoteGrid({ className, ...props }: TnNoteGridProps) {
  return (
    <div data-slot="tn-note-grid" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Note grid
    </div>
  );
}
