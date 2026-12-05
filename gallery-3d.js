import {
  DoubleSide, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry,
  Scene, SphereGeometry, SRGBColorSpace, Texture, WebGLRenderer,
} from './vendor/three-depth-0.187.js';
import {projectScene} from './gallery-geometry.js?v=watercolor';

export function createRenderer(stage, posters, onChange) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', {alpha: false, antialias: false});
  if (!context) return null;

  const renderer = new WebGLRenderer({canvas, context, antialias: false});
  renderer.setClearColor(0xfff3e2, 1);
  const scene = new Scene();
  const camera = new PerspectiveCamera(38, 1, .1, 65);
  const reliefs = new Map();
  let viewportWidth = 0;
  let viewportHeight = 0;

  const petalGeometry = new SphereGeometry(1, 10, 6);
  const petals = Array.from({length: 4}, (_, index) => {
    const material = new MeshBasicMaterial({
      color: index % 2 ? 0xe9b1c1 : 0xc98aa4, transparent: true, depthWrite: false,
    });
    const petal = new Mesh(petalGeometry, material);
    petal.scale.set(.038 + index * .009, .012, .024 + index * .006);
    petal.renderOrder = 3;
    scene.add(petal);
    return petal;
  });

  function shape(model) {
    const {poster, name, mesh} = model;
    if (!poster.naturalWidth || !poster.naturalHeight) return;
    const vertices = mesh.geometry.attributes.position;
    const uv = mesh.geometry.attributes.uv;
    const imageAspect = poster.naturalWidth / poster.naturalHeight;
    const focus = imageAspect < 1 ? .5 : Number(poster.dataset.focus);
    for (let index = 0; index < vertices.count; index++) {
      // Grid coordinates are independent of the current projection, allowing resize.
      const x = (index % 65) / 64;
      const y = 1 - Math.floor(index / 65) / 44;
      const overscan = 1.115;
      const [px, py, pz, u, v] = projectScene(name, .5+(x-.5)*overscan, .5+(y-.5)*overscan,
        camera.aspect, imageAspect, focus, camera.fov);
      vertices.setXYZ(index, px, py, pz);
      uv.setXY(index, u, v);
    }
    vertices.needsUpdate = uv.needsUpdate = true;
  }

  function createRelief(poster) {
    const name = poster.dataset.poster;
    const texture = new Texture(poster);
    texture.colorSpace = SRGBColorSpace;
    texture.needsUpdate = true;
    const mesh = new Mesh(new PlaneGeometry(1, 1, 64, 44), new MeshBasicMaterial({
      map: texture, side: DoubleSide, transparent: true, depthTest: false, depthWrite: false,
    }));
    mesh.frustumCulled = false;
    const model = {name, mesh, poster, source: poster.currentSrc};
    shape(model);
    reliefs.set(name, model);
    scene.add(mesh);
    return model;
  }

  function resize() {
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    if (width === viewportWidth && height === viewportHeight) return;
    viewportWidth = width;
    viewportHeight = height;
    camera.aspect = width / height;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.setSize(width, height, false);
    camera.updateProjectionMatrix();
    for (const model of reliefs.values()) shape(model);
  }

  function draw(layers, progress, time, pointerX, pointerY) {
    if (context.isContextLost()) return false;
    const images = layers.map(([name, opacity]) => ({
      name, opacity, poster: posters.find(image => image.dataset.poster === name),
    }));
    if (images.some(({poster, opacity}) => opacity > 0 && (!poster?.complete || !poster.naturalWidth))) return false;
    resize();
    const drift = progress * progress * (3 - 2 * progress);
    camera.position.set(drift * .16 - pointerX * .085, drift * .052 + pointerY * .055, -drift * .16);
    camera.rotation.y = -drift * .010 + pointerX * .005;
    for (const {mesh} of reliefs.values()) mesh.visible = false;
    for (const [index, layer] of images.entries()) {
      if (!layer.opacity) continue;
      const model = reliefs.get(layer.name) || createRelief(layer.poster);
      const {mesh} = model;
      if (model.source !== layer.poster.currentSrc) {
        model.source = layer.poster.currentSrc;
        mesh.material.map.needsUpdate = true;
        shape(model);
      }
      mesh.material.opacity = layer.opacity;
      mesh.renderOrder = index;
      mesh.visible = true;
    }
    const last = images.at(-1);
    const previous = images[0];
    const windScene = name => name === 'window' || name === 'ending';
    const wind = images.length === 1 ? Number(windScene(last.name)) :
      (windScene(previous.name) ? 1-last.opacity : 0) + (windScene(last.name) ? last.opacity : 0);
    for (const [index, petal] of petals.entries()) {
      const fall = ((time / 1000 + index * 4.37) % 18) / 7.8;
      petal.visible = wind > 0 && fall < 1;
      const spread = 1.85 * camera.aspect;
      petal.position.set(spread * (.67 - fall*.48 - index*.065) + Math.sin(fall*8+index)*.08,
        1.14-fall*1.73, -5.6-index*.31);
      petal.rotation.set(fall*5.4 + index, fall*4.9, -fall*2.3);
      petal.material.opacity = wind * Math.min(1, fall*8, Math.max(0, (1-fall)*6)) * .7;
    }
    renderer.render(scene, camera);
    return true;
  }

  stage.append(canvas);
  canvas.addEventListener('webglcontextlost', onChange);
  canvas.addEventListener('webglcontextrestored', onChange);
  return {
    draw,
    dispose() {
      canvas.removeEventListener('webglcontextlost', onChange);
      canvas.removeEventListener('webglcontextrestored', onChange);
      for (const {mesh} of reliefs.values()) {
        mesh.geometry.dispose();
        mesh.material.map.dispose();
        mesh.material.dispose();
      }
      petalGeometry.dispose();
      for (const petal of petals) petal.material.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
