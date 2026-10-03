"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type TnAttachmentsProps = React.ComponentProps<"div">;

/** Placeholder: Attachments. Being implemented. */
export function TnAttachments({ className, ...props }: TnAttachmentsProps) {
  return (
    <div data-slot="tn-attachments" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Attachments
    </div>
  );
}
