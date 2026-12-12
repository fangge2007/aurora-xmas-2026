import * as T from 'three'
import { optics } from './optics.js'
import { makeTrails } from './trails.js'
import { particles } from './particles'

const vertexShader = `
attribute vec3 destination,tint,info,valentine;
uniform float windX,windY,gust,wash,fromPalette;
uniform float arrival,heart,palette,time,spread,turn,pulse,scale,center,aspect,pixels;
varying vec3 color;
varying float kind;
mat2 rotate2(float angle){
  float c=cos(angle),s=sin(angle);
  return mat2(c,s,-s,c);
}
// Transform the same particles into a tilted, four-armed spiral disk.
vec3 galaxy(float seed){
  float u=clamp(length(destination.xz)-.24,0.,1.);
  float radius=(.018+.83*pow(u,1.09))*min(1.,aspect*.96/scale*.5);
  float arm=floor(seed*4./6.283185)*1.570796;
  float angle=arm+6.6*sqrt(u)+time*.24+.35*sin(.66*time+3.*u)+turn;
  float drift=destination.y*(.15+.09*u)+destination.x*.065;
  if(seed>5.13)drift+=seed*7.;
  vec3 disk=vec3(radius,0.,0.);
  disk.xz=rotate2(angle+drift)*disk.xz;
  disk.y=.035*destination.z+.038*sin(seed*67.)*(1.-u);
  disk.yz=rotate2(-.49-.11*sin(.3*time))*disk.yz;
  disk.xy=rotate2(.29)*disk.xy;
  return disk;
}
vec3 pigment(float slot){
  if(slot>1.5)return vec3(tint.b,tint.g*.79,tint.r*.64);
  if(slot>.5)return vec3(tint.g*.95,tint.r*.83,tint.b);
  return tint;
}
void main(){
  float seed=info.z;
  kind=info.y;
  float size=info.x;
  float light=.79+.21*sin(time*1.9+seed*7.);
  vec3 p=position;
  float glint=0.;
  if(kind>2.5){
    float depth=.3+.7*p.z;
    p.xy=fract(p.xy+vec2(.01*sin(time*.32+seed),-time*.022*depth)+.5)-.5;
    gl_Position=vec4(p.xy*2.08,0.,1.);
    size*=min(1.,.69+aspect*.18);
    light*=depth*(kind>3.5?.85:.72);
  }else{
    if(kind<1.5){
      float altitude=clamp(position.y+.5,0.,1.);
      // The first stars leave the tip. On return, branches light from the foot up.
      float t=smoothstep(0.,.56,spread-.32*(1.-altitude)-.115*seed/6.29);
      float love=smoothstep(0.,1.,heart);
      float arc=4.*t*(1.-t);
      float forming=4.*love*(1.-love);
      float beat=pow(max(0.,sin(time*3.4)),8.);
      p=mix(p,valentine*(1.+.028*beat),love);
      if(forming>0.){
        float a=seed+forming*3.8;
        vec3 loop=vec3(sin(a)*.47,sin(a*2.)*.21,cos(a)*.27);
        p=mix(p,loop,forming*forming*.86);
      }
      p.y+=.004*sin(time+seed);
      p.xz=rotate2(turn+arc*(1.8+altitude*3.2))*p.xz;
      // Keep each path continuous when the user reverses mid-flight.
      // Braid weight depends on the global transition, even when a lower
      // branch's delayed travel parameter is still zero.
      if(spread>0.){
        vec3 end=galaxy(seed);
        end.xz=rotate2(-2.9*(1.-t))*end.xz;
        p=mix(p,end,t);
        // Braid four coherent filaments through the free particles.
        float u=length(destination.xz)-.24;
        float curl=u*9.42+spread*8.+floor(seed*.32)*3.14159+turn;
        float r=(.15+.26*(1.-u))*(1.+.08*destination.y);
        vec3 helix=vec3(r*cos(curl),u-.51+.027*destination.y,r*sin(curl));
        helix.xy=rotate2(.24*sin(spread*6.28))*helix.xy;
        float braid=1.-smoothstep(.02,.31,abs(spread-.5));
        float bind=max(arc*arc*.54,braid*(.18+.81*smoothstep(.06,.38,fract(seed*4.8))));
        p=mix(p,helix,bind);
        p.y+=arc*.034*sin(seed+altitude*5.);
      }
      float front=mix(mix(altitude,length(valentine.xy)*2.,love),length(p)*1.14,t);
      float wave=smoothstep(.0,.12,pulse)*exp(-20.*abs(front-pulse));
      p.xz*=1.+.16*wave*(.5+.5*cos(seed));
      glint=wave+.22*arc+.24*forming;
      glint+=arrival*smoothstep(.42,.97,altitude);
      float shimmer=pow(max(0.,sin(time*2.3+seed*44.)),22.);
      if(kind==1.)size*=.74+.69*shimmer;
      light*=1.+wave*1.45+arrival*.32+arc*.25;
      light*=smoothstep(-.35,.24,p.z)*.90+.29;
      light*=1.-.22*t;
      light*=1.-t*.46*(1.-smoothstep(.025,.22,length(p)));
      size*=1.+wave*.27;
      if(tint.r>tint.b){
        float chase=fract(altitude-time*.17);
        light*=1.+1.8*exp(-60.*chase)*(1.-love)*(1.-t);
      }
    }else{
      p.y+=p.z*.08;
      light*=.64*(1.-smoothstep(.21,.88,length(p.xz)));
    }
    // The pointer stirs a small volume in front of the canopy.
    if(gust>.005 && kind<1.5){
      vec2 gap=p.xy-vec2(windX,windY-center)/scale*(1.-p.z*.25);
      float influence=gust*exp(-38.*dot(gap,gap))*smoothstep(-.45,.16,p.z);
      p.xy+=vec2(-gap.y,gap.x)*influence*.65;
      p.z+=.135*influence;
      light*=1.+1.45*influence;
      glint+=influence*.62;
    }
    float f=4./(4.-p.z);
    p.xy=p.xy*scale*f;
    // Anchor the ground plane at the base independent of perspective.
    if(kind>1.5)p.y+=.556*scale*(f-1.);
    gl_Position=vec4(p.x*2./aspect,(p.y+center)*2.,0.,1.);
    size*=f;
  }
  gl_PointSize=max(1.,size*pixels);
  vec3 hue=tint;
  if(kind<1.5 && tint.b>tint.r){
    float edge=wash*1.48-.22-clamp(.5+p.y+.045*sin(seed),0.,1.);
    hue=mix(pigment(fromPalette),pigment(palette),smoothstep(-.18,.18,edge));
    light*=1.+.85*exp(-55.*abs(edge));
  }
  color=mix(hue,vec3(1.,.81,.46),clamp(glint*.8,0.,1.))*light;
}`
const fragmentShader = `
varying vec3 color;
varying float kind;
void main(){
  vec2 uv=abs(gl_PointCoord*2.-1.);
  float r=length(uv);
  if(r>1.) discard;
  float power=1.-smoothstep(.12,1.,r);
  if(kind==1.||kind==4.){
    power=1.65*exp(-r*r*58.)+.42*exp(-r*4.);
    power+=.32*exp(-min(uv.x,uv.y)*38.)*(1.-r);
  }
  // Keep premultiplied RGB valid even when the compositor unpremultiplies.
  vec3 rgb = min(color * power, vec3(1.));
  gl_FragColor = vec4(rgb, max(rgb.r, max(rgb.g, rgb.b)));
}`

function starTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 512
  const ctx = c.getContext('2d')
  ctx.translate(256, 256)
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 256)
  for (const [stop, alpha] of [
    [0, 1],
    [0.14, 0.55],
    [0.36, 0.15],
    [0.68, 0.035],
    [1, 0],
  ])
    gradient.addColorStop(stop, 'rgba(255,184,82,' + alpha + ')')
  ctx.fillStyle = gradient
  ctx.fillRect(-256, -256, 512, 512)
  for (let j = 0; j < 8; j++) {
    ctx.rotate(Math.PI / 4)
    const l = [95, 168, 92, 238][j % 4]
    ctx.fillStyle = '#ffda8e'
    ctx.beginPath()
    ctx.moveTo(-5, 0)
    ctx.lineTo(0, l)
    ctx.lineTo(5, 0)
    ctx.fill()
  }
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI * i) / 5,
      b = a + Math.PI / 5
    const r = i % 2 ? 34 : 79,
      s = i % 2 ? 79 : 34
    ctx.fillStyle = i % 2 ? '#fffadf' : '#ffd084'
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(r * Math.sin(a), -r * Math.cos(a))
    ctx.lineTo(s * Math.sin(b), -s * Math.cos(b))
    ctx.fill()
  }
  return new T.CanvasTexture(c)
}

