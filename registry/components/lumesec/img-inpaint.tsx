"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type ImgInpaintProps = React.ComponentProps<"div">;

/** Placeholder: Inpaint brush. Being implemented. */
export function ImgInpaint({ className, ...props }: ImgInpaintProps) {
  return (
    <div data-slot="img-inpaint" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Inpaint brush
    </div>
  );
}
