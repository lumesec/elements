"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type TnReorderProps = React.ComponentProps<"div">;

/** Placeholder: Reorder list. Being implemented. */
export function TnReorder({ className, ...props }: TnReorderProps) {
  return (
    <div data-slot="tn-reorder" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Reorder list
    </div>
  );
}
