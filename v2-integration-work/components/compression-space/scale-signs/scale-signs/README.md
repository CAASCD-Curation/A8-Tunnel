# Single-tunnel scale signs

`KM.png` is an unchanged copy of the supplied 224 × 396 PNG. `MM.svg`,
`M.svg`, and `LY.svg` embed that original image, cover only its letter area
with the original `#fff000` yellow, and typeset the new label. The border,
corner silhouette, transparency, and dimensions all come from the source.

Adjust `SCALE_SIGN_LAYOUT` in `../scale-sign-layout.ts`:

- `height`, `aspect`, `thickness`: fixed world dimensions.
- `installationY`: mounting height.
- `wallInset`: zero puts the attached edge exactly on the side-wall plane.
- `fractions`: positions within the existing dense section. The established
  mounting grid uses `mountRowDivisions: 3`, independently of the dynamic
  archive density, so increasing image count never moves an installed sign.

The order and sides are `MM/right`, `M/left`, `KM/right`, `LY/left`.
The same dense-section origin and shared scroll progress are used. Sign Z
is `progress - absoluteDepth`; image restoration never changes sign size
or moves a sign independently. Orientation is fixed in XY, with no billboard.
Mode changes fade the signs without scaling them. All sign meshes ignore rays.

The dense collage can still partially overlap a sign in screen space while
its pictures move; the signs retain real depth occlusion rather than rendering
through all archive images.
