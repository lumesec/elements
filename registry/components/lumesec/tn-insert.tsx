"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type TnInsertProps = React.ComponentProps<"div">;

/** Placeholder: Drag to insert. Being implemented. */
export function TnInsert({ className, ...props }: TnInsertProps) {
  return (
    <div data-slot="tn-insert" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Drag to insert
    </div>
  );
}
