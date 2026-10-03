"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type TnMarkerProps = React.ComponentProps<"div">;

/** Placeholder: Highlighter. Being implemented. */
export function TnMarker({ className, ...props }: TnMarkerProps) {
  return (
    <div data-slot="tn-marker" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Highlighter
    </div>
  );
}
