// One observer for the whole page. It writes an attribute that motion.css reads,
// so nothing here runs per frame and React never re-renders.
const onScreen = new WeakMap<Element, boolean>();
const watched = new Set<Element>();
let observer: IntersectionObserver | undefined;

// Not toggleAttribute: browsers that have the observer may lack it.
const apply = (el: Element) => (document.hidden || onScreen.get(el) === false ? el.setAttribute("data-paused", "") : el.removeAttribute("data-paused"));
const applyAll = () => watched.forEach(apply);

/** Pause this glyph while it is off screen or the tab is hidden. Returns a function that stops watching. */
export function pauseWhenHidden(el: Element): () => void {
  if (typeof IntersectionObserver === "undefined") return () => {};
  if (!observer) {
    observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        onScreen.set(entry.target, entry.isIntersecting);
        apply(entry.target);
      }
    });
  }
  if (!watched.size) document.addEventListener("visibilitychange", applyAll);
  watched.add(el);
  observer.observe(el);
  apply(el);
  return () => {
    observer?.unobserve(el);
    watched.delete(el);
    el.removeAttribute("data-paused");
    if (!watched.size) document.removeEventListener("visibilitychange", applyAll);
  };
}

/** For plain pages: watch every glyph under a root. */
export function pauseAllWhenHidden(root: ParentNode = document): () => void {
  const stops = [...root.querySelectorAll("svg.scg")].map(pauseWhenHidden);
  return () => stops.forEach((stop) => stop());
}
