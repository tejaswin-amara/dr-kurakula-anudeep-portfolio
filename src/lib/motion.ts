// Site-wide motion, in one deferred module: the triggered reveals (inview.ts), the node flashes, the
// probe count-up, the ground and contact pings, the "at a glance" figure flow, and Lenis smooth scroll.
// There is no animation engine. Everything is CSS (global.css, diagrams-mini.css) plus the Web
// Animations API for the one sequenced flow, and Lenis (about 14 KB) is the only library, loaded late.
//
// Static first. Nothing here is needed to read a page: with no JavaScript, under reduced motion, in print
// or in an automated browser (navigator.webdriver) every element is in its finished state and
// `canMove()` is false. Hover and press feedback is plain CSS and does not come through here.
import { reveal } from "./inview";

/** True when this visitor should see motion at all. */
function canMove(): boolean {
  return (
    !navigator.webdriver &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches &&
    "IntersectionObserver" in window
  );
}

type RevealArgs = Parameters<typeof reveal>;

/** Every triggered reveal on the site. A selector that matches nothing on a page costs one query. */
const REVEALS: [RevealArgs[0], RevealArgs[1]?][] = [
  // research rows (symbol, wire, figure), trace nodes and the About timeline
  [".circuit-item", { threshold: 0.3, line: 0.85 }],
  [".node > .node-mark", { threshold: 0.5, line: 0.75 }],
  [".timeline", { threshold: 0.05, line: 0.85 }],
  [".timeline > li", { threshold: 0.5, line: 0.75 }],
  // case studies: figures, diagrams, equations, tables
  [".figure", { threshold: 0.25, line: 0.88 }],
  [".pfig", { stagger: ".nd, .arr", threshold: 0.2, line: 0.85 }],
  [".equation", { threshold: 0.6, line: 0.88 }],
  [".chapter > .table-wrap", { stagger: "tbody tr", threshold: 0.15 }],
  // teaching, about, publications
  [".node > .table-wrap", { stagger: "tbody tr", threshold: 0.15 }],
  [".recog-item", { threshold: 0.8 }],
  [".about-head .tag-list", { stagger: ".tag", threshold: 0.6 }],
  [".cert", { threshold: 0.6 }],
  [".ref-year", { threshold: 0.05 }],
];

let started = false;

/** Starts all motion. Safe to call twice: it runs once per document. */
export function initMotion(): void {
  if (started) return;
  started = true;
  initSmoothScroll();
  if (!canMove()) return;
  for (const [selector, options] of REVEALS) reveal(selector, options);
  flashNodes();
  readProbes();
  pingWhenSeen(".footer-id .symbol", 0.6);
  pingWhenSeen(".contact-band", 0.4);
  playMiniFlows();
}

// ---------------------------------------------------------------------------------------------------
// Lenis smooth scroll: a fine pointer without reduced motion only, and late. The module is requested
// after the page has loaded and the main thread is idle, or at the first wheel or key press, whichever
// comes first, so it never competes with the first paint. Touch screens keep their native inertia.
// If the preferences change afterwards, the listeners start or stop it without a reload.

function initSmoothScroll(): void {
  if (navigator.webdriver) return;
  const motion = matchMedia("(prefers-reduced-motion: no-preference)");
  const fine = matchMedia("(hover: hover) and (pointer: fine)");
  const wanted = () => motion.matches && fine.matches;
  let armed = false;
  let loading = false;
  let stop: (() => void) | undefined;

  const sync = () => {
    if (!wanted()) {
      stop?.();
      stop = undefined;
      return;
    }
    if (!armed || stop || loading) return;
    loading = true;
    void import("./smooth-scroll").then(({ startSmoothScroll }) => {
      loading = false;
      if (wanted() && !stop) stop = startSmoothScroll();
    });
  };
  const arm = () => {
    if (armed) return;
    armed = true;
    for (const type of ["wheel", "keydown", "pointerdown"] as const) removeEventListener(type, arm);
    sync();
  };

  // A preference that changes after load is a signal in itself: no need to wait for idle or input.
  const onChange = () => {
    armed = true;
    sync();
  };
  motion.addEventListener("change", onChange);
  fine.addEventListener("change", onChange);
  if (!wanted()) return;
  for (const type of ["wheel", "keydown", "pointerdown"] as const)
    addEventListener(type, arm, { passive: true, once: true });
  const whenIdle = () => {
    if ("requestIdleCallback" in window) requestIdleCallback(arm, { timeout: 2500 });
    else setTimeout(arm, 300);
  };
  if (document.readyState === "complete") whenIdle();
  else addEventListener("load", whenIdle, { once: true });
}

