// Only the opt-in local V2 uses these controls. Values are world units.
export type Tuning = {
  layers: number; farDepth: number; fov: number;
  wallRowGap: number; horizontalColumnGap: number;
  spaceAspect: number; verticalWallSpacing: number; horizontalWallSpacing: number;
  autoSpeed: number;
};
export const DEFAULT_TUNING: Tuning = {
  layers: 17, farDepth: 55, fov: 80,
  wallRowGap: 0.30, horizontalColumnGap: 0.33,
  spaceAspect: 0.85, verticalWallSpacing: 1.01, horizontalWallSpacing: 1.33,
  autoSpeed: 0.12,
};
export const TUNING_LIMITS = {
  layers: { min: 8, max: 96, step: 1 },
  depth: { min: 32, max: 360, step: 1 },
  fov: { min: 24, max: 80, step: 1 },
  wallRowGap: { min: 0.08, max: 1.2, step: 0.01 },
  horizontalColumnGap: { min: 0.08, max: 1.1, step: 0.01 },
  spaceAspect: { min: 0.7, max: 1.4, step: 0.01 },
  verticalWallSpacing: { min: 0.95, max: 1.8, step: 0.01 },
  horizontalWallSpacing: { min: 0.7, max: 1.8, step: 0.01 },
  autoSpeed: { min: 0.12, max: 3, step: 0.01 },
  nearDepth: -3,
} as const;
