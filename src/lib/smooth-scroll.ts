// Lenis smooth scrolling, on its own animation frame (no GSAP). motion.ts imports this file late and only
// for a fine pointer without reduced motion, so the library never reaches anyone else.
import Lenis from "lenis";

/** Regions that can scroll on their own: when they overflow, wheel events there must reach the element. */
const OWN_SCROLL = ".table-wrap, .eq-body, [data-lenis-prevent]";

/** Starts smooth scrolling and returns the function that stops it. */
export function startSmoothScroll(): () => void {
  const lenis = new Lenis({
    autoRaf: true,
    // Anchors honour scroll-padding-top, so links land below the sticky header.
    anchors: true,
    stopInertiaOnNavigate: true,
    // Only a region that really overflows keeps its wheel. A table that fits is not a scroller, and
    // handing it the wheel made the page jump there instead of gliding.
    prevent: (node) => {
      const region = node.closest(OWN_SCROLL);
      return region !== null && region.scrollWidth > region.clientWidth;
    },
  });
  return () => lenis.destroy();
}
