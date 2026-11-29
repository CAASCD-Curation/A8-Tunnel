// Local V2 test controls. Defaults capture the user's selected panel values.
export type DotTuning = {
  size: number;
  ringSpacing: number;
  dotsPerRing: number;
  radius: number;
  verticalSquash: number;
  horizontalSquash: number;
  nightBrightness: number;
  glowBrightness: number;
  glowSize: number;
};

export const DEFAULT_DOT_TUNING: DotTuning = {
  size: 3,
  ringSpacing: 4.55,
  dotsPerRing: 55,
  radius: 3,
  verticalSquash: -0.23,
  horizontalSquash: -0.85,
  nightBrightness: 0.01,
  glowBrightness: 0.2,
  glowSize: 4,
};

export const DOT_TUNING_LIMITS = {
  size: {min: 0.5, max: 3, step: 0.05},
  ringSpacing: {min: 0.6, max: 7, step: 0.05},
  dotsPerRing: {min: 8, max: 128, step: 1},
  radius: {min: 1.2, max: 4.5, step: 0.05},
  verticalSquash: {min: -2, max: 0.7, step: 0.01},
  horizontalSquash: {min: -2, max: 0.9, step: 0.01},
  nightBrightness: {min: 0, max: 1, step: 0.01},
  glowBrightness: {min: 0, max: 2, step: 0.05},
  glowSize: {min: 1, max: 4, step: 0.05},
} as const;
