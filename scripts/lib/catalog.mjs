// Collections, families and per-kit source files. The single source of truth for how
// the lab's kits map onto the public catalog.

export const SITE_URL = "https://elements.lumesec.ai";

/** Shared engines. One per kit lineage. */
export const FAMILIES = {
  interaction: { file: "interaction-kit.js", title: "Interaction engine" },
  pixel: { file: "pixel-hd-2.js", title: "Pixel engine" },
  network: { file: "lumesec-network-kit.js", title: "Network engine" },
  service: { file: "lumesec-service-map-kit.js", title: "Service Map engine" },
};

export const COLLECTIONS = [
  {
    slug: "interaction",
    title: "Interaction",
    prefix: "ui-",
    summary: "Micro-interactions on everyday controls: send buttons, toggles, dials, meters.",
    description:
      "Ordinary controls with one considered motion each. The effect switches on for the state that matters and stays out of the way for the rest.",
  },
  {
    slug: "pixel-lab",
    title: "Pixel Lab",
    prefix: "px-",
    summary: "Components that live in a pixel lattice: meters, gauges, orbs, radars, AI moments.",
    description:
      "The visual is the data. Meters, gauges, clocks and model moments drawn on a 4 px lattice, with shine near the active edge.",
  },
  {
    slug: "pixel-ui",
    title: "Pixel UI",
    prefix: "px-",
    summary: "Form controls you can ship, each with one pixel detail.",
    description:
      "Text fields, selects, date pickers, toasts, tabs and charts as React components on your Tailwind theme. They submit with native forms and are keyboard complete, with a single pixel detail each.",
  },
  {
    slug: "pixel-hd",
    title: "Pixel HD",
    prefix: "hf-",
    summary: "Regular controls on a high-fidelity dot field with bloom and ordered dither.",
    description:
      "A fine dot grid with bloom and ordered dither behind regular controls. Numerals and labels are real text; the field reacts around them.",
  },
  {
    slug: "network",
    title: "Network",
    prefix: "ln-",
    hidden: true,
    summary: "Topology, devices, traffic and security, with the traffic as the only pixels.",
    description:
      "Thirty components for running a site network. Devices, links and labels are regular interface. The pixels are traffic, and their density follows the measured rate.",
  },
  {
    slug: "service-map",
    title: "Service Map",
    prefix: "sv-",
    hidden: true,
    summary: "Hosts, ports, services and routes on one map, with requests as pixels.",
    description:
      "An application layout and thirty components for servers: hosts, virtual machines, containers, ports, dependencies and reverse-proxy routes.",
  },
];

/**
 * Collections only a signed-in admin sees. Everywhere public they do not exist: no pages, lists, search,
 * registry items, CDN modules, sitemap, llms.txt or counts. Their pages are served at the same URLs through
 * the admin-only `/staff` routes (see the rewrites in next.config.ts).
 */
export const HIDDEN_COLLECTIONS = COLLECTIONS.filter((c) => c.hidden);
/** Tag prefixes of the hidden collections, for example `ln-`. */
export const HIDDEN_PREFIXES = HIDDEN_COLLECTIONS.map((c) => c.prefix);
/** Engines (registry/lib/lumesec/{name}.ts) used only by hidden collections. */
export const HIDDEN_ENGINES = ["network", "service"];

/** Source kits in catalog order. `added` dates order the "newest" sort. */
export const KITS = [
  { id: "effort-slider", html: "Ultracode Effort Slider.html", inline: true, family: null, collection: "interaction", added: "2026-09-24" },
  { id: "interaction-kit", file: "interaction-kit.js", html: "Interaction Kit.html", family: "interaction", collection: "interaction", added: "2026-09-25" },
  { id: "pixel-lab", file: "pixel-lab.js", html: "Pixel Lab.html", family: "pixel", collection: "pixel-lab", added: "2026-09-26" },
  { id: "pixel-lab-2", file: "pixel-lab-2.js", html: "Pixel Lab 2.html", family: "pixel", collection: "pixel-lab", added: "2026-09-27" },
  { id: "pixel-ui", file: "pixel-ui.js", html: "Pixel UI Kit.html", family: "pixel", collection: "pixel-ui", added: "2026-09-28" },
  { id: "pixel-hd", file: "pixel-hd.js", html: "Pixel HD.html", family: "pixel", collection: "pixel-hd", added: "2026-09-29" },
  { id: "pixel-hd-2", file: "pixel-hd-2.js", html: "Pixel HD 2.html", family: "pixel", collection: "pixel-hd", added: "2026-09-30" },
  { id: "network", file: "lumesec-network-kit.js", html: "LumeSec Network Kit.html", family: "network", collection: "network", added: "2026-10-01" },
  { id: "service-map", file: "lumesec-service-map-kit.js", html: "LumeSec Service Map.html", family: "service", collection: "service-map", added: "2026-10-01" },
];