// ---------------------------------------------------------------------------------------------------
// Trace nodes: one flash when a mark first crosses the reading line. Marks already above it at load
// stay quiet.

function flashNodes(): void {
  const marks = document.querySelectorAll<HTMLElement>(".node > .node-mark");
  if (!marks.length) return;
  let armed = false;
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        if (armed) e.target.classList.add("is-hit");
        io.unobserve(e.target);
      }
      armed = true;
    },
    { rootMargin: "0px 0px -55% 0px" },
  );
  for (const m of marks) io.observe(m);
}

// ---------------------------------------------------------------------------------------------------
// Probe readouts: the accent bar sweeps in and the value counts up once.
//
// StatTile renders the real value (.sv-final) and an empty aria-hidden copy (.sv-live). The real value
// stays in place the whole time, so it holds the layout and screen readers always get it; while counting
// the copy is written in place and shown over it (.is-counting). No node is added, removed or replaced,
// and the box keeps the final value's width, so nothing can shift.

const NUMBER = /\d[\d,]*(?:\.\d+)?/g;

function countUp(box: HTMLElement): void {
  const finalEl = box.querySelector<HTMLElement>(".sv-final");
  const live = box.querySelector<HTMLElement>(".sv-live");
  if (!finalEl || !live) return;
  const text = (finalEl.textContent ?? "").trim();
  const nums = text.match(NUMBER) ?? [];
  if (nums.length !== 1) return;
  const raw = nums[0];
  const target = Number.parseFloat(raw.replace(/,/g, ""));
  if (!Number.isFinite(target) || target === 0) return;
  const at = text.indexOf(raw);
  const pre = text.slice(0, at);
  const post = text.slice(at + raw.length);
  const decimals = raw.includes(".") ? raw.split(".")[1].length : 0;
  const group = raw.includes(",");
  const fmt = (v: number) =>
    pre +
    v.toLocaleString("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
      useGrouping: group,
    }) +
    post;
  live.textContent = fmt(0);
  box.classList.add("is-counting");
  // 0.9 s ease-out cubic (1 - (1 - t)^3), on the frame clock
  const t0 = performance.now();
  const step = (now: number) => {
    const t = Math.min(1, Math.max(0, (now - t0) / 900));
    live.textContent = fmt(target * (1 - (1 - t) ** 3));
    if (t < 1) {
      requestAnimationFrame(step);
    } else {
      box.classList.remove("is-counting");
      live.textContent = "";
    }
  };
  requestAnimationFrame(step);
}

function readProbes(): void {
  const stats = document.querySelectorAll<HTMLElement>(".stat");
  if (!stats.length) return;
  const counts = !matchMedia("(forced-colors: active)").matches;
  for (const s of stats) s.classList.add("is-armed");
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        io.unobserve(e.target);
        e.target.classList.add("is-read");
        const v = e.target.querySelector<HTMLElement>(".stat-value");
        if (v && counts) countUp(v);
      }
    },
    { threshold: 0.6 },
  );
  for (const s of stats) io.observe(s);
}

// ---------------------------------------------------------------------------------------------------
// One-shot pings: the footer ground symbol and the contact terminal get `is-live` the first time they
// are seen, and CSS plays the animation.

