// Small WebGL helpers shared by the passes of the models layer. Browser only.

export function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(`shader: ${gl.getShaderInfoLog(sh)}`);
  return sh;
}

/** A linked program from a vertex and a fragment shader source. */
export function linkProgram(gl, vertexSrc, fragmentSrc) {
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vertexSrc));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, fragmentSrc));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`program: ${gl.getProgramInfoLog(program)}`);
  return program;
}

/**
 * main (64-bit, column major) x model(origin) -> 32-bit matrix.
 * The model matrix is built on the CPU in 64-bit floats, so the GPU only ever sees small numbers (no jitter at street level).
 * Model space: x east, y north, z up, in metres, around origin { lon, lat, alt? }.
 */
export function modelMatrix(MercatorCoordinate, main, origin) {
  const c = MercatorCoordinate.fromLngLat({ lng: origin.lon, lat: origin.lat }, origin.alt ?? 0);
  const k = c.meterInMercatorCoordinateUnits();
  // mercator y runs south
  const m = [k, 0, 0, 0, 0, -k, 0, 0, 0, 0, k, 0, c.x, c.y, c.z, 1];
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let i = 0; i < 4; i++) sum += main[i * 4 + row] * m[col * 4 + i];
      out[col * 4 + row] = sum;
    }
  }
  return out;
}
