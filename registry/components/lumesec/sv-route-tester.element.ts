/**
 * <sv-route-tester> · Where does this request go?
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/route-tester
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-route-tester.tsx.
 *
 * Demo data: Routing follows the demo proxy routes and certificate and the upstream is picked at random;
 * nothing can be set (the URL is typed in). It cannot show your own data yet; use it as a template and replace
 * the invented data before it shows anything real.
 */
import {
  Base,
  INFRA,
  Stream,
  TAU,
  define,
  esc,
  hostOf,
  icon,
  reduced,
  rel,
  rgba,
  samplePath,
  strokePath,
  svcOf,
  type FxCanvas,
} from "@/lib/lumesec/service";

/** How a walkthrough ends: an HTTP status, or `TLS` when the handshake fails. */
export type SvRouteTesterStatus = 200 | 302 | 400 | 404 | "TLS";

/** Detail of `route`. */
export interface SvRouteTesterRouteDetail {
  /** 200, 302 (sign-in redirect), 404 (no route), 400 (invalid URL) or `TLS` for a failed handshake. */
  status: SvRouteTesterStatus;
  /** Id of the answering service, or null. */
  upstream: string | null;
}

/** Events fired by `<sv-route-tester>`. */
export interface SvRouteTesterEventMap {
  /**
   * The walkthrough ended. `status` is 200, 302 (sign-in redirect), 404 (no route), 400 (invalid URL) or `TLS`
   * for a failed handshake; `upstream` is the answering service id or null.
   */
  route: CustomEvent<SvRouteTesterRouteDetail>;
}

/** One stage of the walkthrough. */
interface RouteStep {
  name: string;
  detail: string;
  /** The request stops here. */
  fail?: boolean;
}

/** How the walkthrough ends. */
interface RouteResult {
  code: SvRouteTesterStatus;
  text: string;
  /** Id of the answering service. */
  svc?: string;
}

interface RoutePlan {
  steps: RouteStep[];
  result: RouteResult;
}

/** Example requests under the field; docs.lumesec.local has no route. */
const EXAMPLES: readonly string[] = [
  "https://api.lumesec.local/v1/projects",
  "https://admin.lumesec.local/",
  "https://grafana.lumesec.local/d/ops",
  "https://docs.lumesec.local/",
];

/**
 * Routes a URL against the demo proxy routes: TLS for `*.lumesec.local`, host match, the longest matching path,
 * middleware (SSO redirects), then an upstream picked at random from the route's backends.
 */
function planRoute(input: string): RoutePlan {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return {
      steps: [{ name: "Parse URL", detail: "Not a valid URL", fail: true }],
      result: { code: 400, text: "Bad request" },
    };
  }
  const host = url.hostname;
  const path = url.pathname || "/";
  const candidates = INFRA.routes.filter((r) => r.host === host);
  const route = candidates.filter((q) => path.startsWith(q.path)).sort((a, b) => b.path.length - a.path.length)[0];
  const certified = host.endsWith("lumesec.local");
  const steps: RouteStep[] = [
    {
      name: "TLS handshake",
      detail: certified ? "certificate *.lumesec.local · valid 61 days" : "no certificate for this name",
      fail: !certified,
    },
  ];
  if (!certified) return { steps, result: { code: "TLS", text: "handshake fails" } };
  const count = candidates.length;
  steps.push({
    name: "Match host",
    detail: count ? `${count} route${count > 1 ? "s" : ""} for ${host}` : `no route for ${host}`,
    fail: !count,
  });
  if (!count) return { steps, result: { code: 404, text: "No route" } };
  steps.push({ name: "Match path", detail: `${path} → route ${INFRA.routes.indexOf(route) + 1} (${route.path})` });
  const sso = route.mw.includes("SSO required");
  steps.push({ name: "Middleware", detail: route.mw.join(" → ") + (sso ? " · no session" : ""), fail: sso });
  if (sso) return { steps, result: { code: 302, text: "Redirect to id.lumesec.local to sign in" } };
  const pick = route.to[Math.floor(Math.random() * route.to.length)];
  const upstream = svcOf(pick);
  const upstreamHost = upstream && hostOf(upstream.host);
  if (!upstream || !upstreamHost) return { steps, result: { code: 404, text: "No route" } };
  const port = upstream.ports[0].p;
  steps.push({ name: "Choose upstream", detail: `${route.lb} → ${upstream.name} on ${upstreamHost.name}` });
  steps.push({ name: "Forward", detail: `${upstreamHost.ip}:${port}${path}` });
  return {
    steps,
    result: { code: 200, text: `${upstream.name} on ${upstreamHost.name}:${port} answered`, svc: pick },
  };
}