export function scene(canvas, low) {
  const context = canvas.getContext('webgl2', {
    alpha: true,
    powerPreference: 'low-power',
  })
  if (!context) throw new Error('WebGL 2 unavailable')
  const renderer = new T.WebGLRenderer({ canvas, context, alpha: true })
  const world = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 10)
  camera.position.z = 2
  const count = low ? 16000 : 34000
  const geometry = new T.BufferGeometry()
  for (const [name, values] of Object.entries(particles(count)))
    geometry.setAttribute(name, new T.Float32BufferAttribute(values, 3))
  const uniforms = {}
  for (const name of [
    'windX',
    'windY',
    'gust',
    'fromPalette',
    'wash',
    'arrival',
    'heart',
    'palette',
    'time',
    'turn',
    'pulse',
    'spread',
    'scale',
    'center',
    'aspect',
    'pixels',
  ])
    uniforms[name] = { value: 0 }
  const lens = optics(uniforms, low)
  const material = new T.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    premultipliedAlpha: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
  })
  const points = new T.Points(geometry, material)
  points.frustumCulled = false
  world.add(points)
  const trails = makeTrails(uniforms, low, fragmentShader)
  trails.renderOrder = 1
  world.add(trails)
  const star = new T.Sprite(
    new T.SpriteMaterial({
      map: starTexture(),
      depthTest: false,
      transparent: true,
    }),
  )
  star.renderOrder = 2
  world.add(star)
  let budget = 1
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      aspect = w / h
    const ratio =
      Math.min(
        devicePixelRatio,
        low ? 1.5 : 2,
        Math.sqrt((low ? 1400000 : 2600000) / (w * h)),
      ) * Math.sqrt(budget)
    renderer.setPixelRatio(ratio)
    renderer.setSize(w, h, false)
    lens.resize(canvas.width, canvas.height)
    const scale = Math.min(aspect <= 1 ? 0.45 : 0.51, aspect * 1.07)
    const center = aspect <= 1 ? -0.016 : -0.027
    uniforms.scale.value = scale
    uniforms.center.value = center
    uniforms.aspect.value = aspect
    uniforms.pixels.value =
      (ratio * Math.max(0.74, Math.min(1.6, h / 860))) /
      Math.sqrt(budget * (count / 34000))
    star.position.y = 2 * (center + scale * 0.532)
  }
  resize()
  return {
    resize,
    reduce() {
      if (budget <= 0.55) return
      budget *= 0.73
      geometry.setDrawRange(0, Math.floor(count * budget))
      resize()
    },
    draw(state) {
      for (const [key, value] of Object.entries(state))
        uniforms[key].value = value
      star.material.opacity = (1 - state.spread) ** 2 * (1 - state.heart) ** 2
      const bloom = Math.exp(-90 * (state.pulse - 1.02) ** 2)
      const diameter =
        0.41 *
        uniforms.scale.value *
        (1 +
          0.56 * state.arrival +
          0.42 * bloom +
          0.035 * Math.sin(state.time * 2))
      star.scale.set(diameter / uniforms.aspect.value, diameter, 1)
      trails.visible = state.time > 0
      lens.draw(renderer, world, camera)
    },
    dispose() {
      lens.dispose()
      trails.geometry.dispose()
      trails.material.dispose()
      geometry.dispose()
      material.dispose()
      star.material.map.dispose()
      star.material.dispose()
      renderer.dispose()
    },
  }
}
