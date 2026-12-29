import type { constellation } from './sculptures';

// Static per-instance data. Keep the projection and lighting in sync with
// the Canvas 2D fallback in particleEngine. Only uniforms change on scroll.
const vertex = `#version 300 es
layout(location=0) in vec3 origin;
layout(location=1) in vec3 destination;
layout(location=2) in vec3 portrait;
layout(location=3) in vec4 phase;
layout(location=4) in vec4 style; // tint, diameter, stray, glint
uniform vec4 motion; // morph, journey, sweep, scatter
uniform vec4 rotation; // cos/sin of turn and pitch
uniform vec3 screen; // center, vertical center, scale
uniform vec4 oscillation;
uniform vec2 shimmer;
out vec2 uv;
out float opacity;
void main(){
  float blend = smoothstep(0., .77, motion.x - .23*style.x);
  vec3 p = mix(origin, mix(destination, portrait, motion.y), blend);
  float wave = dot(oscillation.xy, phase.xy);
  float jitter = mix(.014, .12, style.z) + motion.w*style.x;
  p.xy += jitter * vec2(wave, dot(oscillation.zw, phase.xy));
  p.z += motion.z * .45 * wave;
  float depth = dot(p.zx, vec2(rotation.x, -rotation.y));
  vec2 pos = screen.xy + screen.z * vec2(dot(p.xz,rotation.xy), depth*rotation.w - p.y*rotation.z);
  float shine = max(0., dot(shimmer,phase.zw));
  float cube = shine*shine*shine;
  float twinkle = cube*cube*cube*cube;
  float light = style.x*4.1 + depth*2. + 1.1 + p.y - .85*p.x + twinkle*2. + style.z*2.6;
  float tone = clamp(floor(light),0.,8.);
  vec2 extent = vec2(max(1.2, screen.z*style.y*(1. + .25*depth + .13*wave)));
  opacity = mix(.94, .58 + .4*wave, style.z);
  if (style.w > .5) {
    extent = twinkle > .08 ? screen.z*.15*twinkle*vec2(1.,1.5) : vec2(0.);
    tone = 9.;
    opacity = twinkle;
  }
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 pixel = pos + (corner-.5)*extent;
  gl_Position = vec4((pixel/screen.x-1.) * vec2(1.,-1.),0.,1.);
  uv = (corner+vec2(tone,0.))/vec2(10.,1.);
}`;
const fragment = `#version 300 es
precision highp float;
in vec2 uv;
in float opacity;
uniform sampler2D atlas;
out vec4 color;
void main(){ color = texture(atlas,uv)*opacity; }`;

export function beadBatch(canvas: HTMLCanvasElement, atlas: HTMLCanvasElement,
  particles: ReturnType<typeof constellation>, phases: Float32Array, portrait: Float32Array, refresh: () => void) {
  const gl = canvas.getContext('webgl2', { depth: false, stencil: false, antialias: false });
  if (!gl) return;
  // Insert each glint directly after its bead to preserve painter's order.
  const count = particles.reduce((n, p) => n + 1 + Number(p.sparkle), 0);
  const stride = 17;
  const data = new Float32Array(count * stride);
  let offset = 0;
  particles.forEach((p, i) => {
    for (let glint = 0; glint <= Number(p.sparkle); glint++) {
      for (let j = 0; j < 3; j++) data[offset+6+j] = portrait[i*3+j];
      for (let j = 0; j < 4; j++) data[offset+9+j] = phases[i*4+j];
      data[offset+13] = p.tint;
      data[offset+14] = p.size;
      data[offset+15] = Number(p.stray);
      data[offset+16] = glint;
      offset += stride;
    }
  });
  function setup(g: WebGL2RenderingContext) {
    const program = g.createProgram();
    for (const [kind, source] of [[g.VERTEX_SHADER,vertex],[g.FRAGMENT_SHADER,fragment]] as const) {
      const shader = g.createShader(kind)!;
      g.shaderSource(shader,source);
      g.compileShader(shader);
      g.attachShader(program,shader);
      g.deleteShader(shader);
    }
    g.linkProgram(program);
    g.useProgram(program);
    const motion = g.getUniformLocation(program,'motion');
    const rotation = g.getUniformLocation(program,'rotation');
    const screen = g.getUniformLocation(program,'screen');
    const oscillation = g.getUniformLocation(program,'oscillation');
    const shimmer = g.getUniformLocation(program,'shimmer');
    const texture = g.createTexture();
    g.bindTexture(g.TEXTURE_2D,texture);
    g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL,1);
    g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR);
    g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);
    g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,atlas);
    const buffer = g.createBuffer();
    g.bindBuffer(g.ARRAY_BUFFER,buffer);
    let start = 0;
    [3,3,3,4,4].forEach((size, i) => {
      g.enableVertexAttribArray(i);
      g.vertexAttribPointer(i,size,g.FLOAT,false,stride*4,start*4);
      g.vertexAttribDivisor(i,1);
      start += size;
    });
    g.enable(g.BLEND);
    g.blendFunc(g.ONE,g.ONE_MINUS_SRC_ALPHA);
    return { program, motion, rotation, screen, oscillation, shimmer, buffer, texture };
  }
  let resources = setup(gl);
  function lost(event: Event) { event.preventDefault(); }
  function restore() {
    resources = setup(gl!);
    gl!.bufferData(gl!.ARRAY_BUFFER,data,gl!.STATIC_DRAW);
    refresh();
  }
  canvas.addEventListener('webglcontextlost',lost);
  canvas.addEventListener('webglcontextrestored',restore);
  return {
    setShapes(from: Float32Array, to: Float32Array) {
      let index = 0;
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        for (let glint = 0; glint <= Number(p.sparkle); glint++) {
          for (let j = 0; j < 3; j++) {
            data[index+j] = from[i*3+j];
            data[index+3+j] = to[i*3+j];
          }
          index += stride;
        }
      }
      gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
    },
    draw(progress:number, journey:number, sweep:number, scatter:number,
      ct:number, st:number, cp:number, sp:number, cy:number, unit:number, time:number) {
      gl.viewport(0,0,canvas.width,canvas.height);
      gl.uniform4f(resources.motion,progress,journey,sweep,scatter);
      gl.uniform4f(resources.rotation,ct,st,cp,sp);
      gl.uniform3f(resources.screen,canvas.width/2,cy,unit);
      gl.uniform4f(resources.oscillation,Math.cos(time*1.35),Math.sin(time*1.35),-Math.sin(time),Math.cos(time));
      gl.uniform2f(resources.shimmer,-Math.sin(time*2.5),Math.cos(time*2.5));
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,count);
    },
    dispose() {
      canvas.removeEventListener('webglcontextlost',lost);
      canvas.removeEventListener('webglcontextrestored',restore);
      gl.deleteBuffer(resources.buffer);
      gl.deleteTexture(resources.texture);
      gl.deleteProgram(resources.program);
    },
  };
}
