# Visual Appearance Calibration — 30 Vehicle Standard

Status: active technical work  
Alpha audit: completed for all 30 registered PNG sprites; per-asset results are recorded in the audit output from `npm run audit:vehicle-alpha`.  
Scope: existing appearance options only. No new cosmetic slots or catalogue expansion in this phase.

## Goals

Bring every currently registered racing vehicle to one consistent visual-quality standard. Each vehicle must be individually calibrated against its actual side-view PNG. A populated configuration is not proof of calibration: the rendered result must be inspected with the existing customization options.

## Per-vehicle recalibration

All 30 vehicles now have their own profile in `apps/client/src/assets/appearanceCalibration.ts` (source-pixel coordinates): wheel centres, tyre and rim radii, glass/keep shapes, spoiler and intake anchors with slope, and, where needed, a dark-pixel ramp and wheel-arch margin. Glass and keep shapes may be filled polygons, two-point trim lines or isolated detail points; the renderer fills, strokes or dots them instead of silently discarding short shapes. It replaces the former `CAR_MASKS`, `ADDITIONAL_*` and `WHEEL_GEOMETRY` tables. Paint is clipped by PNG alpha.

Checked with headless Chromium renders (two combined setups on all 30 cars). Still pending: the full option matrix, on-device check, garage and race display scales, lowered ride height with custom wheels in game. Some dark factory trim keeps its original colour.

## Change already made

The wheel lookup now returns `undefined` for an unknown vehicle ID, invalid image dimensions, non-finite coordinates, out-of-image wheel centres or tyre circles, reversed axle ordering or invalid tyre/rim radii instead of silently inventing generic wheel coordinates. The menu render path falls back to the dressed source image if wheel calibration is absent. Factory-wing metadata is stored per profile and shared by the menu and race renderers. The appearance validator checks registry parity, PNG dimensions, wheel bounds, mask shape topology, anchors and whether each cosmetic option has a renderer path. This is a defensive correctness change, not a claim that the full option matrix has been approved. A manual static source audit in this pass checked all 30 sprite records against the physical, presentation and calibration registries, fetched each PNG header/dimensions, and checked wheel circles, anchors, shape bounds, polygon areas and self-intersections. No remaining static geometry errors were found. This does not replace running `npm run validate:vehicle-appearance` or reviewing the full option matrix on-device.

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

## Non-goals

- No new cosmetic categories, body kits, headlight swaps or extra wheel catalogues.
- No changes to technical vehicle physics in this visual calibration task.
- No career/economy redesign.
- Do not alter source vehicle artwork merely to hide a bad mask; correct the calibration first. Replace an asset only when the source itself is defective and the replacement is approved.

## Definition of done

All 30 vehicles have individually verified masks and geometry; every existing option renders without spill, clipping, floating or incorrect occlusion; representative combined setups pass at all game display scales; automated checks reject missing or invalid calibration; existing save and multiplayer appearance behavior remains compatible.
