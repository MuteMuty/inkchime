// motion.js: screens switch on as they scroll into view (spec §6 "Motion").
// Load once per page: <script type="module" src="/_bl/components/motion.js"></script>
//
// It marks each [data-light] element on the page with .bl-watch and adds .bl-lit
// as it arrives, and adds .bl-js to <html>, which turns on the dim "not yet lit"
// state in motion.css for watched elements only: one added later (a client-rendered
// page) is never watched, so it stays bright. With reduced motion,
// or without IntersectionObserver, it does nothing, so every screen stays fully
// bright; the same holds when JavaScript is off.
// The star's orbit (hero.css) and the pixel band's pan (pixels.css) are CSS only.

const still = matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window);

if (!still) {
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('bl-lit');
        io.unobserve(entry.target);
      }
    },
    { rootMargin: '0px 0px -22% 0px', threshold: 0.15 },
  );
  document.documentElement.classList.add('bl-js');
  for (const el of document.querySelectorAll('[data-light]')) {
    el.classList.add('bl-watch');
    io.observe(el);
  }
}
