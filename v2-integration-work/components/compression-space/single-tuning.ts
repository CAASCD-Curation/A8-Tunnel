export type SingleTuning={denseSpacing:number;ordinarySpacing:number;entranceRings:number;exitRings:number};
export const DEFAULT_SINGLE_TUNING:SingleTuning={denseSpacing:0.8,ordinarySpacing:1,entranceRings:7,exitRings:4};
// Original ordinary-section calibration, independent of saved default counts.
export const ORDINARY_REFERENCE_RINGS=3;
export const SINGLE_LIMITS={
  denseSpacing:{min:0.35,max:2.5,step:0.05},
  ordinarySpacing:{min:0.5,max:3,step:0.05},
  entranceRings:{min:0,max:30,step:1},
  exitRings:{min:0,max:30,step:1},
} as const;
