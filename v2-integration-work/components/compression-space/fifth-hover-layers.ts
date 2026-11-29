export const FIFTH_HOVER={transitionSeconds:.12,frontOpacity:.15,leaveGraceSeconds:.025} as const;

// Object-fit: cover in UV space. The mesh itself always keeps the exact slot
// dimensions, transform and perspective; only the centred sampling changes.
export function coverUV(imageAspect:number,frameAspect:number):[number,number]{
  return imageAspect>frameAspect?[frameAspect/imageAspect,1]:[1,imageAspect/frameAspect];
}
export function isForegroundFrame(frame:{channelId:string;depthIndex:number},channelId:string,depthIndex:number){
  return frame.channelId===channelId&&frame.depthIndex<depthIndex;
}
