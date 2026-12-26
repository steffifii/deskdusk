/**
 * Polished-metal logo shader (replaces the earlier liquid-logo port, whose fine swirls and grain
 * read as glitter). The tile is treated as a bevelled sheet of polished metal: the mask's red
 * channel carries a blurred height map (edges of the tile and of the cut-out "D" slope away),
 * its normal bends a studio reflection (bright sky, a crisp horizon, lit floor), and one soft
 * sheen sweeps across every few seconds. Everything is tinted with u_tint (coral / violet).
 * Inspired by "liquid-logo" by Alan Ang (collidingScopes), MIT License.
 */
export const VERTEX_SHADER = `
attribute vec2 a_position;
void main() { gl_Position = vec4(a_position, 0.0, 1.0); }
`

export const FRAGMENT_SHADER = `
precision highp float;

uniform vec2 u_resolution;
uniform float u_time;
uniform sampler2D u_logoTexture;
uniform vec3 u_tint;

// smooth value noise, for a slow, gentle wobble in the reflection (never fine detail)
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

// the studio the metal reflects: s runs from top (0) to bottom (1)
float studio(float s) {
  float sky = mix(1.0, 0.72, smoothstep(0.0, 0.42, s));        // bright softbox overhead
  float horizon = smoothstep(0.40, 0.47, s);                    // a crisp dark horizon line
  float floorLight = mix(0.16, 0.62, smoothstep(0.47, 1.05, s)); // the floor brightens towards us
  return mix(sky, floorLight, horizon);
}

void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution;
  uv.y = 1.0 - uv.y; // y runs down, like the mask canvas
  vec4 m = texture2D(u_logoTexture, uv);
  float alpha = smoothstep(0.35, 0.65, m.a);
  if (alpha <= 0.0) discard;

  // bevel: slope of the blurred height map
  float e = 2.0 / u_resolution.x;
  float hx = texture2D(u_logoTexture, uv + vec2(e, 0.0)).r - texture2D(u_logoTexture, uv - vec2(e, 0.0)).r;
  float hy = texture2D(u_logoTexture, uv + vec2(0.0, e)).r - texture2D(u_logoTexture, uv - vec2(0.0, e)).r;
  vec3 n = normalize(vec3(-hx * 3.2, -hy * 3.2, 1.0));

  float t = u_time;
  float wobble = (noise(uv * 2.2 + vec2(t * 0.05, t * 0.03)) - 0.5) * 0.07;
  float s = uv.y * 0.85 + 0.08 + n.y * 0.55 + (uv.x - 0.5) * 0.12 + wobble;
  float lum = studio(s);

  // one soft sheen crossing diagonally every ~7 seconds
  float sweep = fract(t / 7.0) * 2.6 - 0.8;
  float d = (uv.x * 0.8 + uv.y * 0.5) - sweep;
  lum += 0.32 * exp(-d * d * 40.0);

  // a crisp highlight on the bevels facing the light (top left)
  vec3 light = normalize(vec3(-0.45, -0.6, 0.65));
  float spec = pow(max(dot(n, light), 0.0), 24.0) * (1.0 - n.z) * 6.0;
  float shade = (1.0 - n.z) * 0.6 * max(dot(n.xy, vec2(0.5, 0.7)), 0.0); // bevels facing away go darker
  lum = clamp(lum + spec - shade, 0.0, 1.25);

  // map light to the tint: deep shade -> the colour itself -> a near-white highlight
  vec3 deep = u_tint * 0.42;
  vec3 mid = u_tint;
  vec3 shine = mix(u_tint, vec3(1.0), 0.82);
  vec3 col = lum < 0.55 ? mix(deep, mid, lum / 0.55) : mix(mid, shine, clamp((lum - 0.55) / 0.5, 0.0, 1.0));
  gl_FragColor = vec4(col, alpha);
}
`
