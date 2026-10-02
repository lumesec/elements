"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/sv-conn.element";
import type * as ElementModule from "@/components/lumesec/sv-conn.element";

/** The `<sv-conn>` element, with its properties and methods. */
export type SvConnElement = ElementModule.SvConn;

export interface SvConnProps extends Omit<LumesecElementProps<SvConnElement>, "from" | "to" | "onCopy"> {
  /** Consumer service id. Together with `to` it selects a direct dependency from the demo data, for example `from="api-1" to="redis"`. Read once on first connect. Default: `api-1`. */
  from?: string;
  /** Provider service id. If the pair is not a direct dependency, the first one (AIOP API on app-01 to PgBouncer) is shown. Read once on first connect. Default: `pgb`. */
  to?: string;
  /** Fires when Copy is pressed. `connection` is the string as displayed: masked unless Reveal is on. */
  onCopy?: (event: ElementModule.SvConnEventMap["copy"]) => void;
}

/**
 * Connection · `<sv-conn>` · LumeSec Elements, Service Map.
 * One demo connection from consumer to provider with protocol, encryption, authentication, pool use and a masked connection string.
 *
 * Demo data: Connections, protocol, authentication and the connection string come from the demo inventory, rate, pool use and latency are simulated and the secret is a placeholder; only `from` and `to` (demo service ids) choose which demo connection is shown. It cannot show your own data yet; use it as a template.
 * @see https://elements.lumesec.ai/components/service-map/conn
 */
export function SvConn({ from, to, onCopy, ...props }: SvConnProps) {
  return useLumesecElement(
    "sv-conn",
    props,
    { "from": from, "to": to },
    { "copy": onCopy },
  );
}
