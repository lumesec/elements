"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type TnTriageProps = React.ComponentProps<"div">;

/** Placeholder: Triage deck. Being implemented. */
export function TnTriage({ className, ...props }: TnTriageProps) {
  return (
    <div data-slot="tn-triage" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Triage deck
    </div>
  );
}
