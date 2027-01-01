import {
  HalfFloatType,
  Mesh,
  NoBlending,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
  Vector3,
  WebGLRenderTarget,
} from "three";
import { duration, stageAspect } from "../../show/score.js";
import { createSmoke } from "../smoke.js";
import { bloomKernel } from "./bloom.js";
import { noiseTexture, smokeAxes, smokeDrift } from "./noise.js";

const vertexShader = `
  varying vec2 uv0;
  void main() {uv0=uv;gl_Position=vec4(position.xy,0.,1.);}
`;
const reduce = (level) => `
  varying vec2 uv0;
  uniform sampler2D source;
  uniform vec2 offset;
  void main(){
    vec3 b=vec3(0.);
    ${bloomKernel(level)
      .map(
        ([x, y, w]) =>
          `b+=texture2D(source,uv0+offset*vec2(${x.toFixed(7)},${y.toFixed(7)})).rgb*${w.toFixed(9)};`,
      )
      .join("\n")}
    gl_FragColor=vec4(b,1.);
  }
`;
const develop = `
  varying vec2 uv0;
  uniform sampler2D film, b1,b2,b3,b4,b5,b6,grain,plumes;
  uniform float aspect,clock;
  uniform vec3 rightAxis,upAxis;
  vec4 smoothLight(sampler2D src,vec2 p) {
    vec2 d=1./vec2(textureSize(src,0));
    vec2 f=fract(p/d-.5);
    vec2 c=1.-f;
    vec2 w0=c*c*c/6.,w3=f*f*f/6.;
    vec2 left=w0+2./3.-f*f+3.*w3;
    vec2 right=1.-left;
    vec2 lo=p-d*(f+w0/left);
    vec2 hi=p+d*(c+w3/right);
    return mix(
      mix(texture2D(src,lo),texture2D(src,vec2(hi.x,lo.y)),right.x),
      mix(texture2D(src,vec2(lo.x,hi.y)),texture2D(src,hi),right.x),
      right.y
    );
  }
  ${smokeDrift
    .map(
      (drift, layer) => `
  float cloud${layer}(vec3 p) {
    mat2 rot=mat2(1.68,1.14,-1.14,1.68);
    float f=0.0;
    float amp=0.51;
    ${drift
      .map(
        ([x, y, z]) => `{
      vec3 advected=p+vec3(${x}.,${y}.,${z}.)*clock;
      vec2 slices=texture2D(grain,(advected.xy+vec2(37.,17.)*floor(advected.z))/256.).rg;
      f+=mix(slices.r,slices.g,smoothstep(0.,1.,fract(advected.z)))*amp;
      amp*=.545;
      p=vec3(rot*p.xy,p.z*2.03);
    }`,
      )
      .join("\n")}
    return f;
  }`,
    )
    .join("\n")}
  void main(){
    vec2 p=uv0;
    vec3 light=texture2D(film,p).rgb;
    vec3 nearGlow=texture2D(b1,p).rgb*.53+texture2D(b2,p).rgb*.47;
    vec3 middle=smoothLight(b3,p).rgb*.49+smoothLight(b4,p).rgb*.51;
    vec3 wide=smoothLight(b5,p).rgb*.52+smoothLight(b6,p).rgb*.48;
    vec3 field=rightAxis*(p.x-.5)*aspect+upAxis*(p.y-.5);
    field=(field+vec3(${stageAspect * 0.5},.5,0.))*vec3(8.,9.28,8.);
    float w=cloud0(field*.77);
    float n=cloud1(field*2.1+vec3(w*2.55,w*1.55,0.));
    float haze=smoothstep(.31,.88,n*.69+w*.31);
    vec4 plume=smoothLight(plumes,vec2(p.x,1.-p.y));
    float textureGain=.115+.35*haze+.83*haze*haze;
    float fog=dot(wide,vec3(.3,.57,.13));
    vec3 smoke=(wide*.72+vec3(fog)*.28)*textureGain*(.11+1.78*plume.a)/(1.+1.65*fog);
    vec3 residue=(plume.rgb*.103+vec3(.0038,.0044,.0056)*plume.a)*textureGain;
    vec3 radiance=light+.48*nearGlow+.215*middle+.107*wide+smoke*1.65+residue*1.17;
    // Local veiling light competes with the bright cores. Compress dense
    // clusters smoothly, without changing the exposure as the view turns.
    vec3 exposed=1.-exp(-radiance*1.26/(1.+.26*fog));
    vec3 rgb=pow(max(exposed,vec3(0.)),vec3(.59));
    float vignette=1.-.68*dot(p-.5,p-.5);
    vec3 sky=mix(vec3(.024,.024,.047),vec3(.005,.007,.022),p.y);
    rgb+=sky*(1.-rgb);
    rgb*=mix(vignette,1.,smoothstep(.0,.6,length(rgb)));
    float dither=texture2D(grain,gl_FragCoord.xy/256.).r;
    gl_FragColor=vec4(rgb+(dither-.5)/255.,1.);
  }
`;

function pass(fragmentShader, uniforms) {
  const mat = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    blending: NoBlending,
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new Mesh(new PlaneGeometry(2, 2), mat);
  mesh.frustumCulled = false;
  const scene = new Scene();
  scene.add(mesh);
  return scene;
}
export function createLens(renderer) {
  const plumes = createSmoke();
  const hdr =
    renderer.extensions.has("EXT_color_buffer_float") ||
    renderer.extensions.has("EXT_color_buffer_half_float");
  const targets = Array.from(
    { length: 7 },
    (_, level) =>
      new WebGLRenderTarget(1, 1, {
        type: hdr ? HalfFloatType : UnsignedByteType,
        depthBuffer: level === 0,
        stencilBuffer: false,
      }),
  );
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const blur = { source: { value: null }, offset: { value: new Vector2() } };
  const uniforms = {
    rightAxis: { value: new Vector3() },
    upAxis: { value: new Vector3() },
    grain: { value: noiseTexture() },
    plumes: { value: plumes.texture },
    aspect: { value: 1 },
    clock: { value: 0 },
  };
  for (const [i, target] of targets.entries()) {
    uniforms[i ? `b${i}` : "film"] = { value: target.texture };
  }
  const down = [pass(reduce(1), blur), pass(reduce(4), blur)],
    screen = pass(develop, uniforms);
  return {
    smoke: plumes,
    resize(w, h) {
      uniforms.aspect.value = w / h;
      for (const [i, target] of targets.entries()) {
        target.setSize(Math.max(1, w >> i), Math.max(1, h >> i));
      }
    },
    dispose() {
      for (const target of targets) target.dispose();
      for (const pass of [...down, screen]) {
        const [quad] = pass.children;
        quad.geometry.dispose();
        quad.material.dispose();
      }
      uniforms.grain.value.dispose();
      plumes.texture.dispose();
    },
    draw(scene, view, time) {
      renderer.setRenderTarget(targets[0]);
      renderer.render(scene, view);
      for (let i = 1; i < targets.length; i++) {
        const prev = targets[i - 1];
        blur.source.value = prev.texture;
        blur.offset.value.set(1 / prev.width, 1 / prev.height);
        renderer.setRenderTarget(targets[i]);
        renderer.render(down[i < 4 ? 0 : 1], camera);
      }
      smokeAxes(view, uniforms.rightAxis.value, uniforms.upAxis.value);
      uniforms.clock.value = (time % duration) / duration - 0.5;
      renderer.setRenderTarget(null);
      renderer.render(screen, camera);
    },
  };
}
