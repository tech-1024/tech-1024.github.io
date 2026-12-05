const clamp = value => Math.min(1, Math.max(0, value));
const ramp = (edge, size, point) => {
  const t = clamp((point - edge) / size);
  return t * t * (3 - 2 * t);
};
const band = (point, start, end, soften) =>
  ramp(start - soften, soften, point) * (1 - ramp(end, soften, point));
const oval = (x, y, cx, cy, width, height) =>
  1 - ramp(.68, .42, Math.hypot((x - cx) / width, (y - cy) / height));

export function foliageWeight(name, x, y, portrait = false) {
  if (name === 'window') {
    return portrait ? oval(x,y,.19,.46,.20,.15) :
      oval(x,y,.43,.52,.22,.21);
  }
  if (name === 'ending') return oval(x,y,.76,.12,.22,.19);
  const height = ramp(.36,.46,y);
  const edge = ramp(.46,.29,x) + .3 * (1-ramp(.18,.23,x));
  return clamp(height * edge);
}

export function foliageSway(time, x, y, weight) {
  const breath = Math.sin(time*.84+x*2.2) + .27*Math.sin(time*1.61+y*2.7);
  return breath * weight * .017;
}

export function sceneDepth(name, x, y) {
  switch (name) {
    case 'window': {
      const opening = band(x, .36, .895, .07) * band(y, .015, .438, .05);
      const table = ramp(.52, .29, y);
      const folio = oval(x, y, .71, .65, .24, .14);
      const frame = ramp(.90, .09, x);
      return 10.4 + opening * 11.7 - 4.0 * table - 2.1 * folio - 2.05 * frame;
    }
    case 'window-portrait': {
      const opening = band(y, .02, .42, .07) * (1 - ramp(.82, .16, x));
      const book = oval(x, y, .54, .57, .41, .15);
      return 10 + 10.6 * opening - 4.0 * ramp(.5, .24, y) - 2.2 * book;
    }
    case 'forest': {
      const distance = oval(x, y, .763, .548, .29, .34);
      const floor = ramp(.60, .40, y);
      return 8.2 + 11.6 * distance - 3.9 * floor;
    }
    case 'garden': {
      const path = oval(x, y, .72, .52, .32, .35);
      const flowers = ramp(.51, .38, y) * ramp(.48, .23, x);
      return 12.3 + 6.4 * path - 6.8 * flowers;
    }
    default:
      return 19.4 - 13 * ramp(.84, .12, x) - 4 * ramp(.70, .3, y);
  }
}

export function projectScene(name, x, y, viewAspect, imageAspect, horizontalFocus, fieldOfView) {
  const visibleWidth = Math.min(1, viewAspect / imageAspect);
  const visibleHeight = Math.min(1, imageAspect / viewAspect);
  const u = (1 - visibleWidth) * horizontalFocus + x * visibleWidth;
  const v = (1 - visibleHeight) / 2 + y * visibleHeight;
  const depth = sceneDepth(name === 'window' && imageAspect < 1 ? 'window-portrait' : name, u, 1 - v);
  const height = Math.tan(fieldOfView * Math.PI / 360) * depth;
  return [(x * 2 - 1) * height * viewAspect, (y * 2 - 1) * height, -depth, clamp(u), clamp(v)];
}
