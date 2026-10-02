/**
 * Demo wiring for previews, ported from the lab gallery pages. Each setup is scoped to
 * one preview root, may return a cleanup, and only touches the demo markup.
 */
type Cleanup = () => void;
type Setup = (root: HTMLElement) => Cleanup | void;

const $ = <T extends Element = HTMLElement & Record<string, any>>(root: ParentNode, s: string) => root.querySelector(s) as T | null;
const $$ = <T extends Element = HTMLElement & Record<string, any>>(root: ParentNode, s: string) => [...root.querySelectorAll(s)] as T[];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Fire once when the element is mostly visible. */
function onSeen(el: Element, fn: () => void, threshold = 0.5): Cleanup {
  let done = false;
  const io = new IntersectionObserver(
    (es) => {
      if (done || !es.some((e) => e.isIntersecting)) return;
      done = true;
      io.disconnect();
      fn();
    },
    { threshold },
  );
  io.observe(el);
  return () => io.disconnect();
}

function timers() {
  const ids: number[] = [];
  return {
    timeout: (fn: () => void, ms: number) => ids.push(window.setTimeout(fn, ms)),
    interval: (fn: () => void, ms: number) => {
      const id = window.setInterval(fn, ms);
      ids.push(id);
      return id;
    },
    clear: () => ids.forEach((id) => (clearTimeout(id), clearInterval(id))),
  };
}

