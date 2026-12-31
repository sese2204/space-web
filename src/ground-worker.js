// Works out the ground of a landing site away from the page. An import map does
// not reach a worker, so nothing here may import three.js.
import { finish, groundSteps } from './ground-shape.js';

onmessage = ({ data: [site, width, sun] }) => {
  const ground = finish(groundSteps(site, width, sun));
  postMessage(ground, Object.values(ground).map((list) => list.buffer));
};
