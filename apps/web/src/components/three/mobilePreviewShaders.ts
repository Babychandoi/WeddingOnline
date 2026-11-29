import { createContext } from 'react';
import type { Camera, Object3D, Scene, WebGLRenderer } from 'three';

export type MobileVenuePreviewMode = 'standard' | 'parallelShaders' | 'parallelAvatarAttachments' | 'proceduralScenery';
export const MobileVenuePreviewContext = createContext<false | MobileVenuePreviewMode>(false);

export function preparePreviewShaders(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: Camera,
  object: Object3D,
  onReady: () => void,
) {
  const context = renderer.getContext();
  const parallel = context.getExtension('KHR_parallel_shader_compile');
  if (!parallel || context.isContextLost()) {
    onReady();
    return;
  }

  renderer.compile(object, camera, scene);
  let frame = 0;
  // Poll the live programs so a program disposed during navigation is never queried.
  const revealWhenReady = () => {
    const compiling = !context.isContextLost() && renderer.info.programs?.some(({ program }) =>
      program && !context.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR),
    );
    if (compiling) {
      frame = requestAnimationFrame(revealWhenReady);
      return;
    }
    onReady();
  };
  revealWhenReady();
  return () => cancelAnimationFrame(frame);
}
