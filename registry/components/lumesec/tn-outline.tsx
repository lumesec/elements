"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type TnOutlineProps = React.ComponentProps<"div">;

/** Placeholder: Outline editor. Being implemented. */
export function TnOutline({ className, ...props }: TnOutlineProps) {
  return (
    <div data-slot="tn-outline" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Outline editor
    </div>
  );
}
