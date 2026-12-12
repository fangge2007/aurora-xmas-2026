import * as T from 'three'

// Reuse the particle buffer's mip chain for light diffusion and ice reflection.
// No CPU pixel reads or retained frame history.
const composite = `
uniform sampler2D frame;
uniform float time,aspect,scale,center,pulse,spread,heart,arrival;
uniform float mip;
varying vec2 screen;
float hash(float p){return fract(sin(p*73.347)*2171.39);}
void main(){
  vec2 uv=screen;
  vec4 base=textureLod(frame,uv,0.);
  vec3 mist=textureLod(frame,uv,mip+2.4).rgb*.39
           +textureLod(frame,uv,mip+4.8).rgb*.32;
  vec3 rgb=base.rgb+mist*vec3(.94,1.08,1.25);
  float lake=.5+center-.548*scale;
  float d=lake-uv.y;
  if(d>0.){
    float row=d*890.;
    float band=hash(floor(row));
    float wave=sin(row*.52+time*1.3+uv.x*28.)*.5+sin(row*.17-time*.94)*.5;
    float radial=length(vec2((uv.x-.5)*aspect,d*4.));
    float swell=sin(radial*92.-pulse*33.)*smoothstep(.0,.3,pulse)*(1.-smoothstep(1.4,2.5,pulse));
    float shift=(wave+2.2*(band-.5)+swell*.45)*(.0015+d*.095);
    vec2 q=vec2(uv.x+shift/aspect,lake+d*2.95+.014*(band-.5)+.005*wave);
    float blur=mip+1.2+min(2.,d*14.);
    vec3 reflected=textureLod(frame,q,blur).rgb*.6+textureLod(frame,q,blur+1.9).rgb*.8;
    float mask=smoothstep(.0,.006,d)*(1.-smoothstep(.015,.195,d));
    rgb+=reflected*mask*(.41+1.25*band*band)*vec3(.62,.83,1.);
  }
  vec2 delta=vec2((uv.x-.5)*aspect,uv.y-.5-center-.532*scale);
  float flare=(1.-smoothstep(.0,.34,spread+heart))*
    (.16+.68*arrival+.63*max(0.,1.-abs(pulse-1.)*6.));
  rgb+=vec3(1.,.73,.39)*flare*exp(-abs(delta.x)*22.-abs(delta.y)*510.);
  // Soft knee preserves blue and gold around bright cores.
  rgb=min(rgb,vec3(.72))+.28*(1.-exp(-max(rgb-.72,vec3(0.))*3.57));
  gl_FragColor=vec4(rgb,max(base.a,max(rgb.r,max(rgb.g,rgb.b))));
}`

// Two translucent folded curtains. The lower edge, vertical rays and
// camera-facing folds move at different speeds to give the sky depth.
const aurora = `
uniform float time,aspect,pulse,spread,heart,arrival,palette;
varying vec3 hue;
void main(){
  float layer=position.z;
  float v=position.y;
  float t=time*.24+layer*9.;
  float x=position.x;
  float k=x*max(.93,aspect)+.36*sin(t*.21);
  float fold=sin(k*4.+t*.41)+.57*sin(k*8.-t*.33)+.28*sin(k*16.+t*.53);
  float base=.53+.087*fold+.084*layer+.11*x;
  float y=base+v*(.31+.06*sin(7.*k+t));
  float screenX=x+v*(x*.13+.03*sin(t*.71))+.04*fold;
  float beam=.78+.15*sin(k*134.+fold*14.+t)+.07*sin(k*316.-t);
  float light=smoothstep(.0,.083,v)*pow(1.-v,2.8)*beam;
  light*=smoothstep(.28,.59,y)*(1.-smoothstep(.78,1.,y));
  light*=.24+.76*smoothstep(.04,.42,abs(screenX));
  float flash=sin(min(1.,pulse/2.5)*3.14159);
  light*=.28+.11*spread+.23*flash+.12*arrival;
  vec3 tint=palette>1.5?vec3(.79,.49,.22):palette>.5?vec3(.52,.24,.94):vec3(.08,.76,.87);
  hue=mix(tint,vec3(.20,.28,.91),min(1.,v*1.7+.58*layer))*light;
  gl_Position=vec4(screenX*2.,y*2.-1.,0.,1.);
}`

export function optics(uniforms, low) {
  const target = new T.WebGLRenderTarget(1, 1, {
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  })
  const stage = new T.Scene()
  const plane = new T.PlaneGeometry(2, 2)
  const mip = { value: 0 }
  const film = new T.ShaderMaterial({
    uniforms: { ...uniforms, frame: { value: target.texture }, mip },
    vertexShader: `varying vec2 screen;void main(){screen=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: composite,
    depthWrite: false,
    depthTest: false,
  })
  const quad = new T.Mesh(plane, film)
  quad.frustumCulled = false
  stage.add(quad)
  const vertices = [],
    indices = []
  const columns = low ? 180 : 360,
    rows = 14
  for (let layer = 0; layer < 2; layer++) {
    for (let i = 0; i <= columns; i++) {
      for (let j = 0; j <= rows; j++) {
        const n = vertices.length / 3
        vertices.push(1.32 * (i / columns - 0.5), j / rows, layer)
        if (i && j)
          indices.push(n - rows - 2, n - 1, n, n - rows - 2, n, n - rows - 1)
      }
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geometry.setIndex(indices)
  const sky = new T.ShaderMaterial({
    uniforms,
    vertexShader: aurora,
    fragmentShader: `varying vec3 hue; void main(){gl_FragColor=vec4(hue,max(hue.r,max(hue.g,hue.b)));}`,
    side: T.DoubleSide,
    transparent: true,
    premultipliedAlpha: true,
    blending: T.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
  })
  sky.forceSinglePass = true
  const curtain = new T.Mesh(geometry, sky)
  curtain.frustumCulled = false
  curtain.renderOrder = 1
  stage.add(curtain)
  return {
    resize(w, h) {
      target.setSize(w, h)
      mip.value = Math.log2(Math.max(0.8, h / 900))
    },
    draw(renderer, world, camera) {
      renderer.setRenderTarget(target)
      renderer.render(world, camera)
      renderer.setRenderTarget(null)
      renderer.render(stage, camera)
    },
    dispose() {
      target.dispose()
      geometry.dispose()
      plane.dispose()
      film.dispose()
      sky.dispose()
    },
  }
}
