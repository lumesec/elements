"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type TnTagManagerProps = React.ComponentProps<"div">;

/** Placeholder: Tag manager. Being implemented. */
export function TnTagManager({ className, ...props }: TnTagManagerProps) {
  return (
    <div data-slot="tn-tag-manager" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Tag manager
    </div>
  );
}
