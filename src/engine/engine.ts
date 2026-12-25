import { ios } from '../ios'
import type { Pen, Sheet } from './canvas'
import type { Recipe } from './recipes'

const VERT = `#version 300 es
in vec2 p; out vec2 uv; void main(){ uv=p*.5+.5; gl_Position=vec4(p,0,1); }`

// Shrink to the old sensor size, then colour, vignette and noise.
const GRADE = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D t,st; uniform float dated; uniform vec2 crop,size; uniform float gain,mirror,amount,seed,sat,con,pivot,lift,vig,noise,mono,bleed; uniform int mode;
uniform float cr[5]; uniform float cg[5]; uniform float cb[5];
const vec3 L=vec3(.299,.587,.114);
float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031+seed); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float tri(vec2 p){ return h(p)+h(p+71.)-1.; }
vec3 at(vec2 d){ vec2 u=uv+d/size; u.y=1.-u.y; if(mirror>.5)u.x=1.-u.x; vec3 c=texture(t,(u-.5)*crop+.5).rgb; return c*gain/(1.+c*(gain-1.)); } // brighter or darker, but white stays white
vec3 px(vec2 d){ return (at(d+vec2(-.25))+at(d+vec2(.25,-.25))+at(d+vec2(-.25,.25))+at(d+vec2(.25)))*.25; }
float cv(float c[5],float x){ x=clamp(x,0.,1.)*4.; return x<1.?mix(c[0],c[1],x):x<2.?mix(c[1],c[2],x-1.):x<3.?mix(c[2],c[3],x-2.):mix(c[3],c[4],x-3.); }
void main(){
  vec3 a=px(vec2(0));
  // the date goes in first, so it gets the same grain, colour, bloom and JPEG as the photo
  if(dated>.5){ vec4 d=texture(st,vec2(uv.x,1.-uv.y)); a=mix(a,d.rgb,d.a*.85)+d.rgb*d.a*.15; }
  vec3 plain=a; float y=dot(a,L);
  if(bleed>0.){ vec3 c=vec3(0); for(int i=-3;i<=3;i++) c+=at(vec2(float(i)*bleed/3.-bleed*.8,0)); c/=7.; a=mix(y+c-dot(c,L),a,dated>.5?texture(st,vec2(uv.x,1.-uv.y)).a*.6:0.); }
  a=mix(vec3(y),a,sat); a=(a-pivot)*con+pivot+lift;
  if(mode==1){ vec3 s=vec3(y); vec3 ov=mix(2.*a*s,1.-2.*(1.-a)*(1.-s),step(.5,y)); a=ov*.8+a*.2; }
  if(mode==2) a=vec3(pow(clamp((y-.2)/.52,0.,1.),1.1));
  a=vec3(cv(cr,a.r),cv(cg,a.g),cv(cb,a.b));
  vec2 q=uv*2.-1.; a*=1.-vig*pow(clamp(dot(q,q)*.5,0.,1.),1.3);
  a=mix(plain,a,amount);
  // grain keeps the same apparent size whatever the sensor width
  vec2 g=floor(uv*size*min(1.,600./min(size.x,size.y)));
  vec3 n=vec3(tri(g),tri(g+17.),tri(g+41.)); if(mono>.5)n=n.rrr;
  o=vec4(clamp(a+n*noise*2.4*(1.15-dot(clamp(a,0.,1.),L)),0.,1.),1);
}`

// One row of light: how much of each column of the sensor is blown out. A lamp leaves a line. Anything wide, like a window, does not, and nor does a scene in daylight.
const SMEAR = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D t; uniform vec2 crop; uniform float mirror;
vec4 column(float x){
  vec4 sum=vec4(0);
  for(int i=0;i<192;i++){
    vec2 u=vec2(x+(float(i&1)-.5)/640.,(float(i)+.5)/192.); if(mirror>.5)u.x=1.-u.x;
    vec3 a=texture(t,(u-.5)*crop+.5).rgb; sum+=vec4(a,1)*smoothstep(.93,.99,dot(a,vec3(.299,.587,.114)));
  }
  return sum;
}
void main(){
  float day=0.; for(int i=0;i<96;i++) day+=dot(texture(t,(vec2(float(i%12)+.5,float(i/12)+.5)/vec2(12,8)-.5)*crop+.5).rgb,vec3(.299,.587,.114))/96.;
  vec4 here=column(uv.x); float hit=here.a/192.,beside=max(column(uv.x-.065).a,column(uv.x+.065).a)/192.;
  vec3 tint=mix(vec3(1),here.rgb/max(here.a,.001),.6)*vec3(.97,.92,1);
  o=vec4(tint*pow(min(1.,hit*10.),2.)*(1.-smoothstep(.15,.4,hit))*(1.-smoothstep(.3,.8,beside/max(hit,.001)))*(1.-smoothstep(.24,.4,day)),1);
}`