export const demoSetups: Record<string, Setup> = {
  "ui-thinking": (root) => {
    const t = timers();
    const think = $(root, "ui-thinking");
    t.timeout(() => {
      if (think && think.getAttribute("state") !== "done") think.finish?.();
    }, 6400);
    return t.clear;
  },
  "ui-toast-stack": (root) => {
    const t = timers();
    const ts = $(root, "ui-toast-stack");
    t.timeout(() => ts?.show?.(), 500);
    t.timeout(() => ts?.show?.(), 900);
    return t.clear;
  },

  /* ---------------------------------------------------------------- Pixel HD */
  "hf-composer": (root) => {
    const comp = $(root, "#comp");
    const out = $(root, "#compOut");
    const on = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (out) out.textContent = `send → “${d.text}” at ${d.effort}`;
    };
    comp?.addEventListener("send", on);
    return () => comp?.removeEventListener("send", on);
  },
  "hf-progress": (root) => {
    let upT = 0;
    const go = $(root, "#upGo");
    const run = () => {
      const up = $(root, "#up");
      let v = 0;
      clearInterval(upT);
      up?.setAttribute("value", "0");
      upT = window.setInterval(() => {
        v = Math.min(100, v + 2 + Math.random() * 5);
        up?.setAttribute("value", String(Math.round(v)));
        if (v >= 100) clearInterval(upT);
      }, 120);
    };
    go?.addEventListener("click", run);
    return () => (go?.removeEventListener("click", run), clearInterval(upT));
  },
  "hf-gauge": (root) => {
    const handlers = $$(root, "[data-g]").map((b) => {
      const fn = () => {
        const g = $(root, "#gg");
        if (!g) return;
        const v = +(g.getAttribute("value") ?? 0);
        g.value = b.dataset.g === "random" ? Math.round(Math.random() * 100) : Math.max(0, Math.min(100, v + +(b.dataset.g ?? 0)));
      };
      b.addEventListener("click", fn);
      return () => b.removeEventListener("click", fn);
    });
    return () => handlers.forEach((h) => h());
  },
  "hf-countdown": (root) => {
    const b = $(root, "#cdGo");
    const fn = () => $(root, "#cd")?.restart?.(12);
    b?.addEventListener("click", fn);
    return () => b?.removeEventListener("click", fn);
  },
  "hf-banner": (root) => {
    const b = $(root, "#bnBack");
    const fn = () => $(root, "#bn")?.show?.();
    b?.addEventListener("click", fn);
    return () => b?.removeEventListener("click", fn);
  },
  "hf-effort": (root) => {
    const ef = $(root, "#ef");
    if (!ef) return;
    const t = timers();
    const off = onSeen(
      ef,
      () => {
        t.timeout(() => (ef.value = "max"), 700);
        t.timeout(() => (ef.value = "ultracode"), 1500);
      },
      0.6,
    );
    return () => (off(), t.clear());
  },
  "hf-stat": (root) => {
    const b = $(root, "#stGo");
    const fn = () => {
      const s = $(root, "#st");
      if (s) s.value = Math.round(+(s.getAttribute("value") ?? 0) * (0.95 + Math.random() * 0.12));
    };
    b?.addEventListener("click", fn);
    return () => b?.removeEventListener("click", fn);
  },

  /* ---------------------------------------------------------------- Pixel HD 2 */
  "hf-split": (root) => {
    const spl = $(root, "#spl");
    const out = $(root, "#splOut");
    const sel = (e: Event) => out && (out.textContent = `select → ${(e as CustomEvent).detail.value}`);
    const act = (e: Event) => out && (out.textContent = `action → ${(e as CustomEvent).detail.value}`);
    spl?.addEventListener("select", sel);
    spl?.addEventListener("action", act);
    return () => (spl?.removeEventListener("select", sel), spl?.removeEventListener("action", act));
  },
  "hf-dialog": (root) => {
    const dlg = $(root, "#dlg");
    const out = $(root, "#dlgOut");
    const fn = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (out) out.textContent = d.returnValue === "send" ? `send → ${d.emails || "(no emails)"} as ${d.role}` : `closed (${d.returnValue || "dismissed"})`;
    };
    dlg?.addEventListener("close", fn);
    return () => dlg?.removeEventListener("close", fn);
  },
  "hf-error": (root) => {
    const hs = $$(root, "[data-err]").map((b) => {
      const fn = () => $(root, "#err")?.setAttribute("code", b.dataset.err ?? "");
      b.addEventListener("click", fn);
      return () => b.removeEventListener("click", fn);
    });
    return () => hs.forEach((h) => h());
  },
  "hf-graph": (root) => {
    const g = $(root, "#gph");
    if (!g) return;
    const t = timers();
    const off = onSeen(g, () => t.timeout(() => g.run?.(), 500));
    return () => (off(), t.clear());
  },

  /* ---------------------------------------------------------------- Pixel UI */
  "px-button": (root) => {
    const hs = $$(root, "px-button").map((b) => {
      if (b.hasAttribute("demo")) return () => {};
      const fn = () => b.run?.(() => sleep(1300));
      b.addEventListener("click", fn);
      return () => b.removeEventListener("click", fn);
    });
    return () => hs.forEach((h) => h());
  },
  "px-checkbox": (root) => {
    const all = $(root, "#all");
    const kids = $$(root, "px-checkbox.child");
    if (!all) return;
    const syncAll = () => {
      const n = kids.filter((k) => k.checked).length;
      all.checked = n === kids.length;
      all.indeterminate = n > 0 && n < kids.length;
    };
    const onAll = () => {
      kids.forEach((k) => (k.checked = all.checked));
      syncAll();
    };
    kids.forEach((k) => k.addEventListener("change", syncAll));
    all.addEventListener("change", onAll);
    const id = requestAnimationFrame(syncAll);
    return () => {
      cancelAnimationFrame(id);
      kids.forEach((k) => k.removeEventListener("change", syncAll));
      all.removeEventListener("change", onAll);
    };
  },
  "px-toaster": (root) => {
    const toasts = $(root, "#toasts");
    const t = timers();
    const hs = $$(root, "[data-toast]").map((b) => {
      const fn = () => {
        const k = b.dataset.toast;
        if (k === "success") toasts?.show?.({ title: "Changes saved", desc: "Your settings are up to date.", type: "success" });
        if (k === "error") toasts?.show?.({ title: "Upload failed", desc: "report.pdf is over the 30 MB limit.", type: "error" });
        if (k === "undo") toasts?.show?.({ title: "3 files deleted", type: "info", duration: 6000, action: { label: "Undo", onClick: () => toasts?.show?.({ title: "Files restored", type: "success" }) } });
      };
      b.addEventListener("click", fn);
      return () => b.removeEventListener("click", fn);
    });
    t.timeout(() => toasts?.show?.({ title: "Changes saved", desc: "Your settings are up to date.", type: "success", duration: 0 }), 300);
    return () => (hs.forEach((h) => h()), t.clear());
  },
  "px-progress": (root) => {
    let upT = 0;
    const up = $(root, "#up");
    const go = $(root, "#upGo");
    const run = () => {
      let v = 0;
      clearInterval(upT);
      if (up) up.value = 0;
      upT = window.setInterval(() => {
        v = Math.min(100, v + 2 + Math.random() * 5);
        if (up) up.value = Math.round(v);
        if (v >= 100) clearInterval(upT);
      }, 120);
    };
    go?.addEventListener("click", run);
    const id = requestAnimationFrame(() => up && (up.value = 38));
    return () => (go?.removeEventListener("click", run), clearInterval(upT), cancelAnimationFrame(id));
  },
  "px-ring": (root) => {
    const up = $(root, "#ringUp");
    const reset = $(root, "#ringReset");
    const a = () => {
      const r = $(root, "#ring");
      if (r) r.value = Math.min(100, (+(r.getAttribute("value") ?? 0) || 0) + 10);
    };
    const b = () => {
      const r = $(root, "#ring");
      if (r) r.value = 0;
    };
    up?.addEventListener("click", a);
    reset?.addEventListener("click", b);
    return () => (up?.removeEventListener("click", a), reset?.removeEventListener("click", b));
  },
  "px-skeleton": (root) => {
    const sk = $(root, "#sk");
    const go = $(root, "#skGo");
    const t = timers();
    t.timeout(() => sk?.removeAttribute("loading"), 1400);
    const fn = () => {
      sk?.setAttribute("loading", "");
      t.timeout(() => sk?.removeAttribute("loading"), 1600);
    };
    go?.addEventListener("click", fn);
    return () => (go?.removeEventListener("click", fn), t.clear());
  },
  "px-empty": (root) => {
    const hs = $$(root, "[data-kind]").map((b) => {
      const fn = () => $(root, "#emp")?.setAttribute("kind", b.dataset.kind ?? "");
      b.addEventListener("click", fn);
      return () => b.removeEventListener("click", fn);
    });
    return () => hs.forEach((h) => h());
  },
  "px-alert": (root) => {
    const b = $(root, "#alertsBack");
    const fn = () => $$(root, "px-alert").forEach((a) => a.show?.());
    b?.addEventListener("click", fn);
    return () => b?.removeEventListener("click", fn);
  },
  "px-bars": (root) => {
    const BARS: Record<string, string> = { week: "Mon:12,Tue:18,Wed:9,Thu:22,Fri:17,Sat:6,Sun:4", last: "Mon:8,Tue:11,Wed:15,Thu:13,Fri:20,Sat:9,Sun:3" };
    const hs = $$(root, "[data-bars]").map((b) => {
      const fn = () => $(root, "#bars")?.setAttribute("data", BARS[b.dataset.bars ?? "week"]);
      b.addEventListener("click", fn);
      return () => b.removeEventListener("click", fn);
    });
    return () => hs.forEach((h) => h());
  },
  "px-kpi": (root) => {
    const go = $(root, "#kpiGo");
    const fn = () => {
      for (const [id, k] of [
        ["#kpi1", 1000],
        ["#kpi2", 1],
      ] as const) {
        const el = $(root, id);
        if (!el) continue;
        const v = +(el.getAttribute("value") ?? 0);
        const nv = Math.round(v * (id === "#kpi1" ? 0.94 + Math.random() * 0.14 : 0.9 + Math.random() * 0.18));
        const d = (el.getAttribute("data") ?? "").split(",").slice(1);
        d.push(String(Math.round(nv / k)));
        el.setAttribute("data", d.join(","));
        el.setAttribute("value", String(nv));
      }
    };
    go?.addEventListener("click", fn);
    return () => go?.removeEventListener("click", fn);
  },
  "px-input": (root) => formEcho(root),
};

/** The Pixel UI form demo prints what the form would submit. */
function formEcho(root: HTMLElement): Cleanup | void {
  const form = $<HTMLFormElement>(root, "#demoForm");
  if (!form) return;
  const fn = (e: Event) => {
    e.preventDefault();
    const rows = [...new FormData(form)].map(([k, v]) => `${k}: ${v}`).join("\n");
    const out = $(root, "#formOut");
    if (out) out.textContent = rows || "(empty)";
  };
  form.addEventListener("submit", fn);
  return () => form.removeEventListener("submit", fn);
}

/** Buttons the gallery placed beside a demo (data-act), mapped to element methods. */
export const demoActions: Record<string, (root: HTMLElement) => void> = {
  "think-finish": (root) => $(root, "ui-thinking")?.finish?.(),
  "think-restart": (root) => $(root, "ui-thinking")?.restart?.(),
  "ctx-add": (root) => $(root, "ui-context-meter")?.add?.(14),
  "ctx-compact": (root) => $(root, "ui-context-meter")?.compact?.(),
};
