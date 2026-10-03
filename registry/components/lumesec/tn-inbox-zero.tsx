"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type TnInboxZeroProps = React.ComponentProps<"div">;

/** Placeholder: Inbox zero. Being implemented. */
export function TnInboxZero({ className, ...props }: TnInboxZeroProps) {
  return (
    <div data-slot="tn-inbox-zero" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Inbox zero
    </div>
  );
}
