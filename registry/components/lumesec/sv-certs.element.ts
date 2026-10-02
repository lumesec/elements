/**
 * <sv-certs> · Certificates
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/certs
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-certs.tsx.
 *
 * Data: set `data` (property, or JSON in the attribute) to your certificates. Without it the list shows five
 * invented demo certificates and Renew is simulated. With it, Renew only asks your app to renew (the
 * `change` event) and shows "Renewing…" until your app updates that certificate in `data`.
 */
import { finite, isRecord, readJson, rows, text, toDate } from "@/lib/lumesec/data";
import { Base, define, esc, pixelBurst, reduced } from "@/lib/lumesec/service";

/**
 * Detail of `change`: auto-renew was toggled, or a renewal was requested. With `data` set, `renew-cert` fires
 * when Renew is pressed and your app does the renewal; in demo mode it fires when the simulated renewal
 * finishes. `sv-shell` queues it.
 */
export type SvCertsChangeDetail =
  | {
      action: "auto-renew";
      /** Common name, for example `s3.lumesec.local`. */
      cert: string;
      /** The certificate's `id` from `data`, or its common name. */
      id: string;
      /** Auto-renew is now on. */
      on: boolean;
    }
  | {
      action: "renew-cert";
      /** Common name, for example `s3.lumesec.local`. */
      cert: string;
      /** The certificate's `id` from `data`, or its common name. */
      id: string;
    };

/** Events fired by `<sv-certs>`. */
export interface SvCertsEventMap {
  /** Auto-renew was toggled or a renewal was requested. `cert` is the common name, for example `s3.lumesec.local`. */
  change: CustomEvent<SvCertsChangeDetail>;
}

/** One certificate of `data`. It needs a `name` and either `expires` or `daysLeft`; other entries are dropped. */
export interface SvCertsDatum {
  /** Common name, for example `s3.example.com`. */
  name: string;
  /** Your identifier (serial number, fingerprint), returned in `change` events; defaults to `name`. Keep it unique. */
  id?: string;
  /** Issuing CA, shown when there is no `usedBy` and in the tooltip of the name. */
  issuer?: string;
  /** Expiry as an ISO string, epoch ms or `Date`. Days left are computed from it. */
  expires?: string | number | Date;
  /** Days left, used when `expires` is missing. Negative means expired. */
  daysLeft?: number;
  /** Issue date as an ISO string, epoch ms or `Date`; with `expires` it gives the lifetime. */
  issued?: string | number | Date;
  /** Full lifetime in days, the length of the meter. Default: from `issued` to `expires`, else 90 or the days left if more. */
  lifetimeDays?: number;
  /** What uses the certificate, for example `Reverse proxy · 5 routes`. */
  usedBy?: string;
  /** Auto-renew is on. */
  autoRenew?: boolean;
  /** A renewal is in progress: shows "Renewing…". Changing the entry (for example to `false`) ends it. */
  renewing?: boolean;
}

/** A certificate as shown. */
interface Certificate {
  /** Identifier for events and the pending renewal: your `id`, else the common name. */
  key: string;
  /** Common name. */
  cn: string;
  /** Issuer; empty when unknown. */
  iss: string;
  /** Lifetime in days. */
  life: number;
  /** Days left, refreshed from `exp` on every paint. */
  left: number;
  /** Expiry, when known; null for the demo and for `daysLeft` data. */
  exp: Date | null;
  /** What uses it; empty when unknown. */
  used: string;
  /** Auto-renew is on. */
  auto: boolean;
  /** Your app reports a renewal in progress. */
  renewing: boolean;
  /** Fingerprint of the entry in `data`; a renewal is pending until it changes. Empty for the demo. */
  sig: string;
  /** The entry as parsed, returned by the `data` getter; null for the demo. */
  src: SvCertsDatum | null;
}

const INTERNAL_CA = "LumeSec internal CA";

/** A demo certificate: no expiry date, no data entry. */
const demo = (cn: string, life: number, left: number, used: string, auto: boolean): Certificate => ({
  key: cn,
  cn,
  iss: INTERNAL_CA,
  life,
  left,
  exp: null,
  used,
  auto,
  renewing: false,
  sig: "",
  src: null,
});

const CERTS: readonly Certificate[] = [
  demo("*.lumesec.local", 90, 61, "Reverse proxy · 5 routes", true),
  demo("id.lumesec.local", 90, 12, "Identity · auth-01:8443", false),
  demo("s3.lumesec.local", 90, 3, "Object store · store-01:9000", false),
  demo("ldap.auth-01", 365, 290, "Directory · auth-01:636", true),
  demo("db-01.lumesec.local", 365, 181, "PostgreSQL · db-01:5432", true),
];

const DAY = 864e5;

/** Whole days until `d`; negative once it has passed. */
const daysUntil = (d: Date): number => Math.floor((d.getTime() - Date.now()) / DAY);

