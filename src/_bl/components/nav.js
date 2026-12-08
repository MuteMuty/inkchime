// nav.js: folds <header class="bl-nav bl-nav--pill"> into a compact floating pill on scroll.
// Load once per page: <script type="module" src="/_bl/components/nav.js"></script>
// Degrades to plain .bl-nav with JS off; measures width via an inert .bl-nav__ghost clone.
const nav = document.querySelector('header.bl-nav--pill');
if (nav) {
  let bar = nav.querySelector(':scope > .bl-nav__bar');
  if (!bar) {
    bar = document.createElement('div');
    bar.className = 'bl-nav__bar';
    bar.append(...nav.childNodes);
    nav.append(bar);
  }
  const mark = bar.querySelector('.bl-nav__mark');
  if (mark && !mark.querySelector('.bl-nav__name')) {
    for (const node of [...mark.childNodes]) {
      if (node.nodeType === 3 && node.textContent.trim()) {
        const span = document.createElement('span');
        span.className = 'bl-nav__name';
        span.textContent = node.textContent.trim();
        node.replaceWith(span);
        break;
      }
    }
  }
  const linkRow = bar.querySelector('.bl-nav__links');
  let glow = linkRow?.querySelector('.bl-nav__glow') ?? null;
  if (linkRow && !glow) {
    glow = document.createElement('span');
    glow.className = 'bl-nav__glow';
    glow.setAttribute('aria-hidden', 'true');
    linkRow.prepend(glow);
  }
  const links = linkRow ? [...linkRow.querySelectorAll('li:not(.bl-nav__cta) a')] : [];
  const cta = linkRow?.querySelector('li.bl-nav__cta a') ?? null;
  const samePage = (a) => a && a.hash && a.pathname.replace(/\/$/, '') === location.pathname.replace(/\/$/, '');
  const marks = [
    ...links.map((a) => ({ section: samePage(a) ? document.querySelector(a.hash) : null, link: a })),
    ...(samePage(cta) ? [{ section: document.querySelector(cta.hash), link: null }] : []),
  ].filter((m) => m.section);

  const track = bar.querySelector('.bl-nav__loop, .bl-nav__ring');
  const star = bar.querySelector('.bl-nav__star');
  const trackLen = track?.getTotalLength?.() ?? 0;
  const isRing = Boolean(track?.classList.contains('bl-nav__ring'));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const ghost = document.createElement('div');
  ghost.className = 'bl-nav__ghost';
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  const clone = bar.cloneNode(true);
  clone.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
  ghost.append(clone);
  nav.append(ghost);
  const ghostBar = ghost.firstElementChild;

  let active = null;
  const placeGlow = () => {
    if (!active || !glow) return;
    glow.style.setProperty('--glow-x', `${active.offsetLeft}px`);
    glow.style.setProperty('--glow-w', `${active.offsetWidth}px`);
  };
  const measure = () => {
    const room = nav.clientWidth - ghost.getBoundingClientRect().width; // the ghost is --pill-room wide, in px
    nav.classList.remove('is-tight');
    if (ghostBar.getBoundingClientRect().width > room) nav.classList.add('is-tight');
    nav.style.setProperty('--pill-w', `${Math.min(room, Math.ceil(ghostBar.getBoundingClientRect().width))}px`);
    placeGlow();
  };
  const update = () => {
    const compact = scrollY > 24;
    if (compact !== nav.classList.contains('is-compact')) {
      nav.classList.toggle('is-compact', compact);
      measure();
    }
    const max = document.documentElement.scrollHeight - innerHeight;
    const progress = max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0;
    if (!reduced && track && trackLen && star) {
      const dist = isRing ? ((0.875 + progress) % 1) * trackLen : progress * trackLen;
      const p = track.getPointAtLength(dist);
      star.setAttribute('cx', p.x.toFixed(2));
      star.setAttribute('cy', p.y.toFixed(2));
    }
    if (!marks.length || !linkRow) return;
    const line = innerHeight * 0.4;
    let next = null;
    for (const m of marks) if (m.section.getBoundingClientRect().top <= line) next = m.link;
    if (max > 0 && scrollY >= max - 2) next = marks.at(-1).link;
    if (next === active) return;
    active = next;
    for (const a of links) a === active ? a.setAttribute('aria-current', 'location') : a.removeAttribute('aria-current');
    linkRow.classList.toggle('has-active', Boolean(active));
    placeGlow();
  };

  nav.classList.add('is-live');
  let queued = false;
  addEventListener('scroll', () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; update(); });
  }, { passive: true });
  addEventListener('resize', () => { measure(); update(); });
  document.fonts?.ready.then(measure);
  new ResizeObserver(() => update()).observe(document.body);
  measure();
  update();
  requestAnimationFrame(() => requestAnimationFrame(() => nav.classList.add('is-ready')));
}
