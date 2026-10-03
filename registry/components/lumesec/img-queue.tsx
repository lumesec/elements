"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type ImgQueueProps = React.ComponentProps<"div">;

/** Placeholder: Generation queue. Being implemented. */
export function ImgQueue({ className, ...props }: ImgQueueProps) {
  return (
    <div data-slot="img-queue" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Generation queue
    </div>
  );
}