/** Normalises `data`: records with a name and an expiry or days left; anything else is dropped. Not an array gives null. */
const parseCerts = (value: unknown): Certificate[] | null =>
  rows(value, (entry) => {
    if (!isRecord(entry)) return null;
    const cn = text(entry.name).trim();
    const exp = toDate(entry.expires);
    const given = finite(entry.daysLeft, NaN);
    if (!cn || (!exp && !Number.isFinite(given))) return null;
    const left = exp ? daysUntil(exp) : Math.round(given);
    const issued = toDate(entry.issued);
    const lifetime = finite(entry.lifetimeDays, NaN);
    let life = lifetime > 0 ? Math.round(lifetime) : 0;
    if (!life && exp && issued && exp > issued) life = Math.round((exp.getTime() - issued.getTime()) / DAY);
    if (!life) life = Math.max(90, left);
    const id = text(entry.id).trim();
    const iss = text(entry.issuer).trim();
    const used = text(entry.usedBy).trim();
    const auto = entry.autoRenew === true;
    const renewing = entry.renewing === true;
    const src: SvCertsDatum = { name: cn };
    if (id) src.id = id;
    if (iss) src.issuer = iss;
    if (exp) src.expires = exp.toISOString();
    if (Number.isFinite(given)) src.daysLeft = given;
    if (issued) src.issued = issued.toISOString();
    if (lifetime > 0) src.lifetimeDays = lifetime;
    if (used) src.usedBy = used;
    if (typeof entry.autoRenew === "boolean") src.autoRenew = auto;
    if (typeof entry.renewing === "boolean") src.renewing = renewing;
    return { key: id || cn, cn, iss, life, left, exp, used, auto, renewing, sig: JSON.stringify(src), src };
  });

/** Lifetime colour: red at 7 days or fewer, amber at 21 or fewer. */
function lifetimeColor(left: number): string {
  if (left <= 7) return "var(--_bad)";
  if (left <= 21) return "var(--_warn)";
  return "var(--_fg2)";
}

/** Meter label: days left, expires today, or expired. */
function lifetimeLabel(c: Certificate): string {
  if (c.left < 0) return `Expired ${-c.left} day${c.left === -1 ? "" : "s"} ago`;
  if (c.left === 0) return "Expires today";
  return `${c.left} of ${c.life} days left`;
}

/**
 * One certificate row: name and use, lifetime meter, days left, auto-renew switch and, near expiry or while
 * renewing, Renew. A pending Renew keeps its `data-*` attributes so focus stays on it across re-renders.
 */
