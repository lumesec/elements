"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type TnInspectorProps = React.ComponentProps<"div">;

/** Placeholder: Task inspector. Being implemented. */
export function TnInspector({ className, ...props }: TnInspectorProps) {
  return (
    <div data-slot="tn-inspector" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Task inspector
    </div>
  );
}
