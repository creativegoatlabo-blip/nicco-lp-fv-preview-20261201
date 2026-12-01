(() => {
  const motion = window.matchMedia("(prefers-reduced-motion: no-preference)");
  if (!motion.matches || !("decode" in HTMLImageElement.prototype)) return;

  const root = document.documentElement;
  root.classList.add("pres-entering");

  document.addEventListener("DOMContentLoaded", () => {
    for (const pack of document.querySelectorAll(".pres-pack")) {
      const reveal = () => pack.classList.add("is-ready");
      pack.querySelector("img").decode().then(reveal, reveal);
    }
  }, { once: true });

  // A restored page should show the finished composition immediately.
  window.addEventListener("pageshow", event => {
    if (event.persisted) root.classList.remove("pres-entering");
  });
  motion.addEventListener("change", () => root.classList.remove("pres-entering"), { once: true });
})();