function certRow(c: Certificate, k: number, pending: boolean): string {
  const color = lifetimeColor(c.left);
  const sub = c.used || (c.iss ? `Issued by ${c.iss}` : "");
  const tip = [c.cn, c.used, c.iss && `Issued by ${c.iss}`].filter(Boolean).join(" · ");
  const name = `<span class="nm" title="${esc(tip)}"><b>${esc(c.cn)}</b><small>${esc(sub)}</small></span>`;
  const now = Math.min(c.life, Math.max(0, c.left));
  const meterValues = `aria-valuemin="0" aria-valuemax="${c.life}" aria-valuenow="${now}"`;
  const meter =
    `<span class="bar" role="meter" ${meterValues} aria-label="${lifetimeLabel(c)}">` +
    `<i style="width:${(now / c.life) * 100}%;--c:${color}"></i></span>`;
  const left = `<span class="left" style="color:${color}">${c.left < 0 ? "Expired" : `${c.left} d`}</span>`;
  const autoSwitch =
    `<button class="sw" type="button" role="switch" aria-checked="${c.auto}" data-a="auto" data-k="${k}"` +
    ` aria-label="Auto-renew ${esc(c.cn)}"></button>`;
  const renewLabel = `aria-label="${pending ? "Renewing" : "Renew"} ${esc(c.cn)}"`;
  const renew =
    pending || c.left <= 21
      ? `<button class="btn" type="button" data-a="renew" data-k="${k}" ${renewLabel}${pending ? ' aria-disabled="true"' : ""}>` +
        `${pending ? "Renewing…" : "Renew"}</button>`
      : "";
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
      .acts .btn[aria-disabled="true"] { opacity: .5; cursor: default; } .acts .btn[aria-disabled="true"]:active { transform: none; }
      .auto { display: flex; gap: 6px; align-items: center; font-size: 11px; color: var(--_muted); }
      .empty { margin: 0; padding: 14px; border-top: 1px solid var(--_bd); font-size: 12.5px; color: var(--_muted); }
      @container (max-width: 480px) { .r { grid-template-columns: minmax(0, 1fr) 60px; } .r .bar { grid-column: 1 / -1; grid-row: 2; } .acts { grid-column: 1 / -1; } }
      `;

const TEMPLATE = `<div class="card"><div class="hd"><div><span class="eb">Reverse proxy</span><div class="ti">Certificates</div></div><span class="sub sum" aria-live="polite"></span></div><div class="lst" role="list"></div><p class="empty" hidden>No certificates</p><div class="fxl"></div></div>`;

/**
 * Certificates by remaining lifetime with what uses them and an auto-renew switch. Those within 21 days of
 * expiry can be renewed.
 */
class SvCerts extends Base {
  static observedAttributes = ["data"];

  /** The demo certificates; simulated renewals and switches change this copy. */
  private readonly demoCerts: Certificate[] = CERTS.map((c) => ({ ...c }));
  /** Your certificates from `data`; null shows the demo certificates. */
  private input: Certificate[] | null = null;
  /** Pending renewals: certificate key → its `sig` when Renew was pressed. */
  private readonly pending = new Map<string, string>();
  /** Set once `init` has run, so data set before connecting is painted then. */
  private ready = false;

  constructor() {
    super(STYLE, TEMPLATE);
  }

  /** The certificates shown: yours, or the demo copy. */
  private get certs(): Certificate[] {
    return this.input ?? this.demoCerts;
  }

  attributeChangedCallback(name: string): void {
    if (name === "data") this.load(parseCerts(readJson(this)));
  }

  /** Your certificates; `null` while the list shows the demo certificates. Setting it re-renders the list. */
  get data(): readonly SvCertsDatum[] | null {
    return this.input && this.input.flatMap((c) => (c.src ? [c.src] : []));
  }

  set data(value: readonly SvCertsDatum[] | null) {
    this.load(parseCerts(value));
  }

  /**
   * Swaps in new certificates. A pending renewal ends when its certificate changed or is gone; a lifetime that
   * grew gets the renewal burst. Switching between demo and your data drops every pending renewal.
   */
  private load(next: Certificate[] | null): void {
    const before = this.input;
    this.input = next;
    const renewed: string[] = [];
    if (!before || !next) this.pending.clear();
    else {
      for (const [key, sig] of this.pending) {
        const now = next.find((c) => c.key === key);
        if (now && now.sig === sig) continue;
        this.pending.delete(key);
        const was = before.find((c) => c.key === key);
        if (now && was && now.left > was.left) renewed.push(key);
      }
    }
    if (!this.ready) return;
    this.keepFocus(() => this.paint());
    for (const key of renewed) this.burst(this.certs.findIndex((c) => c.key === key));
  }

  protected override init(): void {
    this.ready = true;
    this.$(".lst").addEventListener("click", (e) => {
      const button = e.target instanceof Element ? e.target.closest<HTMLButtonElement>("[data-a]") : null;
      const cert = button ? this.certs[Number(button.dataset.k)] : undefined;
      if (!button || !cert) return;
      if (button.dataset.a === "auto") {
        cert.auto = !cert.auto;
        if (cert.src) cert.src = { ...cert.src, autoRenew: cert.auto };
        this.keepFocus(() => this.paint());
        this.emit<SvCertsChangeDetail>("change", { action: "auto-renew", cert: cert.cn, id: cert.key, on: cert.auto });
        return;
      }
      if (this.isPending(cert)) return;
      this.renew(cert);
    });
    // days left count down from `expires` while the page stays open
    this.every(36e5, () => {
      if (this.input?.some((c) => c.exp)) this.keepFocus(() => this.paint());
    });
    this.paint();
  }

  private isPending(c: Certificate): boolean {
    return c.renewing || this.pending.has(c.key);
  }

  /**
   * With your data: marks the certificate pending and asks your app to renew it. In demo mode: renews after
   * 1.4 s (50 ms under reduced motion), restoring the full lifetime.
   */
  private renew(cert: Certificate): void {
    this.pending.set(cert.key, cert.sig);
    this.keepFocus(() => this.paint());
    if (this.input) {
      this.emit<SvCertsChangeDetail>("change", { action: "renew-cert", cert: cert.cn, id: cert.key });
      return;
    }
    setTimeout(
      () => {
        // your data arrived meanwhile: the demo renewal is void
        if (this.input || !this.pending.delete(cert.key)) return;
        cert.left = cert.life;
        this.keepFocus(() => this.paint());
        this.burst(this.demoCerts.indexOf(cert));
        this.emit<SvCertsChangeDetail>("change", { action: "renew-cert", cert: cert.cn, id: cert.key });
      },
      reduced() ? 50 : 1400,
    );
  }

  /** Pixel burst from the days left of row `k`. */
  private burst(k: number): void {
    if (k < 0) return;
    pixelBurst(this, this.$(".fxl"), this.$(`.r[data-k="${k}"] .left`), { count: 30 });
  }

  private paint(): void {
    const certs = this.certs;
    for (const c of certs) if (c.exp) c.left = daysUntil(c.exp);
    const expired = certs.filter((c) => c.left < 0).length;
    const soon = certs.filter((c) => c.left >= 0 && c.left <= 14).length;
    const parts = [expired ? `${expired} expired` : "", soon ? `${soon} expire within 14 days` : ""].filter(Boolean);
    this.$(".sum").textContent = !certs.length
      ? "No certificates"
      : parts.length
        ? parts.join(" · ")
        : "All certificates valid for 14 days or more";
    this.$(".lst").innerHTML = certs.map((c, k) => certRow(c, k, this.isPending(c))).join("");
    this.$(".lst").hidden = !certs.length;
    this.$(".empty").hidden = certs.length > 0;
  }
}

define("sv-certs", SvCerts);

declare global {
  interface HTMLElementTagNameMap {
    "sv-certs": SvCerts;
  }
}

export { SvCerts };
