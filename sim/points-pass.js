// Draws particles (the finish fireworks) as soft round points that add up to a glow. Browser only.
// Part of the models layer: it draws in the same pass, after the meshes, so the buildings hide what is behind them.
//
// A particle is PARTICLE_FLOATS floats: x y z (metres around the origin), size (diameter in metres), r g b, alpha.
// The size on screen comes from the projection itself: a length of one metre sideways to the view, at the particle,
// is measured in pixels, so the glow shrinks with distance like every other object.
import { PARTICLE_FLOATS } from './core/fireworks.js';
import { linkProgram, modelMatrix } from './gl-util.js';

const VERT = `#version 300 es
uniform mat4 u_mvp;
uniform vec3 u_right;   // one metre to the right of the view, in model space (east, north, up)
uniform vec2 u_viewport;
uniform float u_maxPx;
in vec3 a_pos;
in float a_size;
in vec4 a_color;
out vec4 v_color;
void main() {
  vec4 c0 = u_mvp * vec4(a_pos, 1.0);
  vec4 c1 = u_mvp * vec4(a_pos + u_right, 1.0);
  vec2 d = (c1.xy / c1.w - c0.xy / c0.w) * 0.5 * u_viewport;
  gl_Position = c0;
  gl_Position.z = min(gl_Position.z, gl_Position.w);
  gl_PointSize = clamp(a_size * length(d), 1.5, u_maxPx);
  v_color = a_color;
}`;

const FRAG = `#version 300 es
precision mediump float;
uniform float u_reveal;
in vec4 v_color;
out vec4 outColor;
void main() {
  float r = length(gl_PointCoord - vec2(0.5)) * 2.0;
  if (r >= 1.0) discard;
  float glow = exp(-r * r * 3.2) * (1.0 - r * r); // a bright core with a soft edge
  vec3 rgb = v_color.rgb * (v_color.a * glow * u_reveal);
  outColor = vec4(rgb, 0.0);
}`;

// The dusk: one translucent dark triangle over the whole picture, drawn before the sparks, so they glow against it.
const DUSK_VERT = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); // (0,0) (2,0) (0,2): one triangle covers the screen
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
const DUSK_FRAG = `#version 300 es
precision mediump float;
uniform float u_amount;
out vec4 outColor;
void main() {
  outColor = vec4(vec3(0.03, 0.05, 0.14) * u_amount, u_amount);
}`;

export function createPointsPass({ MercatorCoordinate }) {
  let program = null;
  let duskProgram = null;
  let duskAmount = null;
  let vao = null;
  let vbo = null;
  let capacity = 0;
  let maxPx = 64;
  const uni = {};
  let drawn = 0;

  return {
    init(gl) {
      program = linkProgram(gl, VERT, FRAG);
      duskProgram = linkProgram(gl, DUSK_VERT, DUSK_FRAG);
      duskAmount = gl.getUniformLocation(duskProgram, 'u_amount');
      for (const name of ['u_mvp', 'u_right', 'u_viewport', 'u_maxPx', 'u_reveal']) uni[name] = gl.getUniformLocation(program, name);
      vao = gl.createVertexArray();
      vbo = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      const stride = PARTICLE_FLOATS * 4;
      for (const [name, size, offset] of [['a_pos', 3, 0], ['a_size', 1, 12], ['a_color', 4, 16]]) {
        const loc = gl.getAttribLocation(program, name);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset);
      }
      gl.bindVertexArray(null);
      maxPx = Math.min(256, gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)[1]);
    },

    /**
     * @param {{ main, origin, data, count, bearingDeg, reveal, fresh, dusk }} p
     * `data` is copied to the GPU when `fresh`; `dusk` (0 to 1) darkens the picture before the sparks are drawn.
     */
    draw(gl, { main, origin, data, count, bearingDeg, reveal, fresh, dusk = 0 }) {
      drawn = 0;
      if (!program) return;
      if (dusk > 0.001) {
        gl.useProgram(duskProgram);
        gl.uniform1f(duskAmount, dusk * reveal);
        gl.disable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      if (!count) return;
      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      if (fresh) {
        if (data.byteLength > capacity) {
          capacity = data.byteLength * 2;
          gl.bufferData(gl.ARRAY_BUFFER, capacity, gl.DYNAMIC_DRAW);
        }
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
      }
      const b = (bearingDeg * Math.PI) / 180;
      gl.uniformMatrix4fv(uni.u_mvp, false, modelMatrix(MercatorCoordinate, main, origin));
      gl.uniform3f(uni.u_right, Math.cos(b), -Math.sin(b), 0);
      gl.uniform2f(uni.u_viewport, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.uniform1f(uni.u_maxPx, maxPx);
      gl.uniform1f(uni.u_reveal, reveal);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE); // additive: overlapping sparks glow brighter
      gl.drawArrays(gl.POINTS, 0, count);
      gl.depthMask(true);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(null);
      drawn = count;
    },

    drawn: () => drawn,

    dispose(gl) {
      if (vao) gl.deleteVertexArray(vao);
      if (vbo) gl.deleteBuffer(vbo);
      if (program) gl.deleteProgram(program);
      if (duskProgram) gl.deleteProgram(duskProgram);
    },
  };
}
