/**
 * Polished-metal logo shader: a smooth top-to-bottom metal gradient in the brand tint, a soft even
 * bevel around the tile and the cut-out "D" (from a blurred height map in the mask's red channel),
 * and a quick glint every 3 s. Deliberately no fine swirls, grain or horizon bands: those read as glitter.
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

void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution;
  uv.y = 1.0 - uv.y; // y runs down, like the mask canvas
  vec4 m = texture2D(u_logoTexture, uv);
  float alpha = m.a; // keep the mask's own anti-aliased edge
  if (alpha <= 0.002) discard;

  // brushed-smooth metal: light at the top, the colour through the middle, a little deeper at the foot
  float lum = mix(0.92, 0.42, smoothstep(0.0, 1.0, uv.y));
  lum += 0.06 * (1.0 - smoothstep(0.0, 0.35, abs(uv.x - 0.3))); // a soft vertical gleam

  // a clean engraved edge: the metal deepens slightly where it meets the D and the tile's rim,
  // so the white letter reads crisply against it (m.r is the blurred height: 1 in open metal)
  lum -= (1.0 - smoothstep(0.55, 1.0, m.r)) * 0.22;

  // a quick metallic glint: sweeps across in 0.85 s with an eased start and stop, then rests,
  // repeating every 3 s; a sharp bright core inside a soft halo reads as polished gloss
  float tt = mod(u_time, 3.0);
  float prog = clamp(tt / 0.85, 0.0, 1.0);
  prog = prog * prog * (3.0 - 2.0 * prog);
  float sweep = mix(-0.2, 1.45, prog); // edge to edge of the tile
  float d = (uv.x * 0.75 + uv.y * 0.5) - sweep;
  lum += 0.42 * exp(-d * d * 140.0) + 0.16 * exp(-d * d * 16.0);

  vec3 deep = u_tint * 0.62;
  vec3 shine = mix(u_tint, vec3(1.0), 0.72);
  vec3 col = lum < 0.6 ? mix(deep, u_tint, lum / 0.6) : mix(u_tint, shine, clamp((lum - 0.6) / 0.45, 0.0, 1.0));
  gl_FragColor = vec4(col, alpha);
}
`
