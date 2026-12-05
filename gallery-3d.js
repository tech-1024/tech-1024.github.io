import {
  DoubleSide, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry,
  Scene, SphereGeometry, SRGBColorSpace, Texture, WebGLRenderer,
} from './vendor/three-depth-0.187.js';
import {foliageSway, foliageWeight, projectScene} from './gallery-geometry.js?v=watercolor-breeze';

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
  const petals = Array.from({length: 16}, (_, index) => {
    const material = new MeshBasicMaterial({
      color: index % 2 ? 0xe9b1c1 : 0xc98aa4, transparent: true, depthWrite: false,
    });
    const petal = new Mesh(petalGeometry, material);
    const size = .023 + (index % 5) * .008;
    petal.scale.set(size, .009, size * .67);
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
      model.base[index*3] = px;
      model.base[index*3+1] = py;
      model.base[index*3+2] = pz;
      model.weights[index] = foliageWeight(name,u,1-v,imageAspect<1);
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
    const model = {name, mesh, poster, source: poster.currentSrc,
      base: new Float32Array(mesh.geometry.attributes.position.count*3),
      weights: new Float32Array(mesh.geometry.attributes.position.count)};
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
      const vertices = mesh.geometry.attributes.position;
      const uv = mesh.geometry.attributes.uv;
      for (let vertex = 0; vertex < vertices.count; vertex++) {
        const sway = foliageSway(time/1000,uv.getX(vertex),uv.getY(vertex),model.weights[vertex]);
        const depth = -model.base[vertex*3+2];
        const reach = Math.tan(camera.fov*Math.PI/360)*depth;
        vertices.setXYZ(vertex,model.base[vertex*3]+sway*reach,
          model.base[vertex*3+1]+sway*reach*.18,model.base[vertex*3+2]);
      }
      vertices.needsUpdate = true;
    }
    for (const [index, petal] of petals.entries()) {
      const duration = 13+(index%5)*1.25;
      const fall = ((time/1000+index*2.71)%duration)/duration;
      const depth = 4.8+(index%4)*1.18;
      const tall = Math.tan(camera.fov*Math.PI/360)*depth;
      const spread = tall*camera.aspect;
      petal.position.set(spread*(1.12-(index*.381%1)*1.64-fall*.48)+Math.sin(fall*8+index)*.13,
        tall*(1.12-fall*2.24),-depth);
      petal.rotation.set(fall*5.4 + index, fall*4.9, -fall*2.3);
      petal.material.opacity = Math.min(1,fall*9,(1-fall)*8)*(.44+(index%3)*.1);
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
