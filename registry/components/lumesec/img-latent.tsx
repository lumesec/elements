"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type ImgLatentProps = React.ComponentProps<"div">;

/** Placeholder: Latent decode. Being implemented. */
export function ImgLatent({ className, ...props }: ImgLatentProps) {
  return (
    <div data-slot="img-latent" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Latent decode
    </div>
  );
}