const BRIGHT = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D t; uniform float thr; uniform vec3 tint; uniform vec2 px;
void main(){ vec3 a=vec3(0); for(int x=0;x<4;x++)for(int y=0;y<4;y++) a+=max((texture(t,uv+(vec2(x,y)-1.5)/4.*px).rgb-thr)/(1.-thr),0.); o=vec4(a/16.*tint,1); }`

const BLUR = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D t; uniform vec2 dir; uniform float sigma;
void main(){ vec3 a=vec3(0); float w=0.; for(int i=-10;i<=10;i++){ float f=float(i),k=exp(-f*f/(2.*sigma*sigma)); a+=texture(t,uv+dir*f).rgb*k; w+=k; } o=vec4(a/w,1); }`

const FINISH = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D t,b,s; uniform vec2 size,fringe; uniform float sharp,bloom,scan,smear;
vec3 at(vec2 u){ vec3 c=texture(t,u).rgb; if(fringe.x>0.){ c.r=texture(t,u-fringe).r; c.b=texture(t,u+fringe).b; } return c; }
void main(){
  vec3 a=at(uv);
  if(sharp>0.){ vec2 r=1.2*max(min(size.x,size.y)/480.,1.)/size; vec3 n=(at(uv+vec2(r.x,0))+at(uv-vec2(r.x,0))+at(uv+vec2(0,r.y))+at(uv-vec2(0,r.y)))*.25; a=clamp(a+(a-n)*sharp,0.,1.); }
  if(bloom>0.) a=1.-(1.-a)*(1.-clamp(texture(b,uv).rgb*bloom,0.,1.));
  if(smear>0.) a=1.-(1.-a)*(1.-texture(s,vec2(uv.x,.5)).rgb*smear);
  if(scan>0.&&mod(floor(uv.y*min(size.y,size.x>size.y?480.:640.)),2.)<1.) a*=1.-scan;
  o=vec4(a,1);
}`

export type Source = HTMLVideoElement | HTMLImageElement | ImageBitmap | HTMLCanvasElement | OffscreenCanvas
type Program = { p: WebGLProgram; u: (name: string) => WebGLUniformLocation | null }
type Target = { fbo: WebGLFramebuffer; tex: WebGLTexture }

const MAX = 1920

export type DrawOptions = { /** Brightness in stops */ ev?: number; /** Crop into the middle */ zoom?: number; /** Long side over short side. 4/3 unless told otherwise */ ratio?: number; mirror?: boolean; /** 0 to 1 */ strength?: number; /** Limits the short side, for previews */ maxWidth?: number; /** From stampLayer() */ stamp?: Sheet | null }

/** Renders any source through a recipe into a 2D canvas, cropped to `ratio`, or its inverse if the source is tall. */
export class Engine {
  private canvas = Object.assign(document.createElement('canvas'), { width: MAX, height: MAX })
  private gl: WebGL2RenderingContext
  private grade: Program
  private bright: Program
  private smear: Program
  private streak: Target
  private blur: Program
  private finish: Program
  private cam: WebGLTexture
  private tallBloom: [Target, Target]
  private wideBloom: [Target, Target]
  private targets = new Map<string, Target>()

  constructor() {
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false })
    if (!gl) throw new Error('This phone does not support WebGL2')
    this.gl = gl
    this.grade = this.program(GRADE)
    this.bright = this.program(BRIGHT)
    this.smear = this.program(SMEAR)
    this.blur = this.program(BLUR)
    this.finish = this.program(FINISH)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    this.cam = this.texture()
    this.streak = this.target(320, 1)
    this.tallBloom = [this.target(120, 160), this.target(120, 160)]
    this.wideBloom = [this.target(160, 120), this.target(160, 120)]
  }

  get lost() { return this.gl.isContextLost() }

  /** Upload a frame. Call once, then draw it through as many recipes as needed. */
  load(src: Source) {
    const { gl } = this
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.cam)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src)
  }

  /** Draw the loaded frame. */
  draw(out: Pen, r: Recipe, srcW: number, srcH: number, { mirror = false, strength = 1, maxWidth = MAX, stamp = null, ratio = 4 / 3, zoom = 1, ev = 0 }: DrawOptions = {}) {
    const { gl } = this, long = Math.round((Math.min(maxWidth, r.width) * 4) / 3), short = Math.round(long / ratio), wide = srcW > srcH
    const w = wide ? long : short, h = wide ? short : long, bw = wide ? 160 : 120, bh = wide ? 120 : 160
    const ar = srcW / srcH, want = wide ? ratio : 1 / ratio
    const g = this.use(this.grade, this.sized(w, h).fbo, w, h, this.cam)
    const crop = [Math.min(1, want / ar) / zoom, Math.min(1, ar / want) / zoom] as const
    gl.uniform2f(g('crop'), ...crop)
    gl.uniform2f(g('size'), w, h)
    gl.uniform1i(g('mode'), r.mode ?? 0)
    if (stamp) this.loadStamp(stamp)
    gl.uniform1i(g('st'), 2)
    const f: Record<string, number> = {
      dated: +!!stamp, gain: 2 ** ev,
      mirror: +mirror, amount: strength, seed: Math.random(), sat: r.sat, con: r.contrast, pivot: r.pivot, lift: r.lift,
      vig: r.vignette ?? 0, noise: r.noise * strength, mono: +!!r.monoNoise, bleed: (r.colourBleed ?? 0) * strength,
    }
    for (const k in f) gl.uniform1f(g(k), f[k])
    gl.uniform1fv(g('cr'), r.curve[0]); gl.uniform1fv(g('cg'), r.curve[1]); gl.uniform1fv(g('cb'), r.curve[2])
    this.tri()

    const mid = this.sized(w, h).tex
    if (r.bloom) {
      const [A, B] = wide ? this.wideBloom : this.tallBloom, b = this.use(this.bright, A.fbo, bw, bh, mid)
      gl.uniform2f(b('px'), 1 / bw, 1 / bh)
      gl.uniform1f(b('thr'), r.bloom.threshold); gl.uniform3f(b('tint'), ...r.bloom.tint); this.tri()
      for (const [to, from, x, y] of [[B, A, 1 / bw, 0], [A, B, 0, 1 / bh]] as const) {
        const u = this.use(this.blur, to.fbo, bw, bh, from.tex)
        gl.uniform2f(u('dir'), x, y); gl.uniform1f(u('sigma'), r.bloom.radius * 120); this.tri()
      }
    }
    if (r.smear) {
      const s = this.use(this.smear, this.streak.fbo, 320, 1, this.cam)
      gl.uniform2f(s('crop'), ...crop); gl.uniform1f(s('mirror'), +mirror); this.tri()
    }
    // Safari copies the whole canvas out to draw from it, so there keep it no bigger than the picture.
    if (ios && (this.canvas.width !== w || this.canvas.height !== h)) Object.assign(this.canvas, { width: w, height: h })
    const e = this.use(this.finish, null, w, h, mid)
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, (wide ? this.wideBloom : this.tallBloom)[0].tex)
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.streak.tex); gl.activeTexture(gl.TEXTURE0)
    gl.uniform1i(e('b'), 1); gl.uniform1i(e('s'), 3)
    gl.uniform1f(e('smear'), (r.smear ?? 0) * strength)
    gl.uniform2f(e('size'), w, h)
    const apart = (r.fringe ?? 0) * strength * Math.min(w, h) * 0.707 // slanted, so it shows whichever way up the phone is
    gl.uniform2f(e('fringe'), apart / w, apart / h)
    gl.uniform1f(e('sharp'), (r.sharpen ?? 0) * strength); gl.uniform1f(e('bloom'), (r.bloom?.amount ?? 0) * strength); gl.uniform1f(e('scan'), (r.scanlines ?? 0) * strength)
    this.tri()
    out.drawImage(this.canvas, 0, this.canvas.height - h, w, h, 0, 0, out.canvas.width, out.canvas.height)
  }

  private stamp?: { tex: WebGLTexture; from: Sheet }
  private loadStamp(from: Sheet) {
    const { gl } = this
    gl.activeTexture(gl.TEXTURE2)
    if (this.stamp?.from !== from) {
      this.stamp ??= { tex: this.texture(), from }
      this.stamp.from = from
      gl.bindTexture(gl.TEXTURE_2D, this.stamp.tex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, from)
      gl.generateMipmap(gl.TEXTURE_2D)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    } else gl.bindTexture(gl.TEXTURE_2D, this.stamp.tex)
    gl.activeTexture(gl.TEXTURE0)
  }

  private tri() { this.gl.drawArrays(this.gl.TRIANGLES, 0, 3) }

  private use(prog: Program, fbo: WebGLFramebuffer | null, w: number, h: number, tex: WebGLTexture) {
    const { gl } = this
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.viewport(0, 0, w, h)
    gl.useProgram(prog.p)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    return prog.u
  }

  private sized(w: number, h: number) {
    const key = `${w}x${h}`
    let t = this.targets.get(key)
    if (t) this.targets.delete(key)
    else {
      // Each quality level needs its own size. Keep the last few, free the rest.
      if (this.targets.size > 5) {
        const [old, x] = this.targets.entries().next().value!
        this.gl.deleteFramebuffer(x.fbo); this.gl.deleteTexture(x.tex); this.targets.delete(old)
      }
      t = this.target(w, h)
    }
    this.targets.set(key, t)
    return t
  }

  private texture() {
    const { gl } = this, t = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, t)
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR)
    return t
  }

  private target(w: number, h: number): Target {
    const { gl } = this, tex = this.texture(), fbo = gl.createFramebuffer()!
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    return { fbo, tex }
  }

  private program(frag: string): Program {
    const { gl } = this, p = gl.createProgram()!
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]] as const) {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src); gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader failed')
      gl.attachShader(p, s)
    }
    gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link failed')
    const seen = new Map<string, WebGLUniformLocation | null>()
    return { p, u: n => { if (!seen.has(n)) seen.set(n, gl.getUniformLocation(p, n)); return seen.get(n)! } }
  }
}

let shared: Engine | undefined
/** One engine for the whole app. Android can drop the graphics context in the background, so remake it if so. */
export const getEngine = () => (shared && !shared.lost ? shared : (shared = new Engine()))
