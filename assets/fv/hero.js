(() => {
  'use strict';

  const hero = document.querySelector('.hc_fv[data-scene]');
  if (!hero) return;

  const key = hero.dataset.scene;
  const directory = new URL('../assets/fv/' + key + '/', document.baseURI);
  const source = hero.querySelector('.fv-still source');
  const base = hero.querySelector('.fv-base');
  const video = hero.querySelector('video');
  const canvas = hero.querySelector('.fv-stage > canvas');
  const context = canvas.getContext('2d');
  const secondLine = hero.querySelector('.fv-headline-continuation canvas');
  const secondContext = secondLine.getContext('2d');
  const signature = hero.querySelector('.fv-product-signature');
  const supportingPacks = hero.querySelector('.fv-supporting-packs');
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const layout = JSON.parse(document.querySelector('#fv-layers').textContent);
  layout.head2 = [0, 0, secondLine.width, secondLine.height];
  const impact = hero.querySelector('.fv-impact');
  const distantDrops = Array.from(hero.querySelectorAll('[data-speed]'));
  const assetURL = name => new URL(name + '?v=8', directory).href;
  const introDuration = key === 'b' ? 3.30 : 2.82;
  const productCenter = [canvas.width / 2, canvas.height / 2];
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
  // Grade only the front-facing product layer, protecting its lettering and printed inks.
  function lightFrontPhoto(photo) {
    const surface = document.createElement('canvas');
    surface.width = photo.naturalWidth;
    surface.height = photo.naturalHeight;
    const ctx = surface.getContext('2d', {willReadFrequently: true});
    ctx.drawImage(photo, 0, 0);
    const pixels = ctx.getImageData(0, 0, surface.width, surface.height);
    const rgba = pixels.data;
    for (let i = 0; i < rgba.length; i += 4) {
      if (!rgba[i + 3]) continue;
      const red = rgba[i] / 255, green = rgba[i + 1] / 255, blue = rgba[i + 2] / 255;
      const peak = Math.max(red, green, blue);
      if (peak < .20) continue;
      const saturation = 1 - Math.min(red, green, blue) / peak;
      const light = smooth((peak - .25) / .57);
      const neutral = 1 - smooth((saturation - .08) / .21);
      const warm = smooth((red - blue) / .30);
      // Roll highlights into white, keeping coloured petals clear of channel clipping.
      const lifted = peak + (1 - peak) * light * (.19 + .40 * warm + .43 * neutral);
      const chroma = Math.min(.984 / Math.max(saturation, .001),
        (1 + (.105 + .035 * warm) * light) * (1 - .58 * neutral * light));
      for (let j = 0; j < 3; j++) {
        rgba[i + j] = 255 * lifted * (1 - (1 - rgba[i + j] / (255 * peak)) * chroma);
      }
    }
    ctx.putImageData(pixels, 0, 0);
    return surface;
  }
  function draw(layer, dx = 0, dy = 0, target = context) {
    if (layer) {
      const [x, y, width, height] = layer.box;
      target.drawImage(layer.image, x + dx, y + dy, width, height);
    }
  }
  // Cache the cast shadow at the display size; the photograph keeps its original colour and sharpness.
  function makePackShadow(pack, color) {
    const [x, y, width, height] = pack.box;
    const padding = 48;
    const surface = document.createElement('canvas');
    surface.width = width + 2 * padding;
    surface.height = height + 2 * padding;
    // Cast into the right half of a temporary canvas to isolate even the translucent edges.
    const plate = document.createElement('canvas');
    plate.width = 2 * surface.width;
    plate.height = surface.height;
    const ctx = plate.getContext('2d');
    ctx.shadowColor = color;
    ctx.shadowBlur = 22;
    ctx.shadowOffsetX = surface.width + (key === 'b' ? 4 : -4);
    ctx.shadowOffsetY = 13;
    ctx.drawImage(pack.image, padding, padding, width, height);
    surface.getContext('2d').drawImage(plate, -surface.width, 0);
    return {image: surface, box: [x - padding, y - padding, surface.width, surface.height]};
  }
  function softReveal(layer, progress, centered, target) {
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
    target.drawImage(mask.canvas, x - (centered ? 0 : drift / 2), y + drift * (centered ? 1 : .36));
  }
  function reveal(layer, progress, target = context) {
    if (!layer || progress <= 0) return;
    if (progress >= .9999) {
      draw(layer, 0, 0, target);
      return;
    }
    target.save();
    target.globalAlpha = Math.min(1, progress * 2.3);
    if (key === 'a') {
      const [x, y, width, height] = layer.box;
      target.beginPath();
      target.rect(x - 1, y - 1, width + 2, height + 1);
      target.clip();
      draw(layer, 0, (1 - progress) * (height * .69 + 4.4), target);
    } else {
      softReveal(layer, progress, key === 'b', target);
    }
    target.restore();
  }
  function drawProduct(x, y, offsetX, offsetY, angle, opacity = 1) {
    context.save();
    context.globalAlpha = opacity;
    context.translate(x + offsetX, y + offsetY);
    context.rotate(angle);
    context.translate(-x, -y);
    draw(layers.packShadow);
    draw(layers.pack);
    context.restore();
  }

  function paintProduct(t) {
    if (supportingPacks) {
      const depth = key === 'b' ? smooth((t - .30) / .83) : ease(t, 0, 1.45);
      supportingPacks.style.setProperty('--rear-drift', 1 - depth);
      if (key === 'b') supportingPacks.style.opacity = depth;
    }
    if (key === 'b') {
      const arrival = .96;
      const descent = smooth((t - .12) / (arrival - .12));
      drawProduct(...productCenter, 0, -66 * (1 - descent), -.021 * (1 - descent),
        smooth((t - .12) / .48));
      const sinceImpact = Math.max(0, t - (arrival - .50));
      const wave = Math.sin(8.5 * sinceImpact) * Math.exp(-1.67 * sinceImpact)
        * (1 - smooth((sinceImpact - 1.9) / .84));
      impact.style.transform = wave === 0 ? 'none'
        : 'translateY(' + (1.9 * wave) + '%) scale(' + (1 + .084 * wave) + ',' + (1 - .105 * wave) + ')';
      return;
    }
    // Both water scenes use the same restrained package entrance.
    const drift = Math.exp(-1.75 * t) * (1 - smooth((t - 1.55) / 1.25));
    if (layers.shade) {
      const shade = (1 - smooth(t / 2.6)) * Math.exp(-1.6 * t);
      context.save();
      context.globalAlpha = 1 - .25 * shade;
      draw(layers.shade, 0, 2 * shade);
      context.restore();
    }
    drawProduct(...productCenter, -2 * drift, -21 * drift * Math.cos(3.65 * t),
      .019 * drift * Math.cos(3.95 * t));
  }
  function paintIntro(t) {
    context.clearRect(0, 0, canvas.width, canvas.height);
    secondContext.clearRect(0, 0, secondLine.width, secondLine.height);
    paintProduct(t);
    context.save();
    context.globalAlpha = copyIsVisible ? 1 : smooth(t / .35);
    draw(layers.english);
    context.restore();
    reveal(layers.head1, copyIsVisible ? 1 : ease(t, .075, .69));
    reveal(layers.head2, copyIsVisible ? 1 : ease(t, .18, .90), secondContext);
    context.save();
    context.globalAlpha = copyIsVisible ? 1 : smooth((t - .23) / .74);
    draw(layers.sub, 0, copyIsVisible ? 0 : (1 - ease(t, .23, .97)) * 9);
    context.restore();
    signature.style.opacity = smooth((t - .68) / .66);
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
  // All water lags behind the package. Smaller droplets travel more slowly.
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
    if (preference.matches || !context || !secondContext) {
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
    if (base) base.src = assetURL('background.webp');
    const assets = Object.entries(layout).map(async ([name, box]) => {
      const image = await preloadImage(assetURL(name + '.webp'));
      layers[name] = {image: key === 'b' && name === 'pack' ? lightFrontPhoto(image) : image, box};
      if (name === 'pack' && hero.dataset.packShadow) {
        layers.packShadow = makePackShadow(layers.pack, hero.dataset.packShadow);
      }
    });
    const stageImages = Array.from(hero.querySelectorAll('.fv-drop img, .fv-product-signature img, .fv-supporting-packs img'), image => {
      image.src = image.dataset.src || assetURL(image.dataset.file);
      return image.decode();
    });
    const timer = setTimeout(() => {
      if (!ready && !preference.matches && hero.dataset.view === 'loading') {
        // Keep the headline readable while its layers load. The drop still plays once.
        copyIsVisible = true;
        source.srcset = source.dataset.waiting || assetURL('waiting.webp');
      }
    }, 1500);
    loading = Promise.all([...assets, ...stageImages, ...(base ? [base.decode()] : [])]).then(() => {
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
