import {DENSE_ZONE,denseSection} from './single-density';
import type {Layout} from './model-tuned';
import {JOURNEY_FRACTIONS} from './journey-order';

// World units, fixed in both travel directions. Fractions refer to the current
// dense section; these never change its length or the archive row layout.
export const SCALE_SIGN_LAYOUT={
  height:1.15,
  installationY:1.32,
  wallInset:0,
  thickness:0.018,
  mountRowDivisions:3,
  fractions:JOURNEY_FRACTIONS,
} as const;
export const SCALE_SIGNS=[
  {scaleId:'MM',side:1,aspect:1260/1501,asset:new URL('./scale-signs/MM-new.jpg',import.meta.url).href},
  {scaleId:'M',side:-1,aspect:1297/1532,asset:new URL('./scale-signs/M-catalogue.png',import.meta.url).href},
  {scaleId:'KM',side:1,aspect:1297/1532,asset:new URL('./scale-signs/KM-catalogue.png',import.meta.url).href},
  {scaleId:'LY',side:-1,aspect:1239/1489,asset:new URL('./scale-signs/LY-catalogue.png',import.meta.url).href},
] as const;

export function scaleSignSize(index:number){
  const aspect=SCALE_SIGNS[index].aspect,max=SCALE_SIGN_LAYOUT.height;
  return {width:max*Math.min(aspect,1),height:max*Math.min(1,1/aspect)};
}

export function scaleSignPose(index:number,progress:number,origin:number,l:Layout){
  const config=SCALE_SIGN_LAYOUT;
  const section=denseSection(origin,l),start=section.denseStart;
  // Retain the established structural mounting grid even if image density or
  // local restoration changes. Signs never follow the animated picture rows.
  // Each marker precedes its own category rather than an arbitrary row.
  const absoluteDepth=start+config.fractions[index]*(section.denseEnd-start)-section.step*.03;
  return {
    absoluteDepth,
    x:SCALE_SIGNS[index].side*(l.wallX-config.wallInset-scaleSignSize(index).width/2),
    y:config.installationY,
    z:progress-absoluteDepth,
  };
}
