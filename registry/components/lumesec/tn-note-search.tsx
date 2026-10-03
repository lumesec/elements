"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type TnNoteSearchProps = React.ComponentProps<"div">;

/** Placeholder: Note search. Being implemented. */
export function TnNoteSearch({ className, ...props }: TnNoteSearchProps) {
  return (
    <div data-slot="tn-note-search" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Note search
    </div>
  );
}
