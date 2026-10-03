"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

/** Placeholder props until the component is implemented. */
export type HomeFirmwareProps = React.ComponentProps<"div">;

/** Placeholder: Firmware update. Being implemented. */
export function HomeFirmware({ className, ...props }: HomeFirmwareProps) {
  return (
    <div data-slot="home-firmware" className={cn("rounded-xl border border-dashed border-border p-6 text-[13px] text-muted-foreground", className)} {...props}>
      Firmware update
    </div>
  );
}