/** Pill colour of a result: green for 200, amber for the sign-in redirect, red otherwise. */
const resultColor = (code: SvRouteTesterStatus): string => {
  if (code === 200) return "var(--_ok)";
  if (code === 302) return "var(--_warn)";
  return "var(--_bad)";
};

const STYLE = `
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 12px; }
      .url { display: flex; gap: 8px; } .url input { flex: 1; min-width: 0; height: 32px; border-radius: 8px; border: 1px solid var(--_bd); background: var(--_bg); color: var(--_fg); padding: 0 10px; font-family: var(--_mono); font-size: 12px; }
      .ex { display: flex; gap: 6px; flex-wrap: wrap; } .ex button { cursor: pointer; background: none; }
      .pipe { position: relative; display: grid; gap: 6px; padding-left: 28px; }
      .pipe canvas.fx { position: absolute; left: 0; top: 0; width: 28px; height: 100%; }
      .st { display: grid; grid-template-columns: 1fr auto; gap: 2px 10px; padding: 7px 10px; border: 1px solid var(--_bd); border-radius: 9px; background: var(--_bg); font-size: 12.5px; transition: border-color .2s, opacity .2s; opacity: .45; }
      .st.on { opacity: 1; } .st.ok { border-color: var(--_bd2); } .st.fail { border-color: color-mix(in srgb, var(--_bad) 60%, var(--_bd)); opacity: 1; }
      .st b { font-weight: 600; } .st small { grid-column: 1 / -1; font-size: 11.5px; color: var(--_muted); font-family: var(--_mono); }
      .res { font-size: 13px; min-height: 1.5em; } .res b { font-weight: 600; }
      `;

const EXAMPLE_BUTTONS = EXAMPLES.map(
  (u) => `<button class="port" type="button">${u.replace("https://", "")}</button>`,
).join("");

const TEMPLATE = `<div class="card"><div><span class="eb">Reverse proxy</span><div class="ti">Where does this request go?</div></div>
        <form class="url"><input aria-label="Request URL" value="https://api.lumesec.local/v1/infer" spellcheck="false"><button class="btn pri" type="submit">${icon("arrow")}Send</button></form>
        <div class="ex">${EXAMPLE_BUTTONS}</div>
        <div class="pipe"><canvas class="fx" aria-hidden="true"></canvas></div><div class="res" aria-live="polite"></div></div>`;

/**
 * Request walkthrough for the demo reverse proxy: enter a URL and follow it through TLS, host and path matching,
 * middleware and upstream choice to the service that answers.
 */
class SvRouteTester extends Base {
  /** Steps of the current walkthrough. */
  private steps: RouteStep[] = [];
  /** How the current walkthrough ends; set by the first plan on connect. */
  private result: RouteResult | null = null;
  /** Index of the step being resolved: -1 before the first send, `steps.length` once done. */
  private at = -1;
  /** Start of the walkthrough in seconds, on the clock the frames use. */
  private t0 = 0;
  /** Particles travelling down the pipeline. */
  private readonly stream = new Stream();
  /** Opacity of the ring around the failed step, fading from 1 to 0. */
  private flash = 0;

  constructor() {
    super(STYLE, TEMPLATE);
  }

  protected override init(): void {
    this.$("form").addEventListener("submit", (e) => {
      e.preventDefault();
      this.send();
    });
    this.$(".ex").addEventListener("click", (e) => {
      const button = e.target instanceof Element ? e.target.closest("button") : null;
      if (!button) return;
      this.$<HTMLInputElement>(".url input").value = `https://${button.textContent ?? ""}`;
      this.send();
    });
    this.plan();
    this.paint(true);
  }

