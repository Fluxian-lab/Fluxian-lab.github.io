precision highp float;
varying vec2 uv;
uniform vec2 plane;
uniform vec2 maskRatio;
uniform float time;
uniform float cold;
uniform float turbulence;
uniform float fluidity;

vec3 palette(float h) {
  vec3 warm, ice;
  if (h < 0.25) {
    warm = vec3(196.,107.,63.);
    ice = vec3(163.,182.,197.);
  } else if (h < 0.5) {
    warm = vec3(127.,63.,43.);
    ice = vec3(111.,145.,173.);
  } else if (h < 0.75) {
    warm = vec3(61.,33.,25.);
    ice = vec3(82.,106.,125.);
  } else {
    warm = vec3(20.,17.,14.);
    ice = vec3(40.,52.,64.);
  }
  return mix(warm, ice, cold) / 255.;
}

float hash(vec3 point) {
  vec3 q = fract(point * 0.1031);
  q += dot(q, q.zyx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float noiseCell(vec2 p, float scale, float seed) {
  vec2 cell = floor(p / scale);
  vec2 w = 0.5 - 0.5 * cos(fract(p / scale) * 3.14159265);
  float a = hash(vec3(cell, seed));
  float b = hash(vec3(cell + vec2(1.,0.), seed));
  float c = hash(vec3(cell + vec2(0.,1.), seed));
  float d = hash(vec3(cell + vec2(1.), seed));
  return mix(mix(a,b,w.x), mix(c,d,w.x), w.y);
}

float peaksAt(vec2 p, float seed) {
  float a = noiseCell(p, 40., seed);
  float b = noiseCell(p + vec2(20.), 40., seed + 0.1);
  float c = noiseCell(p + vec2(-20.,20.), 40., seed + 0.2);
  float d = noiseCell(p + vec2(20.,-20.), 40., seed + 0.3);
  float e = noiseCell(p - vec2(20.), 40., seed + 0.4);
  return (2. * a + 1.5 * b + 1.25 * c + 1.125 * d + e) / 7.;
}

void main() {
  // The CSS ellipse is fully transparent up to 76%. Keep a small
  // guard band for filtering and skip all 13 noise samples behind it.
  vec2 center = (uv - 0.5) * maskRatio;
  gl_FragColor = vec4(0.);
  if (dot(center, center) < 0.75 * 0.75) return;

  vec2 p = uv * plane;
  p.x += sin(-p.y * 0.046 + p.x * 0.017 + time * 1.55) * 9. * turbulence;
  vec2 offset = vec2(time, 0.);
  vec2 flow = vec2(0., -time * 0.5);
  float bendA = noiseCell(p + offset, 60., 10.) * 50. * turbulence;
  float bendB = noiseCell(p - offset, 120., 15.) * 100. * turbulence;
  float a = peaksAt(p + bendA + flow, 1.);
  float b = peaksAt(p + bendB - flow, 0.);
  float height = -fluidity * log2(exp2(-a / fluidity) + exp2(-b / fluidity));
  float band = (0.34 - abs((height - 0.4) * 2.)) * 5.;
  if (band <= 0.) return;
  float light = clamp(band - noiseCell(p + flow, 60., 12.) * 1.22, 0., 1.);
  float waveA = sin(-p.y * 0.052 + p.x * 0.018 - time * 1.8);
  float waveB = sin(-p.y * 0.031 - p.x * 0.026 + time * 1.15);
  float pulse = smoothstep(0.48, 0.98, 0.5 + 0.5 * max(waveA, waveB));
  vec3 color = palette(0.5 + (a-b) * 0.8 + (pulse-0.5) * 0.12);
  color *= pow(light, 2.05) * 2.28 * mix(0.62, 1.78, pulse);
  float intensity = clamp(max(color.r, max(color.g, color.b)), 0., 1.);
  float veil = smoothstep(0.18, 0.78, intensity);
  float alpha = veil * intensity * 0.74;
  // Composite the soft field at its own resolution. Keeping the ellipse
  // and palette here avoids two full-viewport CSS filters on every update.
  vec3 rgb = min(color * veil, vec3(1.)) * alpha;
  float luma = dot(rgb, vec3(0.213,0.715,0.072));
  rgb = mix(vec3(luma), rgb, mix(0.738, 0.56, cold));
  rgb = clamp((rgb - 0.5) * mix(1.24, 0.9, cold) + 0.5, 0., 1.) * mix(0.92, 1., cold);
  rgb = ((rgb - 0.5) * mix(1.32, 0.86, cold) + 0.5) * mix(0.78, 1., cold);
  float radius = length(center);
  float rim = 0.08 * clamp((radius - 0.76) / 0.14, 0., 1.)
            + 0.92 * clamp((radius - 0.90) / 0.10, 0., 1.);
  float edge = clamp(min(uv.x / 0.11, (1. - uv.x) / 0.08), 0., 1.);
  gl_FragColor = vec4(rgb, alpha * alpha * rim * edge * mix(0.89, 0.324, cold));
}
