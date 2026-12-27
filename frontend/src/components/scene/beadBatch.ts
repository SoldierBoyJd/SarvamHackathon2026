// Batch the existing bead atlas and glints in painter's order. Each instance
// is a screen-space quad specified by its center, diameter, tone and opacity.
const vertex = `#version 300 es
layout(location=0) in vec3 bead;
layout(location=1) in vec2 style;
uniform float side;
out vec2 uv;
out float opacity;
void main(){
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 extent = bead.zz * (style.x == 9. ? vec2(1.,1.5) : vec2(1.));
  vec2 pixel = bead.xy + (corner-.5)*extent;
  gl_Position = vec4((pixel/side*2.-1.) * vec2(1.,-1.),0.,1.);
  uv = (corner+vec2(style.x,0.))/vec2(10.,1.);
  opacity = style.y;
}`;
const fragment = `#version 300 es
precision highp float;
in vec2 uv;
in float opacity;
uniform sampler2D atlas;
out vec4 color;
void main(){ color = texture(atlas,uv)*opacity; }`;

export function beadBatch(canvas: HTMLCanvasElement, atlas: HTMLCanvasElement, count: number, refresh: () => void) {
  const gl = canvas.getContext('webgl2', { depth: false, stencil: false, antialias: false });
  if (!gl) return;
  const data = new Float32Array((count + Math.ceil(count / 79)) * 5);
  let offset = 0;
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
    const side = g.getUniformLocation(program,'side');
    const texture = g.createTexture();
    g.bindTexture(g.TEXTURE_2D,texture);
    g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL,1);
    g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR);
    g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);
    g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,atlas);
    const buffer = g.createBuffer();
    g.bindBuffer(g.ARRAY_BUFFER,buffer);
    g.bufferData(g.ARRAY_BUFFER,data.byteLength,g.STREAM_DRAW);
    for (let i=0;i<2;i++) {
      g.enableVertexAttribArray(i);
      g.vertexAttribPointer(i,i===0 ? 3 : 2,g.FLOAT,false,20,i*12);
      g.vertexAttribDivisor(i,1);
    }
    g.enable(g.BLEND);
    g.blendFunc(g.ONE,g.ONE_MINUS_SRC_ALPHA);
    return { program, side, buffer, texture };
  }
  let resources = setup(gl);
  function lost(event: Event) { event.preventDefault(); }
  function restore() { resources = setup(gl!); refresh(); }
  canvas.addEventListener('webglcontextlost',lost);
  canvas.addEventListener('webglcontextrestored',restore);
  return {
    push(x:number,y:number,d:number,tone:number,opacity:number) {
      data[offset++]=x; data[offset++]=y; data[offset++]=d;
      data[offset++]=tone; data[offset++]=opacity;
    },
    flush() {
      gl.viewport(0,0,canvas.width,canvas.height);
      gl.uniform1f(resources.side,canvas.width);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bufferSubData(gl.ARRAY_BUFFER,0,data,0,offset);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,offset/5);
      offset=0;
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
