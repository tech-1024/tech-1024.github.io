const clamp = value => Math.min(1, Math.max(0, value));
const shadeFeather = 86;
const glide = (now, target, factor) => Math.abs(target - now) < .001 ? target : now + (target - now)*factor;

function textMask(sheets, height) {
  const bands = [];
  for (const sheet of sheets) {
    const {top, bottom} = sheet.getBoundingClientRect();
    if (bottom < -shadeFeather || top > height + shadeFeather) continue;
    const last = bands.at(-1);
    if (last && top < last.bottom + shadeFeather * 2) last.bottom = bottom;
    else bands.push({top, bottom});
  }
  if (!bands.length) return '';
  const stops = bands.flatMap(({top, bottom}) => [
    `transparent ${Math.round(top - shadeFeather)}px`,
    `#000 ${Math.round(top)}px`,
    `#000 ${Math.round(bottom)}px`,
    `transparent ${Math.round(bottom + shadeFeather)}px`,
  ]);
  return `linear-gradient(${stops.join(', ')})`;
}

export function startGallery(stage, letter) {
  const posters = [...stage.querySelectorAll('[data-poster]')];
  const moments = [...letter.querySelectorAll('[data-scene]')];
  const heading = moments[0];
  const sheets = [...letter.querySelectorAll('.letter-sheet')];
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const portrait = matchMedia('(max-aspect-ratio: 4/5)');
  const petalLayer = stage.querySelector('.gallery-foreground');
  const plants = [...stage.querySelectorAll('.garden-breeze img')];
  const petals = document.createDocumentFragment();
  for (let index = 0; index < 13; index++) {
    const petal = document.createElement('i');
    petal.style.setProperty('--petal-x',(14+(index*31.7)%93).toFixed(1)+'%');
    petal.style.setProperty('--petal-duration',(13+(index%5)*1.5)+'s');
    petal.style.setProperty('--petal-delay',(-index*2.77)+'s');
    petal.style.setProperty('--petal-size',(.27+(index%4)*.065)+'rem');
    petal.style.setProperty('--petal-drift',(-12-(index%4)*5)+'vw');
    petals.append(petal);
  }
  petalLayer.replaceChildren(petals);
  for (const plant of plants) {
    if (!plant.getAttribute('src')) plant.src = plant.dataset.src;
  }
  const available = new Set(posters.filter(image => image.complete && image.naturalWidth));
  let renderer;
  let frame = 0;
  let active = true;
  let layoutPending = true;
  let scene = 'window';
  let previous = 'window';
  let targetMix = 1;
  let mix = 1;
  let targetProgress = 0;
  let progress = 0;
  let recede = 0;
  let targetX = 0;
  let targetY = 0;
  let pointerX = 0;
  let pointerY = 0;
  let lastTick = 0;
  let lastDraw = 0;

  function updateLayout() {
    layoutPending = false;
    const height = stage.clientHeight;
    if (!height) return;
    const starts = moments.map(moment => moment.getBoundingClientRect().top);
    let current = 0;
    for (let index = 1; index < starts.length; index++) {
      if (starts[index] <= height * .92) current = index;
    }

    const key = moments[current].dataset.scene;
    const prior = moments[Math.max(0, current - 1)].dataset.scene;
    const fraction = clamp((.92 - starts[current] / height) / .72);
    targetMix = current === 0 ? 1 : fraction * fraction * (3 - 2 * fraction);
    const approach = clamp((current === 0 ? -starts[0] : height * .92 - starts[current]) / height);
    targetProgress = current === 0 ? approach : 1 - (1 - approach) * targetMix;
    recede = clamp(-starts[0] / (height * .62));
    if (key !== scene || prior !== previous) mix = targetMix;
    scene = key;
    previous = prior;
    stage.style.setProperty('--text-mask', textMask(sheets, height));
  }

  function updateLayers(layers) {
    const flowerScenes = {window: .68,forest: .42,garden: 1,ending: .32};
    const plantOpacity = layers.length === 1 ? flowerScenes[layers[0][0]] :
      flowerScenes[layers[0][0]]*(1-mix)+flowerScenes[layers[1][0]]*mix;
    stage.style.setProperty('--plants',plantOpacity.toFixed(3));
    for (const poster of posters) {
      const index = layers.findIndex(([name]) => name === poster.dataset.poster);
      poster.style.zIndex = String(index + 1);
      poster.style.opacity = String(index >= 0 && available.has(poster) ? layers[index][1] : 0);
    }
    stage.dataset.scene = mix > .5 ? scene : previous;
    stage.style.setProperty('--advance', progress.toFixed(3));
    stage.style.setProperty('--shift-x', (pointerX * 7).toFixed(2)+'px');
    stage.style.setProperty('--shift-y', (pointerY * 5).toFixed(2)+'px');
    heading.style.setProperty('--recede', recede.toFixed(3));
  }

  function update(time) {
    frame = 0;
    const changed = layoutPending;
    if (changed) updateLayout();
    const factor = reducedMotion.matches ? 1 : 1 - Math.exp(-Math.min(60, time-lastTick || 16)/69);
    lastTick = time;
    const moving = mix !== targetMix || progress !== targetProgress ||
      pointerX !== targetX || pointerY !== targetY;
    if (changed || moving) {
      mix = glide(mix, targetMix, factor);
      progress = glide(progress, targetProgress, factor);
      pointerX = glide(pointerX, targetX, factor);
      pointerY = glide(pointerY, targetY, factor);
      updateLayers(previous === scene ? [[scene, 1]] : [[previous, 1], [scene, mix]]);
    }
    if (changed || time-lastDraw >= 31) {
      const layers = previous === scene ? [[scene, 1]] : [[previous, 1], [scene, mix]];
      const webgl = renderer && !reducedMotion.matches && renderer.draw(layers, progress, time, pointerX, pointerY);
      stage.classList.toggle('is-rendered', Boolean(webgl));
      lastDraw = time;
    }
    const wind = stage.classList.contains('is-rendered') && !reducedMotion.matches;
    if (!document.hidden && (moving || wind)) requestFrame();
  }

  function requestFrame() {
    if (active && !frame) frame = requestAnimationFrame(update);
  }

  function scheduleLayout() {
    layoutPending = true;
    requestFrame();
  }

  function syncVisibility() {
    stage.classList.toggle('motion-paused',document.hidden);
    scheduleLayout();
  }

  function followPointer(event) {
    if (event.pointerType !== 'mouse' || reducedMotion.matches) return;
    targetX = event.clientX / window.innerWidth * 2 - 1;
    targetY = event.clientY / window.innerHeight * 2 - 1;
    requestFrame();
  }

  function resetPointer() {
    targetX = targetY = 0;
    requestFrame();
  }

  function loadPoster(image) {
    const mobile = portrait.matches && image.dataset.mobile;
    const source = mobile || image.dataset.src;
    image.style.setProperty('--focus', mobile ? '50%' : Number(image.dataset.focus)*100+'%');
    if (image.getAttribute('src') !== source) {
      available.delete(image);
      image.src = source;
    }
    image.decode().then(() => {
      if (!active || image.getAttribute('src') !== source) return;
      available.add(image);
      scheduleLayout();
    }).catch(() => {});
  }
  const adaptOpening = () => loadPoster(posters[0]);
  posters.forEach(loadPoster);
  portrait.addEventListener('change', adaptOpening);
  if (!reducedMotion.matches) {
    import('./gallery-3d.js?v=watercolor-breeze').then(({createRenderer}) => {
      if (!active) return;
      renderer = createRenderer(stage, posters, scheduleLayout);
      scheduleLayout();
    }).catch(error => console.warn('Gallery depth renderer could not initialize.', error));
  }

  const observer = new ResizeObserver(scheduleLayout);
  observer.observe(letter);
  window.addEventListener('scroll', scheduleLayout, {passive: true});
  window.addEventListener('resize', scheduleLayout);
  window.addEventListener('pointermove', followPointer, {passive: true});
  document.documentElement.addEventListener('pointerleave', resetPointer);
  reducedMotion.addEventListener('change', scheduleLayout);
  document.addEventListener('visibilitychange', syncVisibility);
  scheduleLayout();

  return () => {
    active = false;
    cancelAnimationFrame(frame);
    observer.disconnect();
    window.removeEventListener('scroll', scheduleLayout);
    window.removeEventListener('resize', scheduleLayout);
    window.removeEventListener('pointermove', followPointer);
    portrait.removeEventListener('change', adaptOpening);
    document.documentElement.removeEventListener('pointerleave', resetPointer);
    reducedMotion.removeEventListener('change', scheduleLayout);
    document.removeEventListener('visibilitychange', syncVisibility);
    renderer?.dispose();
    stage.classList.remove('is-rendered');
    stage.classList.remove('motion-paused');
    delete stage.dataset.scene;
    stage.style.removeProperty('--advance');
    stage.style.removeProperty('--shift-x');
    stage.style.removeProperty('--shift-y');
    stage.style.removeProperty('--text-mask');
    stage.style.removeProperty('--plants');
    petalLayer.replaceChildren();
    for (const image of posters) {
      image.style.removeProperty('z-index');
      image.style.removeProperty('opacity');
    }
  };
}