/** Screen Line fallbacks for the public `--ui-*` theming contract. */
export const UI_TOKENS = {
  light: {
    page: "#fafafa", surface: "#ffffff", raised: "#f4f4f5", border: "#e4e4e7", "border-strong": "#d4d4d8",
    fg: "#09090b", fg2: "#52525c", muted: "#71717b", faint: "#9f9fa9", track: "#f4f4f5",
    accent: "#6219f3", "accent-soft": "#a685ff", "on-accent": "#fafafa", shine: "#3f12b0",
    ok: "#00a14b", danger: "#e5484d", warn: "#d97706", info: "#1e40af",
  },
  dark: {
    page: "#09090b", surface: "#18181b", raised: "#27272a", border: "#27272a", "border-strong": "#3f3f46",
    fg: "#fafafa", fg2: "#d4d4d8", muted: "#9f9fa9", faint: "#71717b", track: "#09090b",
    accent: "#8654fb", "accent-soft": "#a685ff", "on-accent": "#fafafa", shine: "#ffffff",
    ok: "#00c758", danger: "#ff6568", warn: "#eeb154", info: "#4ab8e8",
  },
};

/** Groups for kits whose gallery pages have no sections. */
export const GROUP_OVERRIDES = {
  "effort-slider": "Controls",
  "ui-thinking": "Feedback",
  "ui-send-button": "Controls",
  "ui-toggle": "Controls",
  "ui-segmented": "Controls",
  "ui-copy-button": "Controls",
  "ui-hold-button": "Controls",
  "ui-odometer": "Data",
  "ui-toast-stack": "Feedback",
  "ui-dial": "Controls",
  "ui-context-meter": "Data",
  "px-agents": "Model & agent",
  "px-gauge": "Data, in pixels",
  "px-hourglass": "Moments",
  "px-splitflap": "Data, in pixels",
  "px-xypad": "Controls you can feel",
  "px-voice": "Model & agent",
  "px-materialize": "Moments",
  "px-model": "Model & agent",
  "px-secret": "Moments",
  "px-orb": "Model & agent",
  "px-fader": "Controls you can feel",
  "px-range": "Controls you can feel",
  "px-focus": "Moments",
  "px-deploy": "Moments",
  "px-activity": "Data, in pixels",
  "px-storage": "Data, in pixels",
  "px-identicon": "Data, in pixels",
  "px-signal": "Data, in pixels",
  "px-react": "Moments",
  "px-upload": "Moments",
};

/** Demo markup that needs to read differently on the public site. */
export const STAGE_OVERRIDES = {
  "ui-copy-button": `<div class="snippet"><code>npx shadcn@latest add @lumesec/ui-copy-button</code><ui-copy-button text="npx shadcn@latest add @lumesec/ui-copy-button"></ui-copy-button></div>`,
};

/** Shared modules in registry/lib/lumesec: [title, description]. Engines back the custom elements. */
export const LIB_MODULES = {
  math: ["Math helpers", "Clamp, lerp, easing, hashing and RGB colour helpers."],
  color: ["Theme colours", "Resolves theme CSS variables (any colour format) to RGB for canvas drawing and repaints on theme changes."],
  motion: ["Motion hooks", "Reduced motion, in-view detection, an off-screen-aware animation loop, springs and shake."],
  canvas: ["Canvas sizing", "Device-pixel-ratio aware canvas sizing."],
  "pixel-canvas": ["Pixel canvas", "The canvas loop behind the Pixel UI components."],
  "pixel-font": ["Pixel font", "The 5x7 pixel font and bitmap helpers."],
  sparks: ["Sparks", "Square pixel sparks, in a canvas or as a one-off burst over a component."],
  "roll-text": ["Rolling text", "Text that rolls over a horizontal axis when it changes."],
  "use-controllable-state": ["Controllable state", "State that can be controlled or uncontrolled, like a native input."],
  data: ["Data inputs", "Reads and validates the JSON `data` attribute and property that custom elements take for your records."],
  fuzzy: ["Fuzzy match", "Fuzzy matching and match highlighting for search and command lists."],
  react: ["React bindings", "Renders LumeSec custom elements from React 19 and wires their custom events."],
  pixel: ["Pixel engine", "Runtime for the Pixel Lab and Pixel HD custom elements: theme tokens, base element, animation loop, drawing helpers."],
  network: ["Network engine", "Runtime for the Network custom elements: theme tokens, base element, animation loop, drawing helpers."],
  service: ["Service Map engine", "Runtime for the Service Map custom elements: theme tokens, base element, animation loop, drawing helpers."],
  interaction: ["Interaction engine", "Runtime for the Interaction custom elements."],
};

/** Engines are registry items named lumesec-engine-*; other modules lumesec-*. */
export const ENGINES = new Set(["pixel", "network", "service", "interaction"]);
export const libItemName = (name) => (ENGINES.has(name) ? `lumesec-engine-${name}` : `lumesec-${name}`);
