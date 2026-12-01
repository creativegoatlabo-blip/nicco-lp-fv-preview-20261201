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
  const context = canvas.getContext('2d');
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const layout = JSON.parse(document.querySelector('#fv-layers').textContent);
  const impact = hero.querySelector('.fv-impact');
  const distantDrops = Array.from(hero.querySelectorAll('[data-speed]'));
  const assetURL = name => new URL(name + '?v=6', directory).href;
  const introDuration = {a: 2.82, b: 3.80, c: 4.60}[key];
  const layers = {};
  const masks = new WeakMap();
  let ready = false;
  let loading;
  let finished = false;
  let copyIsVisible = false;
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
  function drawProduct(x, y, offsetX, offsetY, angle, opacity = 1) {
    context.save();
    context.globalAlpha = opacity;
    context.translate(x + offsetX, y + offsetY);
    context.rotate(angle);
    context.translate(-x, -y);
    draw(layers.pack);
    context.restore();
  }

  function paintProduct(t) {
    if (key === 'a') {
      const drift = Math.exp(-1.75 * t) * (1 - smooth((t - 1.55) / 1.25));
      const shade = (1 - smooth(t / 2.6)) * Math.exp(-1.6 * t);
      context.save();
      context.globalAlpha = 1 - .25 * shade;
      draw(layers.shade, 0, 2 * shade);
      context.restore();
      drawProduct(381, 731, -2 * drift, -21 * drift * Math.cos(3.65 * t),
        .019 * drift * Math.cos(3.95 * t));
    } else if (key === 'b') {
      // The box arrives from above. The water responds only once it has landed.
      const descent = smooth((t - .12) / .84);
      drawProduct(393, 760, 0, -190 * (1 - descent), -.052 * (1 - descent),
        smooth((t - .12) / .56));
      const afterLanding = Math.max(0, t - .96);
      const wave = Math.sin(8.5 * afterLanding) * Math.exp(-1.67 * afterLanding)
        * (1 - smooth((afterLanding - 1.9) / .84));
      impact.style.transform = wave === 0 ? 'none'
        : 'translateY(' + (1.9 * wave) + '%) scale(' + (1 + .084 * wave) + ',' + (1 - .105 * wave) + ')';
    } else {
      // Buoyancy fades over the opening seconds; the bubbles carry on rising.
      const amplitude = 1 - smooth((t - 1.8) / 2.8);
      const dx = 18 * Math.sin(t * 1.90 - .73) * amplitude;
      const dy = 19 * Math.sin(t * 2.48 + .62) * amplitude;
      const turn = .057 * Math.sin(t * 2.0 - .66) * amplitude;
      drawProduct(349, 741, dx, dy, turn);
    }
  }
  function paintIntro(t) {
    context.clearRect(0, 0, canvas.width, canvas.height);
    paintProduct(t);
    reveal(layers.head1, copyIsVisible ? 1 : ease(t, .025, key === 'b' ? .66 : .67));
    reveal(layers.head2, copyIsVisible ? 1 : ease(t, .17, .89));
    context.save();
    context.globalAlpha = copyIsVisible ? 1 : smooth((t - .23) / .74);
    draw(layers.sub, 0, copyIsVisible ? 0 : (1 - ease(t, .23, .97)) * 9);
    context.restore();
    context.save();
    context.globalAlpha = smooth((t - .60) / .63);
    draw(layers.brand);
    context.globalAlpha = smooth((t - .76) / .66);
    draw(layers.badge);
    context.restore();
  }
  function showCompleteCopy() {
    cancelAnimationFrame(raf);
    raf = 0;
    finished = true;
    if (ready) paintIntro(introDuration);
  }
  function showPoster() {
    source.media = 'not all';
    hero.dataset.view = 'still';
  }

  // A scroll of S moves a droplet up by speed * S in the viewport.
  // The largest drop is fixed to the page; the three smaller ones lag behind.
  let scrollFrame = 0;
  function placeDistantDrops() {
    scrollFrame = 0;
    if (!distantDrops.length || !inView || preference.matches || document.hidden) return;
    const offset = Math.max(0, -hero.getBoundingClientRect().top);
    for (const drop of distantDrops) {
      const lag = offset * (1 - Number(drop.dataset.speed));
      drop.style.transform = 'translate3d(0,' + lag.toFixed(2) + 'px,0)';
    }
  }
  function requestPlacement() {
    if (inView && !scrollFrame) scrollFrame = requestAnimationFrame(placeDistantDrops);
  }
  if (distantDrops.length) {
    window.addEventListener('scroll', requestPlacement, {passive: true});
    window.addEventListener('resize', requestPlacement);
  }
  function syncPlayback() {
    if (!video) return;
    if (!ready || preference.matches || !inView || document.hidden || video.error) {
      video.pause();
      return;
    }
    if (!video.hasAttribute('src')) video.src = assetURL(video.dataset.file);
    video.muted = true;
    if (video.paused) {
      const attempt = video.play();
      if (attempt) attempt.catch(() => video.classList.remove('has-frame'));
    }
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
        placeDistantDrops();
        syncPlayback();
      }
      return;
    }
    if (!hero.dataset.view) hero.dataset.view = 'loading';
    base.src = assetURL('background.webp');
    const assets = Object.entries(layout).map(async ([name, box]) => {
      const image = await preloadImage(assetURL(name + '.webp'));
      layers[name] = {image, box};
    });
    const droplets = Array.from(hero.querySelectorAll('.fv-drop img'), image => {
      image.src = assetURL(image.dataset.file);
      return image.decode();
    });
    const timer = setTimeout(() => {
      if (!ready && !preference.matches && hero.dataset.view === 'loading') {
        // Keep the headline readable while its layers load. The drop still plays once.
        copyIsVisible = true;
        source.srcset = assetURL('waiting.webp');
      }
    }, 1500);
    loading = Promise.all([...assets, ...droplets, base.decode()]).then(() => {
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
          if (t >= introDuration) return showCompleteCopy();
          paintIntro(t);
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      }
      placeDistantDrops();
      hero.dataset.view = 'moving';
      syncPlayback();
    }).catch(() => {
      showPoster();
      if (video) video.pause();
    }).finally(() => clearTimeout(timer));
  }

  if (video) {
    video.addEventListener('playing', () => video.classList.add('has-frame'));
    video.addEventListener('error', () => video.classList.remove('has-frame'));
  }
  function updateVisibility(visible) {
    inView = visible;
    if ((!inView || document.hidden) && ready && !finished) showCompleteCopy();
    if (inView && !document.hidden) placeDistantDrops();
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
