"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type TnTaskRowProps = React.ComponentProps<"div">;

/** Placeholder: Task row. Being implemented. */
export function TnTaskRow({ className, ...props }: TnTaskRowProps) {
  return (
    <div data-slot="tn-task-row" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Task row
    </div>
  );
}
