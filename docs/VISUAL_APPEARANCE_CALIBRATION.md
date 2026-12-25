# Visual Appearance Calibration — 30 Vehicle Standard

Status: active technical work  
Alpha audit: completed for all 30 registered PNG sprites; per-asset results are recorded in the audit output from `npm run audit:vehicle-alpha`.  
Scope: existing appearance options only. No new cosmetic slots or catalogue expansion in this phase.

## Goals

Bring every currently registered racing vehicle to one consistent visual-quality standard. Each vehicle must be individually calibrated against its actual side-view PNG. A populated configuration is not proof of calibration: the rendered result must be inspected with the existing customization options.

## Current implementation audit

The current appearance pipeline is split across:

- `packages/shared/src/career/appearance.ts`: shared cosmetic slots and option catalogue.
- `apps/client/src/assets/appearanceMasks.ts`: paint/window/keep masks and spoiler/hood anchors.
- `apps/client/src/assets/wheelGeometry.ts`: wheel centres and radii.
- `apps/client/src/race/paintCar.ts`: canvas compositing, paint, decals, tint, aero, wheels, lowering and neon.
- `apps/client/src/scenes/AppearanceScene.ts`: appearance preview and purchase UI.
- `apps/client/src/assets/vehicleSprites.ts`: the 30 side-view sprite registrations.

### Confirmed implementation findings

1. Seven vehicles have hand-authored masks in `CAR_MASKS`.
2. The other 23 now have individually keyed glass polygons, keep-colour regions and spoiler/hood anchors in `ADDITIONAL_MASK_GEOMETRY`. All 30 vehicles now derive the repaint silhouette from the PNG alpha channel, suppressing soft-shadow pixels below a configurable near-opaque threshold. The temporary 23 guessed outer paint polygons have been removed from the renderer. The threshold can be previewed per vehicle in the calibration page; glass/keep regions and wheel geometry still require individual visual rework. The default cutoff is 248/255, and the page allows 200–254 to be previewed before changing the production default.
3. Seven vehicles have fixed pixel wheel measurements. The other 23 have per-ID normalized measurements. Their first-pass centres and radii have now been re-aligned against the source sprite previews; these remain pending in-browser verification for tyre edge fit, wheel-arch occlusion and ride-height combinations.
4. Existing visual options are shared across vehicles: paint, finish, wheels, rim colour, tint, ride-height drop, decals, decal colour, neon, spoiler and intake.
5. The renderer uses a shared procedural drawing recipe for wheel styles, spoilers, intakes and decals. Their pixel dimensions and ride-height drop are now normalized against each vehicle’s measured tyre/rim radius, rather than being identical raw pixel values across sprites of very different resolutions. Garage neon is anchored to the measured tyre contact line instead of the bottom edge of the PNG canvas.
6. The previous wheel lookup silently substituted generic coordinates for unknown IDs. That could make an uncalibrated vehicle appear to work while rendering wheels in the wrong place. The current alpha-mask change also invalidates the previous first-pass paint-hull polygons; those guessed contours are no longer used.

## Change already made

The wheel lookup now returns `undefined` for an unknown vehicle ID, invalid image dimensions, non-finite coordinates, out-of-image wheel centres or tyre circles, reversed axle ordering or invalid tyre/rim radii instead of silently inventing generic wheel coordinates. The menu render path falls back to the dressed source image if wheel calibration is absent. This is a defensive correctness change, not a claim that the 30 vehicles are calibrated.

## Unified calibration standard

Every vehicle must have an explicit, reviewable profile for:

- source-asset integrity: alpha channel presence and actual transparency coverage, opaque/soft background detection, visible shadow bounds, and a decision whether the sprite is suitable for the existing alpha-clipped renderer;

- paintable body panels, with glass, lamps, trim, tyres and transparent regions excluded;
- individual glass polygons and tint exclusions;
- keep-colour regions for lamps, grille details, handles, mirrors, badges and trim where visible;
- rear spoiler and bonnet intake anchors;
- rear/front wheel centres, tyre radius and rim radius;
- wheel-arch occlusion and front/rear wheel draw order;
- decal placement region and scale;
- ride-height/drop limits that do not cause clipping or floating;
- visual layer order and any vehicle-specific exceptions.

The profile may use shared helpers and coordinate transforms, but the final geometry must be authored or verified per vehicle. Body-class templates may be used only as an initial draft, never as the accepted final mask.

## Visual calibration viewer

Run the client development server with `npm run dev:client`, then open `http://localhost:5173/appearance-calibration.html`. Select each vehicle and inspect the source-alpha paint mask against the glass, keep-colour, wheel and spoiler/intake overlays. The alpha-cutoff slider previews how aggressively semi-transparent shadow pixels are excluded; the game's default is 248. This page imports the same `getCarMask` and `getWheelGeometry` functions used by the game; it does not maintain a duplicate calibration dataset. Use the browser screenshot when reporting a contour that crosses painted panels, glass, lamps, trim, tyres or the soft ground shadow.

## Acceptance checks per vehicle

For every one of the 30 registered vehicles, inspect:

