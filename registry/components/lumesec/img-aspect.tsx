"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type ImgAspectProps = React.ComponentProps<"div">;

/** Placeholder: Aspect morph. Being implemented. */
export function ImgAspect({ className, ...props }: ImgAspectProps) {
  return (
    <div data-slot="img-aspect" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Aspect morph
    </div>
  );
}
