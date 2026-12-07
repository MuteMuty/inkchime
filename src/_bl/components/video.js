// bl-video: a play/pause control for the looping clip, and no autoplay under
// prefers-reduced-motion (the CSS shows the poster until someone presses play).
// Works the same inside a .bl-mac__screen, a .bl-phone__screen or on its own.
// Load with <script type="module" src="/_bl/components/video.js"></script>.

const reduce = matchMedia('(prefers-reduced-motion: reduce)');

for (const box of document.querySelectorAll('.bl-video')) {
  const clip = box.querySelector('video');
  const button = box.querySelector('.bl-video__play');
  if (!clip || !button) continue;

  const show = () => {
    const playing = !clip.paused;
    box.dataset.state = playing ? 'playing' : 'paused';
    button.setAttribute('aria-label', playing ? button.dataset.pause || 'Pause the clip' : button.dataset.play || 'Play the clip');
  };
  const hold = () => {
    clip.removeAttribute('autoplay');
    clip.pause();
  };

  if (reduce.matches) hold();
  reduce.addEventListener('change', () => reduce.matches && hold());
  button.addEventListener('click', () => {
    box.dataset.started = '';
    if (clip.paused) clip.play().catch(() => {});
    else clip.pause();
  });
  clip.addEventListener('play', show);
  clip.addEventListener('pause', show);
  show();
}