1. Source PNG integrity: confirm transparent/opaque pixels and identify any baked-in background or ground shadow; record whether the current mask renderer can safely use the asset. Pixel-level alpha audit is complete for all 30 assets (all 8-bit RGBA; transparent coverage 29.51%–48.82%; partially transparent coverage 0.12%–8.45%), but visual edge/shadow suitability still needs review.
2. Stock sprite at native aspect ratio.
3. Every available paint colour and both finishes.
4. Light, medium and dark tint; confirm glass boundaries and no tint spill onto body/lamps.
5. Every wheel design and rim colour; check centres, tyre/rim proportions, clipping and arch alignment.
6. Stock, low and slammed ride heights; check wheel/body relationship and ground clearance.
7. Every decal option and colour; verify it stays on the intended body region and does not cross wheels/windows.
8. Every spoiler and intake option; verify anchors, scale, silhouette and no floating/intersection.
9. Neon placement and appearance.
10. Combined setups, not only one option at a time.
11. Garage preview and racing sprite rendering at the actual display scales used by the game.
12. Save/load and online look sanitization remain unchanged.

A vehicle is complete only when the full supported combination matrix has been reviewed, including representative combinations that exercise layer overlap. Any unsupported combination must fail safely rather than draw malformed geometry.

## Vehicle coverage checklist

All 30 registered IDs must be accounted for. The list below is the expected roster from `vehicleSprites.ts`; this checklist is deliberately marked pending until image-level inspection is complete.

| Vehicle ID | Mask | Wheel geometry | Visual QA |
|---|---|---|---|
| dacia-duster-i-k9k | pending | pending | pending |
| mercedes-w202-c180-m111 | pending | pending | pending |
| bmw-e39-520i-m54b22 | pending | pending | pending |
| toyota-corolla-e120-3zzfe | pending | pending | pending |
| lada-2114-21114 | pending | pending | pending |
| lada-priora-21126 | pending | pending | pending |
| opel-astra-f-c16se | pending | pending | pending |
| mercedes-sls-amg-m159 | pending | pending | pending |
| mercedes-amg-gt43-m256 | pending | pending | pending |
| audi-100-c4-23e-aar | pending | pending | pending |
| bmw-e36-325i-m50b25 | pending | pending | pending |
| chevrolet-camaro-2ss-lt1 | pending | pending | pending |
| dacia-1310-14 | pending | pending | pending |
| mercedes-amg-g63-w463-m177 | pending | pending | pending |
| volkswagen-golf-3-gti-16v-abf | pending | pending | pending |
| honda-civic-ek4-vti-b16a2 | pending | pending | pending |
| lamborghini-huracan-lp610-4 | pending | pending | pending |
| mitsubishi-lancer-evo-viii-4g63 | pending | pending | pending |
| bmw-m5-f90-s63b44t4 | pending | pending | pending |
| renault-megane-3-16-k4m | pending | pending | pending |
| ford-shelby-gt500-2013-trinity | pending | pending | pending |
| nissan-skyline-r34-25gt-turbo-rb25det | pending | pending | pending |
| skoda-octavia-1u-18t-agu | pending | pending | pending |
| volkswagen-passat-b5-18t-aeb | pending | pending | pending |
| audi-rs6-c7-40tfsi-v8 | pending | pending | pending |
| renault-scenic-3-16-k4m | pending | pending | pending |
| subaru-impreza-wrx-gd-ej205 | pending | pending | pending |
| volkswagen-touareg-7l-32-v6 | pending | pending | pending |
| lada-vaz-2106-16 | pending | pending | pending |
| mercedes-s500-w140-m119 | pending | pending | pending |

## Work sequence

1. Pixel-audit all 30 source PNGs. Complete: all are 8-bit RGBA, all contain transparent pixels, and the audit records alpha coverage and bounds. The extended audit also separates soft, medium and near-opaque alpha bands to distinguish soft shadows from the solid vehicle silhouette. All 30 registered PNGs were decoded and sampled at the pixel level. Every sprite contains fully transparent pixels (29.51%–48.82% of the full frame) and partially transparent pixels (0.12%–8.45%). The gray surround visible in previews is therefore not a fully opaque rectangular background. This audit confirms alpha presence and coverage, but does not by itself certify that every semi-transparent edge or shadow is visually clean.
2. Re-align all 23 normalized wheel layouts against their source previews. Complete as a first pass; strict source-bound checks now reject tyre circles that would be clipped by the PNG. In-browser arch fit and suspension QA remain pending.
3. Verify source-alpha paint isolation and all vehicle-specific glass/keep-out traces in-game. Tune a per-asset alpha threshold if needed; refine any window polygon that spills onto painted panels.
4. Verify wheel geometry and wheel-arch occlusion for each sprite.
5. Calibrate decal/aero anchors and per-vehicle scale where required.
6. Add automated structural checks for complete IDs, finite coordinates, positive radii and geometry within each source image. `npm run validate:vehicle-appearance` checks ID coverage, per-vehicle glass/anchor coverage, source-alpha paint mode and tyre-circle bounds against the source PNG dimensions.
7. Run the complete visual matrix and regression checks for garage, race, save/load and online looks.

## Non-goals

- No new cosmetic categories, body kits, headlight swaps or extra wheel catalogues.
- No changes to technical vehicle physics in this visual calibration task.
- No career/economy redesign.
- Do not alter source vehicle artwork merely to hide a bad mask; correct the calibration first. Replace an asset only when the source itself is defective and the replacement is approved.

## Definition of done

All 30 vehicles have individually verified masks and geometry; every existing option renders without spill, clipping, floating or incorrect occlusion; representative combined setups pass at all game display scales; automated checks reject missing or invalid calibration; existing save and multiplayer appearance behavior remains compatible.
