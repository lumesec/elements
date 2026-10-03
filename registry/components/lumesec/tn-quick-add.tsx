"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type TnQuickAddProps = React.ComponentProps<"div">;

/** Placeholder: Quick add. Being implemented. */
export function TnQuickAdd({ className, ...props }: TnQuickAddProps) {
  return (
    <div data-slot="tn-quick-add" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Quick add
    </div>
  );
}
