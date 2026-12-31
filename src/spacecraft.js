import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export async function spacecraft(name, signal) {
  const response = await fetch('./media/' + name + '.glb', { signal });
  if (!response.ok) throw Error('Missing spacecraft model');
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const { scene, animations } = await loader.parseAsync(await response.arrayBuffer(), '');
  if (signal.aborted) {
    scene.traverse((obj) => {
      obj.geometry?.dispose();
      obj.material?.dispose();
      for (const value of Object.values(obj.material || {})) if (value?.isTexture) value.dispose();
    });
    signal.throwIfAborted();
  }
  scene.animations = animations;
  return scene;
}