  /** Routes the URL currently in the field and plays the steps, as Send does. */
  send(): void {
    this.plan();
    this.at = 0;
    this.t0 = performance.now() / 1000;
    this.flash = 0;
    this.stream.ps = [];
    this.paint();
    this.kick();
  }

  private plan(): void {
    const { steps, result } = planRoute(this.$<HTMLInputElement>(".url input").value);
    this.steps = steps;
    this.result = result;
  }

  /** Renders the steps and the result line; `idle` shows the whole plan as resolved, without playing it. */
  private paint(idle = false): void {
    const pipe = this.$(".pipe");
    pipe.querySelectorAll(".st").forEach((x) => x.remove());
    const html = this.steps
      .map((s, k) => {
        const text = `<b>${k + 1}. ${esc(s.name)}</b><small>${esc(s.detail)}</small>`;
        return `<div class="${this.stepClass(s, k, idle)}">${text}</div>`;
      })
      .join("");
    pipe.insertAdjacentHTML("beforeend", html);
    const result = this.result;
    const done = idle || this.at >= this.steps.length;
    this.$(".res").innerHTML =
      done && result
        ? `<span class="pill" style="--c:${resultColor(result.code)}">${result.code}</span> ${esc(result.text)}`
        : "Routing…";
  }

  /** Resolved steps (all of them while idle) are on and ok, the current one is on, a resolved failing one fails. */
  private stepClass(step: RouteStep, k: number, idle: boolean): string {
    let state = "";
    if (idle || k < this.at) state = " on ok";
    else if (k === this.at) state = " on";
    const failed = !idle && step.fail && k < this.at ? " fail" : "";
    return `st${state}${failed}`;
  }

  /** Moves the walkthrough to step `k`; a failed step ends it at once. Fires `route` at the end. */
  private advance(k: number): void {
    this.at = Math.min(k, this.steps.length);
    if (this.steps[this.at - 1]?.fail) {
      this.at = this.steps.length;
      this.flash = 1;
    }
    this.paint();
    const result = this.result;
    if (this.at >= this.steps.length && result) {
      this.emit<SvRouteTesterRouteDetail>("route", { status: result.code, upstream: result.svc || null });
    }
  }

  protected override frame(t: number, dt: number): boolean {
    const canvas = this.$<FxCanvas>("canvas.fx");
    const g = canvas._g;
    if (!g) return false;
    const palette = this.P;
    const stepEls = this.$$(".st");
    if (!stepEls.length) return false;
    const ys = stepEls.map((el) => rel(el, canvas).cy);
    const x = 12;
    g.clearRect(0, 0, canvas._w ?? 0, canvas._h ?? 0);
    const failK = this.steps.findIndex((s) => s.fail);
    // particles stop at the failing step
    const lastK = failK >= 0 ? failK : stepEls.length - 1;
    const path = samplePath([[x, 4], [x, ys[lastK]]], 2);
    strokePath(g, samplePath([[x, 4], [x, ys[ys.length - 1]]], 2), palette.bd2, 1.5);
    ys.forEach((y, k) => {
      g.fillStyle = rgba(k < this.at ? palette.fg2 : palette.bd2);
      g.beginPath();
      g.arc(x, y, 3, 0, TAU);
      g.fill();
    });
    let busy = false;
    if (this.at >= 0 && this.at < this.steps.length) {
      const k = Math.floor((t - this.t0) / (reduced() ? 0.01 : 0.42));
      if (k > this.at) this.advance(k);
      this.stream.step(dt, path, 12, 0, 120, 3);
      busy = true;
    } else {
      this.stream.step(dt, path, 0, 0);
    }
    this.stream.draw(g, palette, path, this.dpr, 1, 0);
    if (this.flash > 0 && failK >= 0) {
      this.flash = Math.max(0, this.flash - dt * 1.6);
      g.save();
      g.globalAlpha = this.flash;
      g.strokeStyle = rgba(palette.bad);
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(x, ys[failK], 7, 0, TAU);
      g.stroke();
      g.restore();
      busy = true;
    }
    return busy || this.stream.ps.length > 0;
  }
}

define("sv-route-tester", SvRouteTester);

declare global {
  interface HTMLElementTagNameMap {
    "sv-route-tester": SvRouteTester;
  }
}

export { SvRouteTester };
