// PlaneGeometry splits each grid square along the southwest–northeast diagonal.
// Match those triangles when positioning the camera between elevation samples.
export const cells = 512;
export const span = { moon: 1536, mars: 2048 * 1.0096633268711 };

export function ground(samples, width, x, z) {
  const u = (x / width + 0.5) * cells, v = (z / width + 0.5) * cells;
  const i = Math.min(cells - 1, Math.floor(u)), j = Math.min(cells - 1, Math.floor(v));
  const a = u - i, b = v - j, k = j * (cells + 1) + i;
  const nw = samples[k], ne = samples[k + 1], sw = samples[k + cells + 1], se = samples[k + cells + 2];
  return (a + b <= 1 ? nw * (1 - a - b) + ne * a + sw * b
    : se * (a + b - 1) + ne * (1 - b) + sw * (1 - a)) / 100;
}