function pingWhenSeen(selector: string, threshold: number): void {
  const el = document.querySelector<Element>(selector);
  if (!el) return;
  const io = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      el.classList.add("is-live");
      io.disconnect();
    },
    { threshold },
  );
  io.observe(el);
}

// ---------------------------------------------------------------------------------------------------
// The flow on the "At a glance" figures (diagrams-mini.css has the resting look). Each figure lights its
// stages in order along the pipeline, sends a signal dash down each arrow, then settles the bars,
// markers and gauge needle. It plays once, when the figure is first seen, in about 3 s (inside WCAG
// 2.2.2's 5 s). It never replays and never loops, so it needs no pause control. Built on the Web
// Animations API: no `fill` after the end, so every mark returns to its natural (finished) styles.

const STEP = 450; // ms per stage or arrow, at most
const BUDGET = 3600; // ms for the whole flow: lead-in plus flow stays under 5 s
const ENTRANCE = 1000; // ms to leave the one-shot CSS entrance alone
const EASE = "cubic-bezier(0.2, 0.7, 0.2, 1)"; // same curve as --ease-out

function flow(svg: SVGSVGElement): void {
  const seq = svg.querySelectorAll<SVGElement>(".md-block, .mini-pulse");
  const step = Math.min(STEP, Math.floor(BUDGET / (seq.length + 1)));
  seq.forEach((el, k) => {
    if (el.classList.contains("mini-pulse")) {
      el.animate(
        [
          { strokeDashoffset: 0.18, opacity: 0 },
          { opacity: 1, offset: 0.5 },
          { strokeDashoffset: -1, opacity: 0 },
        ],
        { delay: k * step, duration: step, easing: "linear", fill: "backwards" },
      );
    } else {
      // --lit is registered in diagrams-mini.css, so it interpolates; the stage rule reads it
      el.animate([{ "--lit": 0 }, { "--lit": 1 }, { "--lit": 0 }], {
        delay: k * step,
        duration: step * 2,
        easing: EASE,
      });
    }
  });
  const settle = Math.round(seq.length * step * 0.5);
  const marks = (selector: string, from: string, to: string, each: number) => {
    svg.querySelectorAll(selector).forEach((el, i) => {
      el.animate([{ transform: from }, { transform: to }], {
        delay: settle + i * each,
        duration: 900,
        easing: EASE,
        fill: "backwards",
      });
    });
  };
  marks(".mini-bar", "scaleX(0)", "scaleX(1)", 120);
  marks(".mini-dot, .mini-node", "scale(0)", "scale(1)", 60);
  marks(".md-needle", "rotate(-120deg)", "rotate(0deg)", 0);
}

function playMiniFlows(): void {
  const figures = document.querySelectorAll<HTMLElement>(".circuit-item .mini");
  if (!figures.length || typeof Element.prototype.animate !== "function") return;
  const timers = new Set<number>();
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        io.unobserve(e.target);
        const svgs = Array.from(e.target.querySelectorAll<SVGSVGElement>(".mini-svg")).filter(
          (svg) => getComputedStyle(svg).display !== "none",
        );
        const id = window.setTimeout(() => {
          timers.delete(id);
          for (const svg of svgs) flow(svg);
        }, ENTRANCE);
        timers.add(id);
      }
    },
    { rootMargin: "0px 0px -10% 0px" },
  );
  for (const fig of figures) io.observe(fig);
  // Printing, or switching to reduced motion mid-flow, shows the finished picture at once.
  const settleNow = () => {
    for (const id of timers) clearTimeout(id);
    timers.clear();
    for (const fig of figures) for (const a of fig.getAnimations({ subtree: true })) a.finish();
  };
  addEventListener("beforeprint", settleNow);
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  calm.addEventListener("change", () => {
    if (calm.matches) settleNow();
  });
}
