"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type TnBulkSelectProps = React.ComponentProps<"div">;

/** Placeholder: Bulk select. Being implemented. */
export function TnBulkSelect({ className, ...props }: TnBulkSelectProps) {
  return (
    <div data-slot="tn-bulk-select" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Bulk select
    </div>
  );
}
