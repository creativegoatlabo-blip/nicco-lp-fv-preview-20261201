(() => {
  const motion = window.matchMedia("(prefers-reduced-motion: no-preference)");
  if (!motion.matches || !document.fonts || !("decode" in HTMLImageElement.prototype)) return;

  const root = document.documentElement;
  root.classList.add("pres-entering");

  document.addEventListener("DOMContentLoaded", () => {
    const hero = document.querySelector(".pres-fv");
    const headline = hero.querySelector(".pres-headline");
    const firstPaint = () => requestAnimationFrame(() => {
      requestAnimationFrame(() => hero.classList.add("pres-copy-ready"));
    });
    // Begin the fade with the Japanese glyphs in place, even on a repeat visit.
    const typeReady = document.fonts.load('600 1em "Noto Sans JP FV"', headline.textContent);
    const maxWait = new Promise(resolve => setTimeout(resolve, 600));
    Promise.race([typeReady, maxWait]).then(firstPaint, firstPaint);

    for (const pack of hero.querySelectorAll(".pres-pack")) {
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
