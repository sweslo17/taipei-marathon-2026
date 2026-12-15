// A MapLibre custom layer that draws flat-shaded low-poly meshes (landmarks, aid stations, crowds, the runners)
// and, on top of them, the finish fireworks as glowing points (points-pass.js).
// Browser only. It knows nothing about the course: it gets meshes in local metres plus a geographic origin.
//
// Precision: a mesh stores positions in metres relative to its own origin. The model matrix is built in
// 64-bit floats on the CPU (origin in Mercator units times the map's projection matrix), so the GPU only ever
// sees small numbers and nothing jitters at street level zoom.
import { FLOATS_PER_VERTEX } from './core/mesh.js';
import { FADE_START, FADE_END, HAZE_MAX, fadeAt } from './core/fade.js';
import { FOG_COLOR } from './core/palette.js';
import { linkProgram, modelMatrix } from './gl-util.js';
import { createPointsPass } from './points-pass.js';

const VERT = `#version 300 es
uniform mat4 u_mvp;
uniform vec3 u_light;
in vec3 a_pos;
in vec3 a_normal;
in vec3 a_color;
out vec3 v_color;
out float v_depth;
void main() {
  gl_Position = u_mvp * vec4(a_pos, 1.0);
  v_depth = gl_Position.w; // distance along the view axis: the fade in the fragment shader works on it
  // MapLibre's far plane lies only a few hundred metres ahead of a low camera. Whatever the fade leaves of an object
  // that reaches past it is squeezed onto the far plane instead of being clipped away.
  gl_Position.z = min(gl_Position.z, gl_Position.w);
  float lit = max(dot(normalize(a_normal), normalize(u_light)), 0.0);
  float sky = 0.5 + 0.5 * a_normal.z;
  v_color = a_color * (0.56 + 0.16 * sky + 0.38 * lit);
}`;

// Objects fade out before the map's far plane (see core/fade.js): the map has no ground, roads or buildings beyond it,
// and a model there would float over the sky. The fade is dithered (screen-door), not blended: it needs no sorting
// and writes depth like any opaque surface. u_reveal holds everything back after a jump until the tiles are in.
const FRAG = `#version 300 es
precision highp float;
uniform vec2 u_fade;
uniform vec3 u_fog;
uniform float u_haze;
uniform float u_reveal;
in vec3 v_color;
in float v_depth;
out vec4 outColor;
void main() {
  float vis = 1.0 - smoothstep(u_fade.x, u_fade.y, v_depth);
  float a = vis * u_reveal;
  if (a < 0.999) {
    float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    if (a <= n) discard;
  }
  vec3 c = mix(v_color, u_fog, (1.0 - vis) * u_haze);
  outColor = vec4(min(c, vec3(1.0)), 1.0);
}`;

const LIGHT = [0.35, -0.45, 0.82]; // from the south-east, high
const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const FOG = hexToRgb(FOG_COLOR);

/**
 * @param {{ maplibregl: object, id?: string, fade?: boolean }} cfg
 * @returns {{ layer: object, setDynamic, setStatics, setSparks, setReveal, setFocus, setAnchors, stats }}
 */
