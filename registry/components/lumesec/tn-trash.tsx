"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type TnTrashProps = React.ComponentProps<"div">;

/** Placeholder: Archive and trash. Being implemented. */
export function TnTrash({ className, ...props }: TnTrashProps) {
  return (
    <div data-slot="tn-trash" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Archive and trash
    </div>
  );
}
