// A tiny low-poly mesh builder: flat-shaded triangles with one colour each. Pure maths, no WebGL.
// Local frame: x east, y north, z up, metres. Vertex layout (9 floats): x y z  nx ny nz  r g b.
// Every primitive is built in the current transform (translate / rotate / scale), with its origin at the
// centre of its base, so that a model reads like a stack of blocks.

export const FLOATS_PER_VERTEX = 9;

const DEG = Math.PI / 180;

/** '#rrggbb' or [r, g, b] in 0..1 -> [r, g, b] in 0..1. */
export function rgb(c) {
  if (Array.isArray(c)) return c;
  const n = parseInt(c.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** Mix two colours: t = 0 gives a, t = 1 gives b. */
export const mix = (a, b, t) => rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t);
/** Scale the brightness of a colour. */
export const shade = (c, k) => rgb(c).map((v) => Math.min(1, Math.max(0, v * k)));

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]; // row-major 3x4

/** a * b for two 3x4 affine matrices (b is applied first). */
function mul(a, b) {
  const o = new Array(12);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c];
    o[r * 4 + 3] = a[r * 4] * b[3] + a[r * 4 + 1] * b[7] + a[r * 4 + 2] * b[11] + a[r * 4 + 3];
  }
  return o;
}

export class MeshBuilder {
  constructor(capacityVertices = 2048) {
    this.data = new Float32Array(capacityVertices * FLOATS_PER_VERTEX);
    this.count = 0; // vertices
    this.m = IDENTITY.slice();
    this.stack = [];
    this.color = [0.8, 0.8, 0.8];
  }

  clear() {
    this.count = 0;
    this.m = IDENTITY.slice();
    this.stack.length = 0;
    return this;
  }

  /** The vertices written so far (a view, valid until the next write). */
  vertices() {
    return this.data.subarray(0, this.count * FLOATS_PER_VERTEX);
  }

  /** A copy that stays valid. */
  toFloat32Array() {
    return this.vertices().slice();
  }

