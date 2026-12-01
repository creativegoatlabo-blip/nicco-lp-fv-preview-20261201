(() => {
  'use strict';

  const hero = document.querySelector('.hc_fv[data-scene]');
  if (!hero) return;

  const key = hero.dataset.scene;
  const directory = new URL('../assets/fv/' + key + '/', document.baseURI);
  const source = hero.querySelector('.fv-still source');
  const base = hero.querySelector('.fv-base');
  const video = hero.querySelector('video');
  const canvas = hero.querySelector('canvas');
  const pause = hero.querySelector('button');
  const context = canvas.getContext('2d');
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const layout = JSON.parse(document.querySelector('#fv-layers').textContent);
  const poses = {
    a: {cx: 381, cy: 702, dx: -2, dy: -21, angle: .019, speed: 3.65},
    b: {cx: 393, cy: 760, dx: 6, dy: -15, angle: -.031, speed: 4.55},
    c: {cx: 330, cy: 758, dx: -20, dy: 22, angle: .036, speed: 3.0}
  };
  const pose = poses[key];
  const layers = {};
  const masks = new WeakMap();
  let ready = false;
  let loading;
  let userPaused = false;
  let blocked = false;
  let finished = false;
  let raf = 0;
  let inView = hero.getBoundingClientRect().bottom > 0 && hero.getBoundingClientRect().top < innerHeight;

  const clamp = n => Math.min(1, Math.max(0, n));
  function smooth(n) {
    const t = clamp(n);
    return t * t * (3 - 2 * t);
  }
  function ease(time, start, end) {
    return 1 - (1 - clamp((time - start) / (end - start))) ** 3;
  }
  function preloadImage(url) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = url;
    });
  }
  function draw(layer, dx = 0, dy = 0) {
    if (layer) context.drawImage(layer.image, layer.box[0] + dx, layer.box[1] + dy);
  }
  function softReveal(layer, progress, centered) {
    const [x, y, width, height] = layer.box;
    if (!masks.has(layer)) {
      const surface = document.createElement('canvas');
      surface.width = width;
      surface.height = height;
      masks.set(layer, surface.getContext('2d'));
    }
    const mask = masks.get(layer);
    mask.clearRect(0, 0, width, height);
    mask.drawImage(layer.image, 0, 0);
    mask.globalCompositeOperation = 'destination-in';
    let gradient;
    if (centered) {
      const reach = progress * (width / 2 + 56);
      const feather = Math.min(.493, 50 / Math.max(2 * reach, .01));
      gradient = mask.createLinearGradient(width / 2 - reach, 0, width / 2 + reach, 0);
      gradient.addColorStop(0, 'transparent');
      gradient.addColorStop(feather, '#fff');
      gradient.addColorStop(1 - feather, '#fff');
      gradient.addColorStop(1, 'transparent');
    } else {
      const edge = -8 + (width + 90) * progress;
      gradient = mask.createLinearGradient(edge - 61, -8, edge, 6);
      gradient.addColorStop(0, '#fff');
      gradient.addColorStop(1, 'transparent');
    }
    mask.fillStyle = gradient;
    mask.fillRect(0, 0, width, height);
    mask.globalCompositeOperation = 'source-over';
    const drift = (1 - progress) * 9;
    context.drawImage(mask.canvas, x - (centered ? 0 : drift / 2), y + drift * (centered ? 1 : .36));
  }
  function reveal(layer, progress) {
    if (!layer || progress <= 0) return;
    if (progress >= .9999) {
      draw(layer);
      return;
    }
    context.save();
    context.globalAlpha = Math.min(1, progress * 2.3);
    if (key === 'a') {
      const [x, y, width, height] = layer.box;
      context.beginPath();
      context.rect(x - 1, y - 1, width + 2, height + 1);
      context.clip();
      draw(layer, 0, (1 - progress) * (height * .69 + 4.4));
    } else {
      softReveal(layer, progress, key === 'b');
    }
    context.restore();
  }
  function paintIntro(t) {
    context.clearRect(0, 0, canvas.width, canvas.height);
    const drift = Math.exp(-1.75 * t) * (1 - smooth((t - 1.55) / 1.25));
    if (layers.shade) {
      const decay = (1 - smooth(t / 2.6)) * Math.exp(-1.6 * t);
      context.save();
      context.globalAlpha = 1 - .25 * decay;
      draw(layers.shade, 0, 2 * decay);
      context.restore();
    }
    const dx = pose.dx * drift * (key === 'a' ? 1 : Math.cos(t * (key === 'b' ? 3.65 : 2.8)));
    const dy = pose.dy * drift * Math.cos(t * pose.speed + (key === 'b' ? .15 : 0));
    context.save();
    context.translate(pose.cx + dx, pose.cy + dy);
    context.rotate(pose.angle * drift * Math.cos(3.95 * t));
    context.translate(-pose.cx, -pose.cy);
    draw(layers.pack);
    context.restore();
    draw(layers.brand);
    draw(layers.eyebrow);
    reveal(layers.head1, ease(t, .055, key === 'b' ? .83 : .67));
    reveal(layers.head2, ease(t, .20, .91));
    context.save();
    context.globalAlpha = smooth((t - .30) / .77);
    draw(layers.sub, 0, (1 - ease(t, .30, 1.07)) * 9);
    context.restore();
  }
  function showCompleteCopy() {
    cancelAnimationFrame(raf);
    raf = 0;
    finished = true;
    if (ready) paintIntro(3);
  }
  function showPoster() {
    source.media = 'not all';
    hero.dataset.view = 'still';
  }
  function updateButton() {
    pause.hidden = !ready || preference.matches || Boolean(video.error);
    const resume = userPaused || blocked;
    const label = resume ? '水の動きを再生' : '水の動きを止める';
    pause.dataset.action = resume ? 'play' : 'pause';
    pause.setAttribute('aria-label', label);
    pause.title = label;
  }
  function syncPlayback() {
    if (!ready || preference.matches || !inView || document.hidden || userPaused || video.error) {
      video.pause();
      updateButton();
      return;
    }
    if (!video.hasAttribute('src')) video.src = new URL('water.mp4', directory).href;
    video.muted = true;
    if (video.paused) {
      const attempt = video.play();
      if (attempt) attempt.catch(error => {
        if (error.name !== 'AbortError') blocked = true;
        updateButton();
      });
    }
    updateButton();
  }
  function enableMotion() {
    if (preference.matches || !context) {
      showCompleteCopy();
      showPoster();
      syncPlayback();
      return;
    }
    if (loading) {
      if (ready) {
        hero.dataset.view = 'moving';
        syncPlayback();
      }
      return;
    }
    base.src = new URL('background.webp', directory).href;
    const assets = Object.entries(layout).map(async ([name, box]) => {
      const image = await preloadImage(new URL(name + '.webp', directory).href);
      layers[name] = {image, box};
    });
    // In a slow connection the reader still gets the full headline.
    const timer = setTimeout(() => {
      if (!ready) {
        showCompleteCopy();
        showPoster();
      }
    }, 1500);
    loading = Promise.all([...assets, base.decode()]).then(() => {
      ready = true;
      if (preference.matches) {
        showPoster();
        return;
      }
      if (finished || hero.dataset.view === 'still' || !inView || document.hidden) {
        showCompleteCopy();
      } else {
        const start = performance.now();
        paintIntro(0);
        const tick = now => {
          const t = (now - start) / 1000;
          if (t >= 2.82) return showCompleteCopy();
          paintIntro(t);
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      }
      hero.dataset.view = 'moving';
      syncPlayback();
    }).catch(() => {
      showPoster();
      video.pause();
      pause.hidden = true;
    }).finally(() => clearTimeout(timer));
  }
  pause.addEventListener('click', () => {
    userPaused = !(userPaused || blocked);
    blocked = false;
    showCompleteCopy();
    syncPlayback();
  });
  video.addEventListener('playing', () => {
    blocked = false;
    video.classList.add('has-frame');
    updateButton();
  });
  video.addEventListener('error', () => {
    video.classList.remove('has-frame');
    updateButton();
  });
  function updateVisibility(visible) {
    inView = visible;
    if ((!inView || document.hidden) && ready && !finished) showCompleteCopy();
    syncPlayback();
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(entries => updateVisibility(entries[0].isIntersecting), {threshold: 0}).observe(hero);
  }
  document.addEventListener('visibilitychange', () => updateVisibility(inView));
  if (preference.addEventListener) preference.addEventListener('change', enableMotion);
  else preference.addListener(enableMotion);
  enableMotion();
})();
