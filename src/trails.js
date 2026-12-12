import * as T from 'three'

// A second, small draw call for travelling lights and the pinch finale.
// Each sample stores a delay and two random offsets, never a frame history.
const vertexShader = `
uniform float arrival,time,spread,turn,heart,pulse,scale,center,aspect,pixels,palette;
varying vec3 color;
varying float kind;
const float tau=6.283185;
mat2 rotation(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
void main(){
  float tail=position.x;
  float seed=position.y;
  float lane=position.z;
  vec3 cool=palette>1.5?vec3(1.,.52,.16):palette>.5?vec3(.68,.32,1.):vec3(.22,.64,1.);
  vec3 gold=vec3(1.,.61,.20);
  vec3 p;
  float size=1.;
  float alpha=1.;
  kind=0.;
  if(lane<2.){
    float love=smoothstep(0.,1.,heart);
    float disk=smoothstep(.0,1.,spread);
    float phase=fract(time*.142+.48*lane+.24-.175*tail);
    float r=.42-.37*phase;
    float a=turn+phase*tau*2.65+lane*2.;
    p=vec3(r*cos(a),phase-.525,r*sin(a));
    float fade=smoothstep(0.,.08,phase)*(1.-smoothstep(.93,1.,phase));
    float h=(time*.208-.145*tail)*(lane<.5?tau:-tau);
    float s=sin(h);
    vec3 rim=vec3(.40*s*s*s,.025*(13.*cos(h)-5.*cos(2.*h)-2.*cos(3.*h)-cos(4.*h)+2.),.04);
    rim.xz=rotation(turn)*rim.xz;
    p=mix(p,rim*(1.+.028*pow(max(0.,sin(time*3.4)),8.)),love);
    float orbit=time*.79+lane*3.14+turn-tail*1.95;
    float radius=(.69+.10*cos(time*.75+lane))*min(1.,.47*aspect/scale);
    vec3 ring=vec3(radius*cos(orbit),.04*sin(orbit*2.),radius*sin(orbit));
    ring.yz=rotation(-.49-.11*sin(time*.3))*ring.yz;
    ring.xy=rotation(.29)*ring.xy;
    p=mix(p,ring,disk);
    vec3 fuzz=vec3(cos(seed*345.),sin(seed*123.),cos(seed*77.));
    p+=fuzz*(.001+tail*tail*.036)*seed;
    alpha=mix(fade,1.,max(love,disk))*(1.-tail)*(.38+seed*.54);
    alpha*=.45+.55*smoothstep(-.22,.15,p.z);
    size=.75+1.12*seed;
    if(tail<.002){kind=1.;size=35.;alpha*=2.2;}
    color=mix(cool,gold,lane)*alpha;
  }else{
    if(pulse<=0. && lane<6.){gl_Position=vec4(3.,3.,0.,1.);gl_PointSize=1.;color=vec3(0.);return;}
    float other=max(heart,spread);
    float goldAmount=step(.55,fract(seed*63.));
    color=mix(cool,gold,goldAmount);
    if(lane>5.5){
      // Glowing threads woven through the canopy, with a moving bright knot.
      float u=tail;
      float strand=lane-6.;
      float phase=u*tau*3.55+turn-time*.28+.16*strand;
      float r=(.424-.39*u)+.008*sin(phase*3.+strand)+.005*seed;
      p=vec3(cos(phase)*r,u-.534+.012*sin(phase*2.+strand*.21),sin(phase)*r);
      float knot=fract(time*.135+.22-u);
      float shimmer=exp(-13.*knot);
      alpha=(.12+.55*shimmer+.23*arrival)*(.48+.52*seed);
      alpha*=smoothstep(-.05,.15,p.z)*smoothstep(0.,.09,u)*(1.-smoothstep(.84,1.,u));
      alpha*=1.-smoothstep(.0,.32,other);
      color=mix(cool,gold,.34+.25*strand);
      size=1.12+shimmer*.7;
    }else if(lane<3.){
      // Two thin widening ripples on the lake.
      float age=fract(pulse*.784);
      float radius=age*min(1.15,aspect/scale*.75)+.017*seed;
      p=vec3(radius*cos(tau*tail),-.551,radius*sin(tau*tail));
      p.y+=p.z*.205;
      alpha=sin(3.14159*age)*(1.-age)*.86;
      size=.7+seed;
    }else{
      // Delayed ballistic sparks. The apex shifts to the centre for other shapes.
      float side=lane<3.5?0.:(lane<4.5?-1.:1.);
      float room=min(1.,aspect/scale*.54);
      float start=.98+abs(side)*.44+.11*side;
      float age=pulse-start-.175*tail;
      float a=seed*tau;
      float shell=fract(seed*317.);
      float z=fract(seed*41.3)*2.-1.;
      vec3 direction=vec3(vec2(cos(a),sin(a))*sqrt(1.-z*z),z);
      float speed=.22+.20*shell;
      vec3 apex=vec3(side*.60*room,mix(.525,.025,other)-abs(side)*(.22-.39*other),0.);
      if(age<0. && side!=0.){
        // Side comets lift from the central star before they split.
        float lift=clamp(1.+age/.48,0.,1.);
        p=mix(vec3(0.,mix(.525,.025,other),0.),apex,lift);
        p.y+=.11*sin(lift*3.14159);
        p.y+=.013*(seed-.5);
        alpha=lift*(1.-tail)*.043;
        size=1.8;
      }else{
        float t=max(0.,age);
        float reach=speed*(1.-exp(-3.3*t));
        p=apex+direction*reach;
        p.x*=mix(1.,.87,abs(side)*(1.-room));
        p.y=apex.y+direction.y*reach*mix(.52,.78,abs(side))-.35*t*t;
        float life=.61+.31*shell;
        alpha=step(0.,age)*(1.-smoothstep(.2,life,t))*pow(1.-tail,1.6);
        alpha*=.75+.25*cos(57.*t+seed*314.);
        color=mix(mix(gold,cool,step(.61,fract(seed*97.))),vec3(1.,.93,.80),.63*exp(-6.*t));
        size=1.2+seed;
        if(tail<.04){kind=1.;size=10.+seed*6.;alpha*=2.2;}
      }
    }
    color*=alpha;
  }
  float perspective=4./(4.-p.z);
  gl_Position=vec4(2.*p.x*scale*perspective/aspect,2.*(center+p.y*scale*perspective),0.,1.);
  gl_PointSize=max(1.,size*pixels);
}`

export function makeTrails(uniforms, low, fragmentShader) {
  const data = []
  let seed = 71
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let lane = 0; lane < 3; lane++) {
    const n = (low ? 320 : 620) * (lane === 2 ? 2 : 1)
    for (let i = 0; i < n; i++) data.push(i / n, random(), lane)
  }
  for (let lane = 3; lane <= 5; lane++) {
    const n = (low ? 52 : 96) * (lane === 3 ? 1 : 0.72)
    for (let i = 0; i < n; i++) {
      const direction = random()
      for (let j = 0; j < 14; j++) data.push(j / 14, direction, lane)
    }
  }
  for (let lane = 6; lane <= 8; lane++) {
    const n = low ? 640 : 1200
    for (let j = 0; j < n; j++) data.push(j / n, random(), lane)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(data, 3))
  const material = new T.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    premultipliedAlpha: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
  })
  const trails = new T.Points(geometry, material)
  trails.frustumCulled = false
  return trails
}
