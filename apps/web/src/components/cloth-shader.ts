/** Woven polypropylene under raking light, with a twin-needle seam sewn left to right. */
export const VERTEX = `attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;

export const FRAGMENT = `
precision highp float;
uniform vec2 uRes;      // drawing buffer size
uniform float uDpr;
uniform float uTime;
uniform float uSewn;    // 0..1, how far the seam has travelled
uniform float uCalm;    // -1..1, folds start to the right of this
uniform vec2 uLight;
uniform vec3 uSeam;     // height, amplitude, frequency

float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
}
float fold(vec2 p, float asp){
  float m=smoothstep(uCalm-.35,uCalm+.75,2.*p.x/asp);
  vec2 w=p+.22*vec2(noise(p*1.5+uTime*.05),noise(p*1.5+9.-uTime*.04));
  float a=sin(w.x*6.2+w.y*3.4+noise(w*2.2)*3.2);
  float b=sin(w.x*3.1-w.y*5.6+noise(w*1.7+4.)*2.6);
  return (.08+m)*(.052*a+.03*b+.02*noise(w*5.));
}
float seamY(float x){ return uSeam.x+uSeam.y*sin(x*uSeam.z+.4); }

void main(){
  float asp=uRes.x/uRes.y;
  vec2 p=(gl_FragCoord.xy-.5*uRes)/uRes.y;
  float px=uDpr/uRes.y;                       // one CSS pixel

  // cloth folds
  float e=.004;
  float h=fold(p,asp);
  vec2 g=vec2(fold(p+vec2(e,0.),asp)-h,fold(p+vec2(0.,e),asp)-h)/e;

  // seam frame
  float ys=seamY(p.x);
  float sl=(seamY(p.x+.002)-ys)/.002;
  float k=sqrt(1.+sl*sl);
  float head=mix(-.5*asp-.04,.5*asp+.04,uSewn);
  float laid=smoothstep(head+6.*px,head-2.*px,p.x);
  float across=(p.y-ys)/k/px;
  float pull=exp(-abs(across)/15.)*laid;
  float L=21.;

  // flat-tape plain weave
  vec2 q=(p-g*.012)/px/12.;
  vec2 id=floor(q), f=fract(q)-.5;
  float over=step(.5,mod(id.x+id.y,2.));
  vec2 t=mix(f,f.yx,over);
  float edge=sign(t.x)*pow(abs(2.*t.x),4.)*.55;
  float dip=sin(t.y*3.14159)*.3;
  vec2 nw=mix(vec2(edge,dip),vec2(dip,edge),over);
  float gap=smoothstep(.5,.37,abs(t.x));
  float tape=hash(vec2(mix(id.x,id.y,over),over*17.))-.5;

  vec3 n=vec3(-g*1.2+nw*.34,1.);
  n.x+=cos(p.x*k/px/L*6.28318)*pull*.32;      // pucker
  n.y+=sign(across)*pull*.38;
  n=normalize(n);
  vec3 l=normalize(vec3(uLight-p*.55,.62));
  float d=dot(n,l);
  float s=pow(max(dot(n,normalize(l+vec3(0.,0.,1.))),0.),26.);

  vec3 col=mix(vec3(.53,.61,.68),vec3(.965,.975,.98),smoothstep(-.35,.92,d));
  col*=mix(.9,1.,gap)*(1.+tape*.035);
  col+=s*.05;
  col*=1.-pull*.09;

  // two rows of thread
  for(int i=0;i<2;i++){
    float off=i==0?-5.5:5.5;
    float a=(fract(p.x*k/px/L+(i==0?0.:.5))-.5)*L;
    float b=across-off;
    float r=2.5, hl=6.;
    vec2 sh=vec2(a,b)+l.xy*3.2;
    float ds=length(vec2(max(abs(sh.x)-hl,0.),sh.y))-r;
    col*=1.-.38*laid*smoothstep(2.4,-1.,ds);
    float dt=length(vec2(max(abs(a)-hl,0.),b))-r;
    float body=smoothstep(.6,-.5,dt)*laid;
    float z=sqrt(max(1.-b*b/(r*r),0.));
    float ply=.86+.14*sin(a*1.5+b*1.9);
    float lit=.5+.5*max(dot(normalize(vec3(max(abs(a)-hl,0.)*sign(a)/r,b/r,z+.15)),l),0.);
    vec3 thread=vec3(.105,.247,.86)*lit*ply*1.15+pow(z,8.)*.1;
    col=mix(col,thread,body);
  }
  gl_FragColor=vec4(col,1.);
}`;
