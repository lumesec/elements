"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type ImgMosaicProps = React.ComponentProps<"div">;

/** Placeholder: Mosaic resolve. Being implemented. */
export function ImgMosaic({ className, ...props }: ImgMosaicProps) {
  return (
    <div data-slot="img-mosaic" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Mosaic resolve
    </div>
  );
}