  // --- transform stack -------------------------------------------------------------------------------------------
  save() {
    this.stack.push(this.m);
    return this;
  }
  restore() {
    this.m = this.stack.pop() ?? IDENTITY.slice();
    return this;
  }
  /** Run fn inside a saved transform. */
  with(fn) {
    this.save();
    fn(this);
    return this.restore();
  }
  translate(x, y, z = 0) {
    this.m = mul(this.m, [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z]);
    return this;
  }
  scale(x, y = x, z = x) {
    this.m = mul(this.m, [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0]);
    return this;
  }
  /** Turn counter-clockwise (seen from above) by deg around the local z axis. */
  rotateZ(deg) {
    const c = Math.cos(deg * DEG);
    const s = Math.sin(deg * DEG);
    this.m = mul(this.m, [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0]);
    return this;
  }
  /** Rotate around the local x axis (positive tips +y toward +z). */
  rotateX(deg) {
    const c = Math.cos(deg * DEG);
    const s = Math.sin(deg * DEG);
    this.m = mul(this.m, [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0]);
    return this;
  }
  /** Rotate around the local y axis (positive tips +z toward +x). */
  rotateY(deg) {
    const c = Math.cos(deg * DEG);
    const s = Math.sin(deg * DEG);
    this.m = mul(this.m, [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0]);
    return this;
  }
  setColor(c) {
    this.color = rgb(c);
    return this;
  }
  /** A local point in the output frame. */
  point(x, y, z) {
    const m = this.m;
    return [m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]];
  }
  /** A local direction in the output frame (rotation and scale only). */
  direction(x, y, z) {
    const m = this.m;
    return [m[0] * x + m[1] * y + m[2] * z, m[4] * x + m[5] * y + m[6] * z, m[8] * x + m[9] * y + m[10] * z];
  }

  // --- raw triangles ---------------------------------------------------------------------------------------------
  #grow(extra) {
    const need = (this.count + extra) * FLOATS_PER_VERTEX;
    if (need <= this.data.length) return;
    const next = new Float32Array(Math.max(need, this.data.length * 2));
    next.set(this.data);
    this.data = next;
  }

  /** One triangle of output-frame points; the normal points the way `want` (if given) points. */
  #tri(p, q, r, color, want) {
    const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2];
    const vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-12) return; // degenerate
    nx /= len; ny /= len; nz /= len;
    if (want && nx * want[0] + ny * want[1] + nz * want[2] < 0) {
      [q, r] = [r, q];
      nx = -nx; ny = -ny; nz = -nz;
    }
    this.#grow(3);
    const d = this.data;
    let o = this.count * FLOATS_PER_VERTEX;
    for (const v of [p, q, r]) {
      d[o++] = v[0]; d[o++] = v[1]; d[o++] = v[2];
      d[o++] = nx; d[o++] = ny; d[o++] = nz;
      d[o++] = color[0]; d[o++] = color[1]; d[o++] = color[2];
    }
    this.count += 3;
  }

  /**
   * A flat convex polygon (as a fan) from local points, facing `wantLocal` (a local direction) when given.
   * @param {number[][]} pts local [x, y, z] points in order
   */
  polygon(pts, color = this.color, wantLocal = null) {
    const world = pts.map((p) => this.point(p[0], p[1], p[2]));
    const want = wantLocal ? this.direction(wantLocal[0], wantLocal[1], wantLocal[2]) : null;
    const c = rgb(color);
    for (let i = 1; i < world.length - 1; i++) this.#tri(world[0], world[i], world[i + 1], c, want);
    return this;
  }

  // --- solids ----------------------------------------------------------------------------------------------------
  /**
   * Box centred on x and y, standing on z = 0.
   * @param {{ bottom?: boolean, top?: boolean }} [faces]
   */
  box(w, d, h, color = this.color, { bottom = true, top = true } = {}) {
    const x = w / 2, y = d / 2;
    const P = (sx, sy, z) => [sx * x, sy * y, z];
    const c = color;
    this.polygon([P(1, -1, 0), P(1, 1, 0), P(1, 1, h), P(1, -1, h)], c, [1, 0, 0]); // east
    this.polygon([P(-1, 1, 0), P(-1, -1, 0), P(-1, -1, h), P(-1, 1, h)], c, [-1, 0, 0]); // west
    this.polygon([P(1, 1, 0), P(-1, 1, 0), P(-1, 1, h), P(1, 1, h)], c, [0, 1, 0]); // north
    this.polygon([P(-1, -1, 0), P(1, -1, 0), P(1, -1, h), P(-1, -1, h)], c, [0, -1, 0]); // south
    if (top) this.polygon([P(-1, -1, h), P(1, -1, h), P(1, 1, h), P(-1, 1, h)], c, [0, 0, 1]);
    if (bottom) this.polygon([P(-1, -1, 0), P(-1, 1, 0), P(1, 1, 0), P(1, -1, 0)], c, [0, 0, -1]);
    return this;
  }

  /**
   * Square frustum: a rectangle w0 x d0 at z = 0 narrowing (or widening) to w1 x d1 at z = h.
   * With w1 = d1 = 0 it is a pyramid.
   */
  taper(w0, d0, w1, d1, h, color = this.color, { bottom = true, top = true } = {}) {
    const B = (sx, sy) => [sx * w0 / 2, sy * d0 / 2, 0];
    const T = (sx, sy) => [sx * w1 / 2, sy * d1 / 2, h];
    const c = color;
    const dir = (dx, dy, rise) => [dx, dy, rise];
    const tilt = (wTop, wBot) => (wBot - wTop) / 2 / Math.max(h, 1e-6); // outward lean of a side face
    this.polygon([B(1, -1), B(1, 1), T(1, 1), T(1, -1)], c, dir(1, 0, tilt(w1, w0)));
    this.polygon([B(-1, 1), B(-1, -1), T(-1, -1), T(-1, 1)], c, dir(-1, 0, tilt(w1, w0)));
    this.polygon([B(1, 1), B(-1, 1), T(-1, 1), T(1, 1)], c, dir(0, 1, tilt(d1, d0)));
    this.polygon([B(-1, -1), B(1, -1), T(1, -1), T(-1, -1)], c, dir(0, -1, tilt(d1, d0)));
    if (top && (w1 > 0 || d1 > 0)) this.polygon([T(-1, -1), T(1, -1), T(1, 1), T(-1, 1)], c, [0, 0, 1]);
    if (bottom) this.polygon([B(-1, -1), B(-1, 1), B(1, 1), B(1, -1)], c, [0, 0, -1]);
    return this;
  }

  /** A box between two local points, with a square section of `thick` metres (limbs, spokes, struts). */
  beam(a, b, thick, color = this.color, faces) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-9) return this;
    return this.with((m) => {
      m.translate(a[0], a[1], a[2]);
      // turn the local z axis onto the beam direction
      const yaw = Math.atan2(dy, dx) / DEG;
      const tilt = Math.acos(Math.max(-1, Math.min(1, dz / len))) / DEG;
      m.rotateZ(yaw).rotateY(tilt).box(thick, thick, len, color, faces);
    });
  }

  /**
   * Solid of revolution around the local z axis from a profile of [r, z] points. List the points counter-clockwise
   * in the (r, z) half plane (r to the right, z up): a closed cylinder is (0,0) (R,0) (R,H) (0,H).
   */
  lathe(profile, segments = 16, color = this.color, { phase = 0 } = {}) {
    const c = rgb(color);
    const ring = (r, z, k) => {
      const a = (phase + (k / segments) * 360) * DEG;
      return this.point(r * Math.cos(a), r * Math.sin(a), z);
    };
    for (let i = 0; i < profile.length; i++) {
      const [r0, z0] = profile[i];
      const [r1, z1] = profile[(i + 1) % profile.length];
      const dr = r1 - r0, dz = z1 - z0;
      const len = Math.hypot(dr, dz);
      if (len < 1e-9 || (Math.abs(r0) < 1e-9 && Math.abs(r1) < 1e-9)) continue; // a point, or along the axis
      const n2 = [dz / len, -dr / len]; // outward: to the right of the direction of travel
      for (let k = 0; k < segments; k++) {
        const mid = (phase + ((k + 0.5) / segments) * 360) * DEG;
        const want = this.direction(n2[0] * Math.cos(mid), n2[0] * Math.sin(mid), n2[1]);
        const A = ring(r0, z0, k), B = ring(r0, z0, k + 1), C = ring(r1, z1, k + 1), D = ring(r1, z1, k);
        if (Math.abs(r0) < 1e-9) this.#tri(A, C, D, c, want);
        else if (Math.abs(r1) < 1e-9) this.#tri(A, B, C, c, want);
        else {
          this.#tri(A, B, C, c, want);
          this.#tri(A, C, D, c, want);
        }
      }
    }
    return this;
  }

  cylinder(r, h, color, segments = 12) {
    return this.lathe([[0, 0], [r, 0], [r, h], [0, h]], segments, color);
  }

  /** Cone or truncated cone (rTop = 0 is a cone). */
  frustum(rBottom, rTop, h, color, segments = 12) {
    return this.lathe(rTop > 0 ? [[0, 0], [rBottom, 0], [rTop, h], [0, h]] : [[0, 0], [rBottom, 0], [0, h]], segments, color);
  }

  /** Upper half of a sphere standing on z = 0. */
  dome(r, color, segments = 16, rings = 5) {
    const prof = [[0, 0]];
    for (let i = 0; i <= rings; i++) {
      const a = (i / rings) * (Math.PI / 2);
      prof.push([r * Math.cos(a), r * Math.sin(a)]);
    }
    return this.lathe(prof, segments, color);
  }

  /** Ball resting on z = 0. */
  sphere(r, color, segments = 12, rings = 6) {
    const prof = [];
    for (let i = 0; i <= rings; i++) {
      const a = -Math.PI / 2 + (i / rings) * Math.PI;
      prof.push([Math.max(r * Math.cos(a), 0), r * Math.sin(a)]);
    }
    return this.with((m) => m.translate(0, 0, r).lathe(prof, segments, color));
  }

  /**
   * Ring (annulus) lying around z = 0, optionally sloped: inner edge at height zInner, outer edge at zOuter.
   * Used for stands, running tracks and the roundabout.
   */
  annulus(rInner, rOuter, color, { segments = 32, zInner = 0, zOuter = 0, thick = 0.3 } = {}) {
    return this.lathe([[rInner, zInner], [rOuter, zOuter], [rOuter, zOuter + thick], [rInner, zInner + thick]], segments, color);
  }

  /** Square-section tube along a polyline of local points (arches, cables). */
  tube(points, thick, color = this.color) {
    for (let i = 0; i + 1 < points.length; i++) this.beam(points[i], points[i + 1], thick, color);
    return this;
  }

  /** A hoop in the local x-z plane (a wheel rim): radius R, bar thickness `thick`. */
  hoop(R, thick, color, segments = 24) {
    const pts = Array.from({ length: segments + 1 }, (_, k) => {
      const a = (k / segments) * 2 * Math.PI;
      return [R * Math.cos(a), 0, R * Math.sin(a)];
    });
    return this.tube(pts, thick, color);
  }

  /**
   * Hip roof on a w x d rectangle (z = 0 is the eaves), rising to a ridge of length `ridge` along x at height h.
   * ridge = 0 gives a pyramid.
   */
  hipRoof(w, d, h, color, ridge = 0, { overhang = 0 } = {}) {
    const x = w / 2 + overhang, y = d / 2 + overhang;
    const rx = Math.min(ridge, 2 * x) / 2;
    const A = [-x, -y, 0], B = [x, -y, 0], C = [x, y, 0], D = [-x, y, 0];
    const E = [-rx, 0, h], F = [rx, 0, h];
    this.polygon([A, B, F, E], color, [0, -1, 0.6]);
    this.polygon([B, C, F], color, [1, 0, 0.6]);
    this.polygon([C, D, E, F], color, [0, 1, 0.6]);
    this.polygon([D, A, E], color, [-1, 0, 0.6]);
    this.polygon([A, D, C, B], color, [0, 0, -1]);
    return this;
  }

  /** Gable (saddle) roof with the ridge along x. */
  gableRoof(w, d, h, color, { overhang = 0 } = {}) {
    const x = w / 2 + overhang, y = d / 2 + overhang;
    const A = [-x, -y, 0], B = [x, -y, 0], C = [x, y, 0], D = [-x, y, 0];
    const E = [-x, 0, h], F = [x, 0, h];
    this.polygon([A, B, F, E], color, [0, -1, 0.7]);
    this.polygon([C, D, E, F], color, [0, 1, 0.7]);
    this.polygon([B, C, F], color, [1, 0, 0]);
    this.polygon([D, A, E], color, [-1, 0, 0]);
    this.polygon([A, D, C, B], color, [0, 0, -1]);
    return this;
  }

  /** Extrude a convex footprint (local [x, y] points) up to height h. */
  prism(footprint, h, color = this.color) {
    const n = footprint.length;
    let cx = 0, cy = 0;
    for (const [x, y] of footprint) { cx += x / n; cy += y / n; }
    for (let i = 0; i < n; i++) {
      const [x0, y0] = footprint[i];
      const [x1, y1] = footprint[(i + 1) % n];
      const ex = y1 - y0, ey = -(x1 - x0);
      const flip = ex * (x0 - cx) + ey * (y0 - cy) < 0 ? -1 : 1; // point away from the centre
      this.polygon([[x0, y0, 0], [x1, y1, 0], [x1, y1, h], [x0, y0, h]], color, [ex * flip, ey * flip, 0]);
    }
    this.polygon(footprint.map(([x, y]) => [x, y, h]), color, [0, 0, 1]);
    this.polygon(footprint.map(([x, y]) => [x, y, 0]), color, [0, 0, -1]);
    return this;
  }
}