export function createModelsLayer({ maplibregl, id = 'sim-models', fade = true }) {
  const { MercatorCoordinate } = maplibregl;
  const points = createPointsPass({ MercatorCoordinate });
  let sparks = null; // { origin, data, count, fresh }: the fireworks of the last frame
  let dusk = 0; // 0 to 1: how much the picture darkens for the show
  let program = null;
  let uMvp = null;
  let uLight = null;
  let uFade = null;
  let uFog = null;
  let uHaze = null;
  let uReveal = null;
  let reveal = 1; // 0 hides everything (after a jump, until the tiles are in), 1 shows it
  const attribs = {};
  let dynamic = null; // { origin, data, count, vao, vbo, capacity }
  const statics = new Map(); // id -> { origin, data, count, cullM, vao, vbo }
  let focus = null;
  let drawn = { meshes: 0, vertices: 0 };
  let anchors = []; // points to report in screen pixels: [{ id, lon, lat, alt }]
  let onProject = null;
  let view = null; // near and far clip distances of the last frame (for checks)
  let map = null;

  function makeVao(gl) {
    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    const stride = FLOATS_PER_VERTEX * 4;
    for (const [name, offset] of [['a_pos', 0], ['a_normal', 12], ['a_color', 24]]) {
      gl.enableVertexAttribArray(attribs[name]);
      gl.vertexAttribPointer(attribs[name], 3, gl.FLOAT, false, stride, offset);
    }
    gl.bindVertexArray(null);
    return { vao, vbo };
  }

  function upload(gl, mesh, usage) {
    if (!mesh.vao) Object.assign(mesh, makeVao(gl));
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.data, usage);
    mesh.uploaded = true;
  }

  const matrixFor = (main, origin) => modelMatrix(MercatorCoordinate, main, origin);

  /** Screen position (CSS px) and depth of a point; null when it is behind the camera. */
  function project(main, a, canvas) {
    const c = MercatorCoordinate.fromLngLat({ lng: a.lon, lat: a.lat }, a.alt ?? 0);
    const x = main[0] * c.x + main[4] * c.y + main[8] * c.z + main[12];
    const y = main[1] * c.x + main[5] * c.y + main[9] * c.z + main[13];
    const w = main[3] * c.x + main[7] * c.y + main[11] * c.z + main[15];
    if (!(w > 0)) return null;
    return { x: (x / w * 0.5 + 0.5) * canvas.clientWidth, y: (0.5 - y / w * 0.5) * canvas.clientHeight, w };
  }

  const near = (origin) => {
    if (!focus) return true;
    const dx = (origin.lon - focus.lon) * 101000; // metres per degree at Taipei, close enough for culling
    const dy = (origin.lat - focus.lat) * 110574;
    return Math.hypot(dx, dy);
  };

  const layer = {
    id,
    type: 'custom',
    renderingMode: '3d',

    onAdd(m, gl) {
      map = m;
      program = linkProgram(gl, VERT, FRAG);
      points.init(gl);
      for (const name of ['a_pos', 'a_normal', 'a_color']) attribs[name] = gl.getAttribLocation(program, name);
      uMvp = gl.getUniformLocation(program, 'u_mvp');
      uLight = gl.getUniformLocation(program, 'u_light');
      uFade = gl.getUniformLocation(program, 'u_fade');
      uFog = gl.getUniformLocation(program, 'u_fog');
      uHaze = gl.getUniformLocation(program, 'u_haze');
      uReveal = gl.getUniformLocation(program, 'u_reveal');
    },

    render(gl, args) {
      const main = args.defaultProjectionData.mainMatrix;
      view = { nearZ: args.nearZ, farZ: args.farZ, fov: args.fov };
      gl.useProgram(program);
      gl.uniform3fv(uLight, LIGHT);
      // fade=false (URL parameter fade=0) is for comparing: it shows what the models did before the fade existed
      gl.uniform2f(uFade, fade ? args.farZ * FADE_START : 1e12, fade ? args.farZ * FADE_END : 2e12);
      gl.uniform3fv(uFog, FOG);
      gl.uniform1f(uHaze, HAZE_MAX);
      gl.uniform1f(uReveal, reveal);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(true);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.STENCIL_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      let meshes = 0;
      let vertices = 0;
      const ids = [];
      const draw = (mesh) => {
        gl.uniformMatrix4fv(uMvp, false, matrixFor(main, mesh.origin));
        gl.bindVertexArray(mesh.vao);
        gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
        meshes += 1;
        vertices += mesh.count;
      };
      for (const [id, mesh] of statics) {
        if (!mesh.count) continue;
        const d = near(mesh.origin);
        if (d !== true && d > mesh.cullM) continue;
        if (!mesh.uploaded) upload(gl, mesh, gl.STATIC_DRAW);
        draw(mesh);
        ids.push(id);
      }
      if (dynamic && dynamic.count) {
        if (dynamic.dirty) {
          upload(gl, dynamic, gl.DYNAMIC_DRAW);
          dynamic.dirty = false;
        }
        draw(dynamic);
      }
      gl.bindVertexArray(null);
      if (sparks?.count || dusk > 0.001) {
        points.draw(gl, { main, origin: sparks?.origin, data: sparks?.data, count: sparks?.count ?? 0, bearingDeg: map?.getBearing() ?? 0, reveal, fresh: sparks?.fresh, dusk });
        if (sparks) sparks.fresh = false;
      }
      drawn = { meshes, vertices, ids, sparks: points.drawn(), dusk };
      if (onProject) {
        onProject(anchors.map((a) => {
          const screen = project(main, a, gl.canvas);
          // fade: how much of the anchor is left at this distance (a label or a sign follows its model)
          return { ...a, screen: screen && { ...screen, fade: (fade ? fadeAt(screen.w, args.farZ) : 1) * reveal } };
        }));
      }
    },

    onRemove(_map, gl) {
      for (const m of [dynamic, ...statics.values()]) {
        if (m?.vao) {
          gl.deleteVertexArray(m.vao);
          gl.deleteBuffer(m.vbo);
        }
      }
      if (program) gl.deleteProgram(program);
      points.dispose(gl);
    },
  };

  return {
    layer,
    /** The mesh that changes every frame (runners). vertices must stay valid until the next call. */
    setDynamic(origin, vertices) {
      const count = vertices.length / FLOATS_PER_VERTEX;
      if (!dynamic) dynamic = { count: 0, dirty: false };
      dynamic.origin = origin;
      dynamic.data = vertices;
      dynamic.count = count;
      dynamic.dirty = true;
    },
    /**
     * The fireworks of this frame: particles of PARTICLE_FLOATS floats (see core/fireworks.js) in metres around origin.
     * The array may be reused by the caller after the next call: the layer copies it to the GPU at the next draw.
     */
    setSparks(origin, data, count) {
      if (!count) {
        if (sparks?.count) map?.triggerRepaint();
        sparks = null;
        return;
      }
      sparks = { origin, data, count, fresh: true };
    },
    /** Darken the whole picture (0 = daylight, 1 = black) under the fireworks: the sparks show against a darker sky. */
    setDusk(amount) {
      const v = Math.min(1, Math.max(0, amount));
      if (Math.abs(v - dusk) < 1e-4) return;
      dusk = v;
      map?.triggerRepaint();
    },
    /** Meshes that never change: [{ id, origin, vertices, cullM }]. Replaces the previous set. */
    setStatics(list) {
      statics.clear();
      for (const s of list) statics.set(s.id, { origin: s.origin, data: s.vertices, count: s.vertices.length / FLOATS_PER_VERTEX, cullM: s.cullM ?? 1500 });
    },
    /** 0 hides all the models (right after a jump, until the map tiles are in), 1 shows them. Repaints when it changes. */
    setReveal(value) {
      const v = Math.min(1, Math.max(0, value));
      if (v === reveal) return;
      reveal = v;
      map?.triggerRepaint();
    },
    /** Statics farther than their cullM from this point are not drawn. */
    setFocus(lon, lat) {
      focus = { lon, lat };
    },
    /** Report where anchors land on screen after every draw: callback receives [{ ...anchor, screen: { x, y, w } | null }]. */
    setAnchors(list, callback) {
      anchors = list;
      onProject = callback;
    },
    stats() {
      return { ...drawn, statics: statics.size, dynamicVertices: dynamic?.count ?? 0, view, reveal };
    },
  };
}
