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
    slug: "location",
    title: "Location",
    prefix: "geo-",
    summary: "Globes, maps and connection lines for locations, visitors, sign-ins, latency and traffic between regions.",
    description:
      "Where things happen and how they connect: dot globes, partial globes and flat maps drawn from an embedded world dataset, with no map tiles. The dots carry the motion; every label and number stays real text.",
  },
  {
    slug: "image-generation",
    title: "Image Generation",
    prefix: "img-",
    // in progress: shown to admins only until every component is built
    hidden: true,
    summary: "Image reveals and generation tools: mosaics, dither, halftone, particles, prompt cards, variations, inpainting.",
    description:
      "Each component shows one real way an image can arrive or be made: exact area averages, actual dither and DCT passes, true seam carving, an honest denoise preview. Images keep their own colours; masks, fronts, ants and dot lattices come from your theme.",
  },
  {
    slug: "tasks-notes",
    title: "Tasks & Notes",
    prefix: "tn-",
    // in progress: shown to admins only until every component is built
    hidden: true,
    summary: "Task rows, capture, scheduling, habits and note editing, with the effect saved for the moment that matters.",
    description:
      "Thirty native React components for to-do and note-taking apps: task rows that complete with a travelling strike, natural-language capture, scheduling and planning controls, habit and focus tools, and a block editor with its companions. Text stays real DOM text; dot lattices, sparks and ink are the effect layer.",
  },
  {
    slug: "smart-home",
    title: "Smart Home",
    prefix: "home-",
    // in progress: shown to admins only until every component is built
    hidden: true,
    summary: "Lights, climate, covers, energy, water and alarms for a home, with light, heat and current drawn as dots.",
    description:
      "Thirty-two components for the devices in a home: lights, heating and air, covers, energy and water, locks and sensors, rooms and automations. Readings and controls are regular interface; light, heat, air, water and current are the dots, and they move when the device does.",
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
export const HIDDEN_ENGINES = ["network", "service", "image", "image-scenes", "tasks", "home"];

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
  { id: "location", inline: true, family: null, collection: "location", added: "2026-10-03" },
  { id: "image-generation", inline: true, family: null, collection: "image-generation", added: "2026-10-03" },
  { id: "tasks-notes", inline: true, family: null, collection: "tasks-notes", added: "2026-10-03" },
  { id: "smart-home", inline: true, family: null, collection: "smart-home", added: "2026-10-03" },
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
  geo: ["Geo helpers", "Map and globe projections, great-circle lines, rotation and dot lattices for the Location components."],
  "geo-data": ["Geo data and text", "Time zones, coordinate, distance and IP parsing and formatting, demo cities and regions, and seeded randomness for the Location components."],
  "geo-world": ["World data", "An embedded land mask at 0.5° and simplified coastlines (Natural Earth, public domain)."],
  "geo-countries": ["Country data", "ISO codes, names, regions, label points and simplified outlines of 175 countries (Natural Earth)."],
  image: ["Image helpers", "Image loading, pixel operations, dither, reveal fronts and denoise previews for the Image Generation components."],
  "image-scenes": ["Procedural scenes", "Eight procedural scenes painted at any size, with depth, subject and region maps, used when no image is passed."],
  tasks: ["Task helpers", "Shared task types, date parsing and relative date formatting for the Tasks & Notes components."],
  home: ["Home helpers", "Colour temperature, colour conversions and power formatting for the Smart Home components."],
  react: ["React bindings", "Renders LumeSec custom elements from React 19 and wires their custom events."],
  pixel: ["Pixel engine", "Runtime for the Pixel Lab and Pixel HD custom elements: theme tokens, base element, animation loop, drawing helpers."],
  network: ["Network engine", "Runtime for the Network custom elements: theme tokens, base element, animation loop, drawing helpers."],
  service: ["Service Map engine", "Runtime for the Service Map custom elements: theme tokens, base element, animation loop, drawing helpers."],
  interaction: ["Interaction engine", "Runtime for the Interaction custom elements."],
};

/** Engines are registry items named lumesec-engine-*; other modules lumesec-*. */
export const ENGINES = new Set(["pixel", "network", "service", "interaction"]);
export const libItemName = (name) => (ENGINES.has(name) ? `lumesec-engine-${name}` : `lumesec-${name}`);
