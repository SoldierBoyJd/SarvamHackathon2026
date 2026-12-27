// Work in the painting's 1344 × 756 coordinates. The browser crops the
// completed scene, so the light and foliage stay registered at any aspect ratio.
const vertex = `#version 300 es
out vec2 position;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 2.0 : 0.0, gl_VertexID == 2 ? 2.0 : 0.0);
  position = vec2(p.x, 1.0 - p.y) * vec2(1344., 756.);
  gl_Position = vec4(p * 2.0 - 1.0, 0., 1.);
}`;

const fragment = `#version 300 es
precision highp float;
in vec2 position;
uniform sampler2D painting;
uniform float t;
uniform vec2 view;
out vec4 color;

float regionMask(vec2 p, vec2 center, vec2 radius) {
  return 1. - smoothstep(.66, 1., length((p - center) / radius));
}

void main() {
  vec2 p = position;
  // The garden beyond the gate moves more slowly than the porch.
  p -= view * regionMask(p, vec2(413., 388.), vec2(240., 211.)) * .55;
  if (p.x < 690.) {
    float canopy = max(regionMask(p, vec2(320., 40.), vec2(370., 225.)),
                       regionMask(p, vec2(70., 301.), vec2(181., 183.)));
    float shrubs = regionMask(p, vec2(28., 721.), vec2(313., 321.));
    float tree = regionMask(p, vec2(241., 326.), vec2(176., 123.));
    float tips = smoothstep(0., 165., p.y) + smoothstep(270., 620., p.x);
    float breeze = sin(1.67*t - .012*p.x) + .38*sin(2.7*t - .023*p.y);
    float rustle = sin(3.45*t + .065*p.y - .044*p.x);
    float wind = (canopy * (.4 + .65*tips) + shrubs + .36*tree) * (.8 + .3*sin(.85*t));
    p += wind * vec2(2.5*breeze + .69*rustle, 1.7*sin(.017*p.x - 1.6*t) + .58*rustle);
    p += view * (.68*canopy + .9*shrubs);
  }

  // Inverse rotation about the hook. Feather only the surrounding sky,
  // leaving the lantern rigid and the columns and railings stationary.
  vec2 hook = vec2(729., 327.);
  float angle = .078*sin(2.32*t) + .024*sin(1.36*t + .4);
  float c = cos(angle), s = sin(angle);
  vec2 local = mat2(c, -s, s, c) * (p - hook);
  float lamp = (1. - smoothstep(21., 48., abs(local.x))) *
               smoothstep(324., 336., p.y) * (1. - smoothstep(424., 453., p.y));
  p = mix(p, hook + local, lamp);
  vec3 base = texture(painting, p / vec2(1344., 756.)).rgb;
  vec2 glass = local - vec2(0., 62.);
  float d = dot(glass, glass);
  float flame = .89 + .09*sin(3.3*t) + .05*sin(7.1*t) + .035*sin(12.7*t);
  float glow = .61*exp(-d/92.) + .32*exp(-d/1024.) + .17*exp(-d/6500.);
  color = vec4(base + vec3(1., .52, .13) * glow * flame, 1.);
}`;

export function lightCourtyard(canvas: HTMLCanvasElement, image: HTMLImageElement) {
  const gl = canvas.getContext('webgl2', { alpha: false, depth: false, antialias: false });
  if (!gl) return;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return;
  }
  gl.useProgram(program);
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  const clock = gl.getUniformLocation(program, 't');
  const view = gl.getUniformLocation(program, 'view');
  return {
    draw(seconds: number, x: number, y: number) {
      gl.uniform1f(clock, seconds);
      gl.uniform2f(view, x, y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.deleteTexture(texture);
      gl.deleteProgram(program);
    },
  };
}

