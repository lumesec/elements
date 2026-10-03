"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type ImgPlaceholderProps = React.ComponentProps<"div">;

/** Placeholder: Computed placeholder. Being implemented. */
export function ImgPlaceholder({ className, ...props }: ImgPlaceholderProps) {
  return (
    <div data-slot="img-placeholder" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Computed placeholder
    </div>
  );
}
