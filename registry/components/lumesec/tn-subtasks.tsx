"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type TnSubtasksProps = React.ComponentProps<"div">;

/** Placeholder: Subtask ring. Being implemented. */
export function TnSubtasks({ className, ...props }: TnSubtasksProps) {
  return (
    <div data-slot="tn-subtasks" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Subtask ring
    </div>
  );
}
