/**
 * <sv-certs> · Certificates
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/certs
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-certs.tsx.
 */
import { Base, define, esc, pixelBurst, reduced } from "@/lib/lumesec/service";

/** Detail of `change`: auto-renew was toggled or a renewal finished. `sv-shell` queues it. */
export type SvCertsChangeDetail =
  | {
      action: "auto-renew";
      /** Common name, for example `s3.lumesec.local`. */
      cert: string;
      /** Auto-renew is now on. */
      on: boolean;
    }
  | {
      action: "renew-cert";
      /** Common name, for example `s3.lumesec.local`. */
      cert: string;
    };

/** Events fired by `<sv-certs>`. */
export interface SvCertsEventMap {
  /** Auto-renew was toggled or a renewal finished. `cert` is the common name, for example `s3.lumesec.local`. */
  change: CustomEvent<SvCertsChangeDetail>;
}

/** A certificate of the internal CA. */
interface Certificate {
  /** Common name. */
  cn: string;
  /** Issuer. */
  iss: string;
  /** Lifetime in days. */
  life: number;
  /** Days left. */
  left: number;
  /** What uses it. */
  used: string;
  /** Auto-renew is on. */
  auto: boolean;
}

const INTERNAL_CA = "LumeSec internal CA";

const CERTS: readonly Certificate[] = [
  { cn: "*.lumesec.local", iss: INTERNAL_CA, life: 90, left: 61, used: "Reverse proxy · 5 routes", auto: true },
  { cn: "id.lumesec.local", iss: INTERNAL_CA, life: 90, left: 12, used: "Identity · auth-01:8443", auto: false },
  { cn: "s3.lumesec.local", iss: INTERNAL_CA, life: 90, left: 3, used: "Object store · store-01:9000", auto: false },
  { cn: "ldap.auth-01", iss: INTERNAL_CA, life: 365, left: 290, used: "Directory · auth-01:636", auto: true },
  { cn: "db-01.lumesec.local", iss: INTERNAL_CA, life: 365, left: 181, used: "PostgreSQL · db-01:5432", auto: true },
];

/** Lifetime colour: red at 7 days or fewer, amber at 21 or fewer. */
function lifetimeColor(left: number): string {
  if (left <= 7) return "var(--_bad)";
  if (left <= 21) return "var(--_warn)";
  return "var(--_fg2)";
}

/** One certificate row: name and use, lifetime meter, days left, auto-renew switch and, near expiry, Renew. */
function certRow(c: Certificate, k: number): string {
  const color = lifetimeColor(c.left);
  const name = `<span class="nm"><b>${esc(c.cn)}</b><small>${esc(c.used)}</small></span>`;
  const meterValues = `aria-valuemin="0" aria-valuemax="${c.life}" aria-valuenow="${c.left}"`;
  const meter =
    `<span class="bar" role="meter" ${meterValues} aria-label="${c.left} of ${c.life} days left">` +
    `<i style="width:${(c.left / c.life) * 100}%;--c:${color}"></i></span>`;
  const left = `<span class="left" style="color:${color}">${c.left} d</span>`;
  const autoSwitch =
    `<button class="sw" type="button" role="switch" aria-checked="${c.auto}" data-a="auto" data-k="${k}"` +
    ` aria-label="Auto-renew ${esc(c.cn)}"></button>`;
  const renew = c.left <= 21 ? `<button class="btn" type="button" data-a="renew" data-k="${k}">Renew</button>` : "";
  const actions = `<span class="acts"><span class="auto">${autoSwitch}Auto</span>${renew}</span>`;
  return `<div class="r" role="listitem" data-k="${k}">${name}${meter}${left}${actions}</div>`;
}

const STYLE = `
      :host { container-type: inline-size; }
      .card { position: relative; padding: 14px 0 4px; display: grid; gap: 10px; }
      .hd { padding: 0 14px; justify-content: space-between; flex-wrap: wrap; }
      .r { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(90px, 1fr) 64px auto; gap: 12px; align-items: center; padding: 9px 14px; border-top: 1px solid var(--_bd); font-size: 12.5px; }
      .nm { min-width: 0; } .nm b { display: block; font-family: var(--_mono); font-size: 12px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .nm small { display: block; font-size: 11.5px; color: var(--_muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .left { font-family: var(--_mono); font-size: 12px; text-align: right; font-variant-numeric: tabular-nums; }
      .acts { display: flex; gap: 8px; align-items: center; } .acts .btn { height: 26px; padding: 0 9px; font-size: 11.5px; }
      .auto { display: flex; gap: 6px; align-items: center; font-size: 11px; color: var(--_muted); }
      @container (max-width: 480px) { .r { grid-template-columns: minmax(0, 1fr) 60px; } .r .bar { grid-column: 1 / -1; grid-row: 2; } .acts { grid-column: 1 / -1; } }
      `;

const TEMPLATE = `<div class="card"><div class="hd"><div><span class="eb">Reverse proxy</span><div class="ti">Certificates</div></div><span class="sub sum" aria-live="polite"></span></div><div class="lst" role="list"></div><div class="fxl"></div></div>`;

/**
 * Certificates by remaining lifetime with what uses them and an auto-renew switch. Those within 21 days of
 * expiry can be renewed.
 */
class SvCerts extends Base {
  /** The demo certificates; renewals and switches change this copy. */
  private readonly certs: Certificate[] = CERTS.map((c) => ({ ...c }));

  constructor() {
    super(STYLE, TEMPLATE);
  }

  protected override init(): void {
    this.$(".lst").addEventListener("click", (e) => {
      const button = e.target instanceof Element ? e.target.closest<HTMLButtonElement>("[data-a]") : null;
      if (!button) return;
      const cert = this.certs[Number(button.dataset.k)];
      if (button.dataset.a === "auto") {
        cert.auto = !cert.auto;
        this.paint();
        this.emit<SvCertsChangeDetail>("change", { action: "auto-renew", cert: cert.cn, on: cert.auto });
        return;
      }
      this.renew(cert, button);
    });
    this.paint();
  }

  /** Renews a certificate after 1.4 s (50 ms under reduced motion), restoring its full lifetime. */
  private renew(cert: Certificate, button: HTMLButtonElement): void {
    button.disabled = true;
    button.textContent = "Renewing…";
    setTimeout(
      () => {
        cert.left = cert.life;
        this.paint();
        const daysLeft = this.$(`.r[data-k="${this.certs.indexOf(cert)}"] .left`);
        pixelBurst(this, this.$(".fxl"), daysLeft, { count: 30 });
        this.emit<SvCertsChangeDetail>("change", { action: "renew-cert", cert: cert.cn });
      },
      reduced() ? 50 : 1400,
    );
  }

  private paint(): void {
    const soon = this.certs.filter((c) => c.left <= 14).length;
    this.$(".sum").textContent = soon ? `${soon} expire within 14 days` : "All certificates valid for 14 days or more";
    this.$(".lst").innerHTML = this.certs.map(certRow).join("");
  }
}

define("sv-certs", SvCerts);

declare global {
  interface HTMLElementTagNameMap {
    "sv-certs": SvCerts;
  }
}

export { SvCerts };
