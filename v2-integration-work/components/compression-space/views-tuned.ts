import * as THREE from 'three';
import { events, type RootState } from '@react-three/fiber';
import { SPACE, type Layout } from './model-tuned';

export function createViews() {
  const camera = () => {
    const c = new THREE.PerspectiveCamera(SPACE.fov,1,0.08,4096);
    c.rotation.order = 'YXZ';
    // R3F must not overwrite our half-viewport aspect with the full-canvas one.
    (c as THREE.PerspectiveCamera & { manual: boolean }).manual = true;
    return c;
  };
  const left=camera(), right=camera();
  // Independent observation windows see their own photo walls and the shared
  // centre solid. This avoids showing the other tunnel through an open wall.
  left.layers.enable(1);left.layers.enable(3);left.userData.viewSide=-1;
  right.layers.enable(2);right.layers.enable(3);right.userData.viewSide=1;
  return { left, right };
}
export type Views = ReturnType<typeof createViews>;

export function resizeViews(views: Views, l: Layout, height: number) {
  for (const [side,camera] of [[-1,views.left],[1,views.right]] as const) {
    camera.position.set(side*l.axisOffset,0,0);
    camera.aspect = l.viewWidth/height;
    camera.fov = l.fov;
    camera.far = Math.max(4096, l.farDepth + 192);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
}

export function viewEvents(views: Views) {
  return (state: RootState) => ({
    ...events(state),
    compute(event: {clientX: number; clientY: number}, root: RootState) {
      const rect = root.gl.domElement.getBoundingClientRect();
      root.scene.updateMatrixWorld(true);
      pointerRay(event.clientX,event.clientY,rect,views,root.raycaster,root.pointer);
    },
    filter: (hits: THREE.Intersection[]) => {
      const expanded=hits.find(hit=>hit.object.userData.activeExpandedPhoto)
        ?? hits.find(hit=>hit.object.userData.expandedPhoto);
      const anomaly=hits.find(hit=>hit.object.userData.anomaly);
      // The opening sits behind the wall photos. A nearer photo owns the ray.
      const frontPhoto=hits.find(hit=>hit.object.parent?.userData.caseId);
      if(anomaly&&(!frontPhoto||anomaly.distance<=frontPhoto.distance+.02))return [anomaly];
      return expanded?[expanded]:hits.slice(0,1);
    },
  });
}

// CSS-pixel coordinates of the actual canvas, not device pixels, pane offsets
// or the left-camera projection reused for the right half.
export function pointerRay(clientX:number,clientY:number,
  rect:{left:number;top:number;width:number;height:number},views:Views,
  raycaster:THREE.Raycaster,pointer=new THREE.Vector2()) {
  const x=clientX-rect.left,y=clientY-rect.top,half=rect.width/2;
  const mix=Number(views.left.userData.modeMix)||0;
  const rightWidth=half*(1-mix),leftWidth=half*(1+mix);
  const right=x>=half&&x<half+rightWidth;
  const camera=right?views.right:views.left;
  pointer.set((x-(right?half:0))/(right?rightWidth:leftWidth)*2-1,1-y/rect.height*2);
  camera.updateMatrixWorld();raycaster.layers.set(0);
  raycaster.layers.enable(right?2:1);raycaster.layers.enable(3);
  if(!right && camera.layers.isEnabled(2))raycaster.layers.enable(2);
  raycaster.near=camera.near;raycaster.far=camera.far;
  raycaster.setFromCamera(pointer,camera);
  return camera;
}
