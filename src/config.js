// Shared constants for the Exoscape 3D solar-system scene.

// Texture CDNs. Both are GitHub repos mirrored through jsDelivr, which serves
// them with `Access-Control-Allow-Origin: *` — required so WebGL can sample
// them as textures from any origin.
export const TEX = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r155/examples/textures/planets/';
export const PTEX = 'https://cdn.jsdelivr.net/gh/jeromeetienne/threex.planets@3de707594b1178ba32c62199bf29efdf90f59cf0/images/';

// Real Milky Way panorama used as the deep-space backdrop.
export const GALAXY_TEX = PTEX + 'galaxy_starfield.png';

// Pre-processed naked-eye star catalogue (HYG, mag <= 6.0), bundled locally
// because the full catalogue is 34 MB.
export const STARS_URL = new URL('./data/stars.json', import.meta.url).href;

// The sun sits on the planets' orbital plane. In its parked frame every planet
// lies along +X from here; the scene then turns that frame to today's longitude.
export const SUN_POSITION = [-340, 0, 0];

// Overview map only: [orbit radius, planet radius] in scene units. Directions
// are computed, but true distances would leave the inner planets unreadable.
export const SYSTEM_MAP = {
  mercury: [122, 17], venus: [194, 28], earth: [274, 32], mars: [354, 25],
  jupiter: [474, 60], saturn: [612, 43], uranus: [728, 35], neptune: [812, 35], pluto: [884, 14],
};
