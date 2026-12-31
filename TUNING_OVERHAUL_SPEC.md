# Rothmans Racing — Tuning Overhaul Specification

**Status:** Stage 1 audit and architecture proposal  
**Branch:** `feature/drag-racing-scene-input`  
**Scope:** Technical vehicle construction, tuning, simulation, condition, persistence and diagnostics.  
**Out of scope:** Career progression, tournaments, rewards, prices/economy balancing and new cosmetic options.

> This document records the implementation observed in the repository at the audit commit. Proposed architecture is intentionally separated from current behaviour. Do not treat a proposed schema or equation as already implemented.

## 1. Goals and non-negotiable rules

1. A fitted component must have a defined physical role, measurable specifications, fitment constraints and downstream effects.
2. Simulation must consume the resolved build, not UI labels or arbitrary rating bonuses.
3. Dependencies are evaluated as a system. Effects are not assumed to be linear or additive where the physics is nonlinear.
4. Manufacturer specifications must be traceable to a source. Unknown values are explicitly marked as estimates/model parameters; they must never be presented as verified product specifications.
5. Invalid or unsafe combinations are either rejected or produce a clearly modelled limiting condition. Silently clipping an impossible build is not acceptable except at an explicit safety/control boundary.
6. Existing player builds and saves must survive schema evolution through versioned migrations.
7. The same canonical build must be used by garage preview, dyno, drag simulation, save/load and network race serialization.
8. Every stage requires automated regression tests. No broad rewrite should land without a passing baseline and staged migration.

## 2. Audit baseline (observed implementation)

### 2.1 Current component catalogue

The current `ENGINE_PART_CATALOG` contains **27 definitions** across 14 categories:

| Existing category | Count | Current examples |
|---|---:|---|
| Induction | 7 | Garrett-style turbo, factory turbo stages, turbo conversion kits, Roots and centrifugal superchargers |
| Nitrous | 3 | 50 / 100 / 150 shots |
| Fuel system | 1 | 750 cc/min injector set |
| Intercooler | 1 | front-mount intercooler |
| Intake | 1 | cold-air intake |
| Exhaust | 1 | sport exhaust |
| Camshaft | 1 | Stage 2 camshaft |
| Cylinder head | 1 | ported 4-valve head |
| Bottom end | 2 | forged bottom end, race internals |
| Flywheel | 1 | light flywheel |
| Clutch | 2 | sport and twin-plate clutch |
| Gearbox | 2 | short shifter and sequential gearbox |
| Tyres | 2 | sport and drag tyres |
| Weight | 2 | weight stages |

This is a prototype catalogue, not yet the planned 129–177 component ecosystem. Several entries use generic `Rothmans Parts Lab` or descriptive “-style” manufacturer labels. They are not verified real-world products. Current reference prices are catalogue metadata only and do not define the new component architecture.

### 2.2 Existing data and simulation path

The current runtime aggregate is `VehicleSpec` in `packages/shared/src/vehicle/types.ts`. It contains engine, transmission, chassis and front/rear tyre specifications. It is a resolved simulation input, not a complete player build: it does not own installed part identities, all tune maps, per-component condition or provenance.

The current build is assembled in `apps/client/src/state/currentBuild.ts` from multiple sources:

- selected base vehicle (`selectedVehicle`);
- installed part IDs (`career`);
- ECU settings (`ecuStorage`);
- transmission settings (`transmissionStorage`);
- chassis settings (`chassisStorage`);
- career car condition (`career`).

`loadBuiltVehicle()`, `loadCurrentVehicle()`, `loadBalanceVehicle()` and `buildRaceCar()` repeat portions of this composition. This is a real multi-source-of-truth and ordering risk. The race path separately reconstructs a car by ID. The intended replacement is one canonical persisted `VehicleBuild` resolved by one shared builder.

### 2.3 What already affects simulation

| Domain | Current active model | Important limitation |
|---|---|---|
| Engine geometry | displacement, bore/stroke validation, compression ratio, cylinders, idle and redline | geometry is not yet a complete mechanical strength/combustion model |
| Head and cams | port-flow cap, valve count, duration, lift and LSA influence approximate airflow/VE | no full valve-train dynamics, port-flow curve, valve float or VVT model |
| Air path / boost | boost target, compressor efficiency, intercooler effectiveness, RPM boost curve; transient boost state in powertrain | no compressor map, shaft-speed state, surge/choke, turbine flow/backpressure or exhaust energy balance |
| Fuel | injector count/flow, duty ceiling, fuel density, stoichiometry and target lambda cap fuel mass flow | no pump/rail pressure dynamics, injector dead-time, fuel pressure differential or fuel-specific maps |
| Combustion | simplified ignition efficiency and knock-risk approximation | no cylinder-resolved combustion, knock sensor feedback or calibrated ignition/fuel tables |
| Bottom end | `maximumBMEPBar` caps modelled engine load | component-specific piston/rod/bearing/fastener limits are collapsed into one scalar |
| Friction / inertia | friction MEP; optional engine rotational inertia; flywheel multiplier | no separate crank/flywheel/accessory inertia model and no measured friction map |
| Drivetrain | gear ratios, final drive, efficiency, clutch capacity/health, slip heat, shift multiplier, torque-converter approximation | differential, shafts, axle torque split, gear strength and synchronizer detail absent |
| Tyres / chassis | dimensions, pressure, compound/friction, temperature, tread health, wheelbase, CG height, mass distribution, drag and rolling resistance | tyre model is an approximation; suspension geometry/damper curves and aero devices are not component-resolved |
| Wear / faults | aggregate oil, coolant, tyre, clutch and engine condition plus weighted fault selection | damage is mostly global condition and periodic fault clock, not component stress/fatigue or progressive physical failure |

### 2.4 Current validation and compatibility

- `EnginePartCategory` allows one installed item per category; fitting replaces the category occupant.
- Compatibility is currently based mainly on induction type, displacement and cylinder-count ranges.
- `pruneIncompatibleParts` removes incompatible parts, including dependent intercooler fitment when a turbo conversion is removed.
- `validateEngineSpec` and `validateVehicleSpec` enforce finite values and selected physical ranges, but they do not validate a complete multi-component dependency graph.
- The catalogue's `EnginePartEffects` is a set of optional direct mutations to `VehicleSpec`; it is not a typed physical component interface.

### 2.5 Persistence and diagnostics

- The client persists installed part IDs, ECU settings, transmission settings, chassis settings and condition in separate stores.
- There is no canonical versioned `VehicleBuild` record yet.
- `VehicleLabScene` currently shows peak power/torque, mass, installed part count, a dyno curve and gear-speed-at-limiter table. It does not yet provide the five complete diagnostic domains in the roadmap.
- Existing tests cover catalogue fitment, save/restore of appearance and other career state, engine/dyno behaviour, gearbox, tyres/dynamics and aggregate wear. The new architecture must extend these rather than replace them.

## 3. Problems to resolve in Stage 1

1. **Multiple persistence authorities:** independent stores are composed procedurally; call order and omissions can make garage, race and lab disagree.
2. **Effects are not specifications:** catalogue definitions mainly describe direct property overrides/multipliers rather than the component's physical operating envelope.
3. **One-slot-per-category is too coarse:** it cannot express multiple injectors/rails, separate turbo compressor and turbine housings, per-axle dampers, fuel pumps plus regulators, or engine-specific slot topology.
4. **Compatibility is under-specified:** displacement/cylinder ranges do not express mounting, engine family, flange, flow, pressure, material, transmission interface or supporting-system requirements.
5. **Some current effects are placeholders:** e.g. a cam/head change is represented by VE adjustments; exhaust by generic flow/VE multipliers; clutch and gearbox options by capacity/shift multipliers.
6. **Thermal and damage causality is incomplete:** temperatures are partly static/penalty inputs; wear is mostly aggregate and partly scheduled by race count.
7. **Data provenance is missing:** current values do not consistently distinguish manufacturer data, vehicle OEM data, inferred values and tuning-model estimates.
8. **Resolved build lifecycle is duplicated:** several client functions independently compose the same logical vehicle.
9. **Diagnostics are output-centric:** the lab reports results but not a causal chain explaining the active limiting subsystem.

## 4. Target architecture

### 4.1 Canonical persisted object

Introduce a versioned domain object. This is a target contract, not a direct drop-in replacement for current types.

```ts
interface VehicleBuild {
  schemaVersion: number;
  vehicleId: string;
  buildId: string;
  installedParts: Record<SlotId, InstalledComponentRef[]>;
  engineSetup: EngineSetup;
  ecuCalibration: EcuCalibration;
  transmissionSetup: TransmissionSetup;
  suspensionSetup: SuspensionSetup;
  tireSetup: TireSetup;
  aeroSetup: AeroSetup;
  componentCondition: Record<ComponentInstanceId, ComponentCondition>;
}
```

Design requirements:

- Slots are defined by a vehicle/platform fitment profile, not by a global enum alone.
- A slot may be singular or multi-fit (e.g. injectors, pumps, dampers); each component instance has a stable ID.
- Each installed reference records component definition ID, instance ID, slot ID and optional setup overrides.
- Setup values are per build and are validated against installed hardware.
- Condition is attached to component instances, not just to the whole engine/car.
- Base vehicle identity and factory specification remain immutable source data.
- `VehicleSpec` remains a derived, immutable simulation snapshot during migration; it is not the player save format.

### 4.2 Resolution pipeline

```text
VehicleBuild + VehiclePlatform
          |
          v
Schema migration / input validation
          |
          v
Slot and fitment validation
          |
          v
Component specifications + provenance
          |
          v
Dependency graph / system constraints
          |
          v
Resolved Engine, Fuel, Thermal, Drivetrain, Chassis specs
          |
          v
Immutable ResolvedVehicle (simulation input)
          |
          +--> Dyno / Vehicle Lab
          +--> Drag simulation
          +--> Garage configuration summary
          +--> Network race snapshot
```

One pure resolver in shared code must own this pipeline. UI and networking must not independently apply part effects.

### 4.3 Component definition contract

Each component definition should contain:

- stable ID, manufacturer, exact product/model name, category and supported slot types;
- fitment rules and required/supporting components;
- SI-unit technical specification;
- operating range, continuous limit, peak limit and failure threshold where applicable;
- mass, dimensions and rotational inertia where relevant;
- thermal limits and efficiency curves where relevant;
- explicit simulation model adapter (which subsystem consumes each field);
- provenance for every important numeric specification.

Recommended provenance shape:

```ts
type DataProvenance =
  | { kind: "manufacturer"; sourceUrl: string; retrievedAt: string }
  | { kind: "vehicle-oem"; sourceUrl: string; retrievedAt: string }
  | { kind: "derived"; method: string; inputs: string[] }
  | { kind: "estimated"; method: string; confidence: "low" | "medium" | "high" };
```

Never attach a real brand name to invented model specifications. If a product is fictional, label it as a fictional in-game component. If a value is estimated for balance or simulation stability, label it as an estimate and document its method.

## 5. Slot topology and compatibility

Replace category-only fitment with explicit slot definitions and constraints.

A compatibility result must distinguish:
- hard incompatibility (cannot install);
- missing prerequisite (install prerequisite first);
- supporting-system limit (installs but another system becomes limiting, where physically valid);
- tune-required (component is installed but cannot safely operate at requested target);
- valid.

Fitment constraints should support:
- engine family / platform / engine code;
- induction and fuel type;
- displacement and cylinder count;
- mounting pattern, flange and envelope dimensions;
- port/pipe diameter and flow range;
- pressure and temperature ratings;
- gearbox bellhousing/input spline and torque capacity;
- axle/drivetrain layout;
- wheel diameter/width/offset and brake clearance;
- suspension mounting geometry;
- dependency and exclusion rules.

A component install operation must return a structured result with exact reason codes. Do not silently delete other components. Any dependent removal must be previewed and confirmed by the caller.

## 6. Physics and dependency model

The resolver and simulation must represent causal dependencies. Illustrative minimum relationships:

| Subsystem | Inputs | Required consequences |
|---|---|---|
| Bottom end | bore, stroke, piston geometry/mass, rod ratio, compression, bearing and fastener limits | displacement, reciprocating inertia, compression, allowable cylinder pressure, fatigue/stress |
| Head / valvetrain | port flow curve, valve size/count, cam lift/duration/overlap, spring rate, mass, VVT state | RPM-dependent VE, valve control limit, flow restriction, low-speed behaviour |
| Intake / exhaust | filter/duct/runner geometry, throttle area, manifold volume, pipe diameter/length, pressure loss | pumping loss, pressure waves as model fidelity permits, air mass flow and exhaust backpressure |
| Forced induction | compressor/turbine maps, A/R, inertia, shaft-speed limit, wastegate, BOV, intercooler pressure drop/effectiveness | compressor operating point, shaft acceleration, boost response, charge temperature, surge/choke/overspeed limits, exhaust backpressure |
| Fuel | pump flow-vs-pressure, injector flow/dead-time, rail pressure, regulator, fuel properties | delivered fuel mass, injector duty, pressure sag, lambda error and fuel starvation |
| Cooling / lubrication | radiator and oil-cooler capacity, pump flow, thermostat, fan curve, oil viscosity, sump capacity | coolant/oil temperature, pressure, heat rejection, thermal derating and lubrication risk |
| ECU | RPM/load/gear maps, sensor values, actuator limits and protection thresholds | commanded lambda/spark/boost, closed-loop corrections, cut/derate events and protection reasons |
| Drivetrain | clutch torque/thermal capacity/inertia, ratios, gear strength, differential, shafts and losses | wheel torque, slip, shift interruption, axle torque split, component stress and heat |
| Chassis / tyres | spring/damper curves, geometry, tyre load sensitivity, pressure, compound and temperature | axle load, contact force, grip, wheelspin, squat/lift and rolling resistance |
| Aero / mass / safety | area, drag/downforce curves, component mass, CG, ballast, cage/seat | drag/downforce vs speed, inertia, static distribution, load transfer and safety mass |

### 6.1 Engine model

The current engine solver is an engineering approximation based on four-stroke BMEP torque, volumetric-efficiency shape, charge temperature, injector-flow cap and a simplified ignition/knock correction. A factory-output calibration curve is applied to align peak power and torque with known ratings. This is useful as a baseline, but intermediate points are modelled, not OEM dyno data.

The target engine model must progressively add:
- RPM/load-dependent VE and pumping losses;
- component-specific mechanical pressure and RPM limits;
- compressor/turbine maps and shaft inertia for turbochargers;
- mechanically driven supercharger parasitic load;
- fuel-pressure and injector-duty constraints;
- thermal state and charge-temperature effects;
- combustion/knock margin and ECU intervention.

Use SI units internally. Torque is derived consistently from BMEP and displacement for a four-stroke engine:
`T = BMEP × Vd / (4π)`.
Power is `P = T × ω`. All unit conversions belong at input/output boundaries.

### 6.2 Turbocharger model

Do not treat a turbo as a boost percentage. Target model inputs include compressor map, turbine flow map, A/R, shaft inertia, max shaft speed, compressor/turbine efficiency, wastegate flow, charge-air cooler pressure drop/effectiveness and temperature limits.

At minimum, the dynamic state must include shaft speed and manifold pressure. A simplified spool model may be retained only as a documented fallback when a real map is unavailable. Its parameters must be marked estimated. Roots/centrifugal superchargers must be mechanically driven and incur crankshaft parasitic load; they must not inherit exhaust-turbine spool behaviour.

The recent transient boost work is provisional. Audit it against this target before extending it. Keep the working tests, but do not mistake a first-order pressure lag for a compressor/turbine model.

### 6.3 ECU and maps

ECU calibration is a set of RPM/load/gear indexed maps with interpolation and explicit units, not a handful of global scalars. Minimum target maps:
- lambda/fuel target;
- ignition advance;
- boost target by RPM and gear;
- launch strategy / launch RPM;
- nitrous enable window and enrichment;
- rev/fuel/boost cut and safety thresholds.

Protection priorities must be deterministic and observable: overboost, lean condition, knock, fuel pressure, oil pressure, coolant temperature, intake temperature and engine-speed limits. The simulation reports which protection is active and why.

## 7. Drivetrain target

Model clutch as a torque- and temperature-limited coupling with inertia and wear; gearbox with ratios, shift duration, torque capacity and synchronizer/shift mechanism; differential with open/LSD/locked behaviour and torque-bias limits; shafts/axles with torque and fatigue limits; and driveline losses per component. Torque converter remains a separate automatic-transmission model.

The current gear ratio/final drive/clutch capacity settings are valid prototype inputs. Their persistence must be folded into `VehicleBuild`, not duplicated in independent storage.

## 8. Chassis, tyres, aero and mass target

- Suspension: spring rate, damper force-velocity curve, bump/rebound travel, anti-roll stiffness, ride height and alignment.
- Tyres: construction, compound, load sensitivity, pressure, temperature window, wear and longitudinal slip curve; front and rear axle fitment separately.
- Wheels: diameter, width, offset, mass and rotational inertia, with brake/suspension clearance checks.
- Aero: speed-dependent drag and downforce maps; component mounting and balance.
- Mass: component mass and location contribute to total mass, centre of gravity and axle distribution.
- Safety: cage, seat, harness and other equipment add realistic mass and fitment requirements.

Do not use tyre width as a direct linear grip multiplier. Grip depends on compound, normal load, pressure, temperature, slip and surface.

## 9. Wear, stress and damage target

Keep three distinct state variables per component:

- **Stress:** current normalized load/thermal operating severity.
- **Wear:** accumulated service degradation.
- **Damage:** persistent damage from excursions, impacts or operation beyond limits.

The damage model must be causal and component-specific. Examples:
- detonation / excessive peak cylinder pressure -> piston, ring-land, rod-bearing and head-gasket risk;
- oil pressure/temperature outside limits -> bearing and valvetrain lubrication damage;
- turbo shaft overspeed / excessive turbine temperature -> turbo damage;
- clutch slip energy / temperature -> friction material wear and reduced torque capacity;
- shift shock / torque overload -> gear and shaft fatigue;
- tyre temperature / slip / pressure -> tread wear and grip degradation.

A healthy, correctly assembled vehicle must tolerate repeated drag runs. Avoid random breakage as the primary damage mechanism. A stochastic failure component may model uncertainty only after deterministic stress/wear exposure is represented.

## 10. Vehicle Lab target

The Lab is a diagnostic view of the same resolved build and simulation state, not an independent calculator.

| Tab | Required output |
|---|---|
| Dyno | torque and power curves, boost, lambda, limit reasons, compare builds |
| Engine Health | oil/coolant/intake temperatures, oil/fuel pressure, knock margin, stress/wear/damage |
| Fuel & Boost | airflow, fuel flow, injector duty, rail pressure, lambda, compressor operating point and boost |
| Drivetrain | gear/speed table, wheel torque, losses, clutch slip/temperature, differential/shaft limits |
| Chassis | axle loads, tyre load/slip/temperature, wheelspin, suspension state, drag/downforce |

Every warning must name the active constraint, measured value, allowed limit and affected output. Examples: injector duty reached its limit; charge temperature triggered boost derate; clutch capacity clips transmitted torque; axle grip limits launch force.

## 11. Save migration and networking

1. Add `schemaVersion` to the canonical build.
2. Implement pure sequential migrations: legacy split stores -> intermediate canonical build -> current schema.
3. Migration must preserve all installed part IDs, ECU values, gear ratios, chassis/tire settings and condition where representable.
4. Invalid legacy values are normalized with a migration report; do not silently discard a valid part.
5. Preserve unknown part IDs in a recoverable orphan list rather than deleting them.
6. Network race payloads carry a sanitized, versioned resolved build snapshot or canonical build reference plus deterministic resolver version. Server validates and resolves; clients cannot authoritatively submit derived power/torque.
7. Add round-trip tests for save -> load -> resolve and client/server canonical equivalence.

## 12. Implementation roadmap and deliverables

### Stage 1 — audit and architecture (current)
- [x] Audit current shared vehicle types, parts catalogue, engine/dyno solver, powertrain, transmission, chassis, wear, validation, current build assembly and Vehicle Lab.
- [x] Record current active effects and structural gaps.
- [ ] Agree the target schema, slot model, provenance rules and migration contract.
- [ ] Add architecture decision records for resolver ownership and network authority.
- [ ] Implement no broad simulation rewrite in this stage.

### Stage 2 progress
- [x] Define provenance-aware engine-internal component structures and validation.
- [x] Apply component-level BMEP limits to the dyno calculation and report limiting component instance IDs.
- [x] Keep component BMEP ceilings active after factory curve calibration.
- [x] Apply component-level maximum-RPM limits across dyno, ECU and transient powertrain.

**Deliverable:** this document, reviewed and amended before Stage 2 implementation.

### Stage 2 — engine
Engine internals; head/valvetrain; intake/exhaust; forced induction; fuel; cooling/lubrication. Deliver component schemas, fitment, resolver and tests for each dependency.

### Stage 3 — ECU
Fuel, ignition, boost-by-RPM/gear, launch control, nitrous control and safety strategies. Deliver map editor model, interpolation, protection reasons and regression tests.

### Stage 4 — drivetrain
Clutch/flywheel, gearbox, differential, shafts/axles, torque converter and losses.

### Stage 5 — chassis
Suspension, tyres/wheels, aero, weight distribution and safety equipment.

### Stage 6 — wear and damage
Component-level stress, wear, damage, failure thresholds, repair/replace and persistence.

### Stage 7 — Vehicle Lab and balancing
Full diagnostics, explanatory constraints, compare builds, dyno/drag validation and fleet-wide tests across all 30 vehicles.

## 13. Test strategy and acceptance criteria

### Architecture tests
- Canonical build schema validation and version migration.
- Resolver determinism: same build + same resolver version -> same resolved spec.
- Installing/removing a component changes only declared dependent systems.
- No stale duplicate data between garage, Lab, career-owned car and network race.
- Unknown legacy component IDs remain recoverable.
- Incompatible parts return structured reason codes.

### Physics tests
- Unit tests for each equation and unit conversion.
- Monotonicity only where physically justified; nonlinear maps tested against reference points.
- Limiting component is identified correctly (airflow, fuel, thermal, mechanical, clutch, tyre).
- No negative/NaN/infinite outputs for valid state ranges.
- Time-step stability and frame-rate independence for dynamic states.
- No hidden output bonuses unrelated to component specifications.

### Fleet regression
- All 30 cars pass schema and resolver validation.
- Stock output remains within agreed tolerance of documented factory reference data.
- All supported parts are tested against every intended compatible platform.
- Drag-run envelope is checked by class, not one global time threshold.
- Existing saves and network race payloads migrate and round-trip.
- Cosmetic appearance remains separate and unaffected by mechanical build resolution.

### Completion criteria
The overhaul is not complete until each installed component has physical parameters, compatibility and real downstream effects; builds are canonical and versioned; invalid combinations are explained; ECU and mechanical setup persist per vehicle; wear/damage persists per component; Lab and drag simulation use the same resolved configuration; and the complete 30-car regression suite passes.

## 14. Open engineering decisions (must be resolved before implementation)

1. **Slot identity:** choose stable platform-defined slot IDs and cardinality; do not use category as slot identity.
2. **Data source policy:** decide minimum acceptable source quality for OEM and aftermarket specs; keep estimated data visibly tagged.
3. **Simulation fidelity tiers:** define which components receive map-based simulation and which use bounded engineering approximations.
4. **Network authority:** server-side build resolution and simulation versioning are recommended; confirm the current server architecture before choosing payload details.
5. **Migration ownership:** one migration module should read the legacy split stores and emit a canonical build exactly once.
6. **Backward compatibility:** define how old clients and old save schemas are handled during the transition.

---

## Audit references

Primary source files inspected:
- `packages/shared/src/vehicle/types.ts`
- `packages/shared/src/vehicle/partsCatalog.ts`
- `packages/shared/src/vehicle/engineTuning.ts`
- `packages/shared/src/vehicle/engineSimulation.ts`
- `packages/shared/src/vehicle/powertrain.ts`
- `packages/shared/src/vehicle/transmissionTuning.ts`
- `packages/shared/src/vehicle/transmissionSimulation.ts`
- `packages/shared/src/vehicle/chassisTuning.ts`
- `packages/shared/src/vehicle/vehicleDynamics.ts`
- `packages/shared/src/vehicle/wear.ts`
- `packages/shared/src/vehicle/validation.ts`
- `packages/shared/src/vehicle/vehicleSummary.ts`
- `apps/client/src/state/currentBuild.ts`
- `apps/client/src/scenes/VehicleLabScene.ts`
- `packages/shared/tests/tuning.test.mjs`
- `packages/shared/tests/powertrain.test.mjs`

## 11. Stage 1 implementation checkpoint

**Implemented on the branch after the audit:**

- Added `VehicleBuild` schema v1 in `packages/shared/src/vehicle/build.ts`.
- Added installed-component references with stable instance IDs and explicit slot IDs.
- Added a slot profile contract with per-slot cardinality and capacity. The current legacy catalogue profile intentionally keeps its existing one-part-per-category rule; multi-fit capacities are enabled by the contract, not prematurely enabled for components whose simulation still assumes one part per category.
- Added `createVehicleBuildFromLegacy()` to translate the existing split state into one domain snapshot. Unknown legacy part IDs are retained in `orphanedLegacyPartIds`, not silently discarded.
- Added `migrateVehicleBuild()` for v1 and legacy snapshots. Future schema versions fail closed rather than being rewritten as an older format.
- Added structural slot validation and `resolveVehicleBuild()`, which owns the order: installed parts → ECU → transmission setup → chassis setup → optional aggregate condition.
- Routed the four client vehicle snapshot functions through the shared resolver while preserving their previous behavioural differences:
  - `loadBuiltVehicle()`: parts + ECU only.
  - `loadBalanceVehicle()`: parts + ECU + transmission/chassis setup, no wear.
  - `loadCurrentVehicle()` and `buildRaceCar()`: full setup + current aggregate condition.
- Added focused tests for legacy migration, orphan preservation, v1 round-trip, future-schema rejection and resolver modes.

**Persistence rollout:** the client now reads the versioned v1 record first. On first access, it migrates the legacy split stores into `rothmans-racing:vehicle-build:<vehicleId>:v1`. ECU, transmission and chassis write paths patch an existing v1 record; career writes mirror installed component references and aggregate condition. Legacy keys remain as compatibility mirrors and as a recovery source if a canonical record cannot be read. This dual-write rollout is intentionally non-atomic across localStorage keys; it should be removed only after the UI and career state have fully moved to the canonical domain object.

**Known boundary:** the current catalogue still exposes one item per `EnginePartCategory`, and its `buildVehicleWithParts()` still enforces that rule. The slot contract can express multi-fit slots, but enabling those requires component definitions and simulation consumers to support multiple instances first. No physics effects or career/economy behaviour were changed in this checkpoint.


### 11.1 Persistence implementation details

- Canonical storage is isolated in `apps/client/src/state/vehicleBuildStorage.ts`; it owns the v1 key, schema migration, full writes, partial updates and invalidation.
- `currentBuild.ts` reads canonical first. If no record exists, it assembles the old stores, creates the canonical object and persists it.
- ECU, transmission and chassis save functions patch canonical state and still write their legacy keys for compatibility during rollout.
- The career writer patches installed hardware and aggregate condition into any existing canonical record. Career continues to own credits, ownership, purchased inventory and progression; these are not tuning-build data.
- Starting a new career, buying a car, or resetting a hardware-supplied ECU map invalidates that car's canonical record so the next read safely rebuilds from the intended legacy defaults.
- Clutch torque capacity is deliberately excluded from `VehicleBuild.transmissionSetup`: it is derived from the installed clutch hardware. The resolver re-injects the hardware capacity before applying editable gear ratios/final drive. This avoids stale saved settings overriding a fitted clutch.

**Remaining Stage 1 work:** replace the dual-write compatibility bridge with canonical writes from every relevant screen, then remove the obsolete ECU/transmission/chassis settings keys and the duplicated installed-part/condition fields from career saves. That removal is not part of this commit because it would change the career save contract and needs its own migration tests.


### 11.2 Canonical persistence integration checkpoint

The runtime read path and existing mutation paths now share the canonical record:

- `vehicleBuildStorage.ts` reads, migrates, writes, patches and invalidates the v1 record.
- `currentBuild.ts` reads canonical v1 first and only reconstructs from legacy stores when no canonical record exists. An unreadable or newer record is not overwritten by a fallback.
- ECU, transmission and chassis save functions patch the canonical record while retaining the old keys as temporary compatibility mirrors.
- The career writer mirrors installed component references and aggregate condition after career state changes. This covers part installation/removal, repair/service, refuelling, and post-race wear without moving credits, ownership or progression into the tuning schema.
- Full setup resets and hardware-supplied ECU map resets invalidate the canonical record; the next read reconstructs it from the updated legacy mirrors and factory defaults.

This is a dual-write migration, not yet the final removal of the old data shape. LocalStorage does not provide a transaction spanning all these keys; the canonical record is the runtime read authority, while career and legacy namespaces remain recoverable compatibility state until their consumers are migrated.

- Compatibility checks are now part of `validateVehicleBuild()` as well as the final resolver guard. The legacy adapter filters unknown definitions out of the active resolver input while retaining their IDs as orphans, so an unknown old part cannot crash the whole migration.

### 11.3 Canonical-first read integration

The remaining player-facing readers have been moved to the v1 build:

- `loadInstalledPartIds()` returns installed component references from the canonical build first, falling back to `CarState.installed` only when no valid v1 record is available.
- Part installation/removal starts from canonical installed references, then mirrors the resulting inventory/build state through the existing career writer.
- ECU, transmission and chassis loaders read their setup from the canonical record first. Legacy namespace keys are fallback inputs for first-time migration/recovery.
- The ECU tuning screen now opens through `loadBuiltVehicle()`, ensuring its canonical record exists before calibration is edited.
- The parts catalogue now renders fitted hardware from `loadInstalledPartIds()`, so its installed badges, compatibility checks and performance comparisons use the same source as the race resolver.
- Existing storage writers patch the canonical record before updating legacy mirrors.

Career still owns inventory, credits, unlocks, cosmetics and progression. Its `installed` and `condition` fields are temporarily mirrored for old career/service code; they are no longer the preferred read source for installed hardware or race condition.

- The parts-catalog screen now initializes the canonical build before showing the installed-parts list, so a fresh legacy save is migrated before any part can be fitted or removed from that screen.

### 11.4 Stage 2 engine-internals schema checkpoint

The first Stage 2 implementation adds an optional `EngineInternalsSpec` to `EngineSpec`:

- one block and crankshaft instance;
- one piston and connecting-rod instance per cylinder;
- explicit main-bearing and rod-bearing instances;
- piston crown-volume delta, compression height and wrist-pin diameter;
- connecting-rod centre distance and end bores;
- crankshaft stroke, journal diameters and rotational inertia;
- component mass, material, manufacturer and mechanical-limit fields where known.

Each populated physical field is represented as an `EngineDataField<T>` with its own provenance. Accepted provenance kinds are manufacturer datasheet, OEM service manual, measured, derived and estimated. A field without a reliable value is omitted; the model does not invent stock component materials, masses or dimensions.

Validation enforces instance identity, per-cylinder component counts, bearing presence, physical value ranges and non-empty provenance references. This is a data-contract checkpoint only: existing aggregate engine calculations remain the fallback until component values are researched and connected to specific simulation constraints. No factory power, torque, career balance or cosmetic data is changed by this step.

### 11.5 Component mechanical limits in the dyno model

- The resolved mechanical BMEP ceiling is the lowest of the engine's baseline `maximumBMEPBar` and every populated component-level `maximumBMEPBar`.
- A limiting dyno point reports the component instance IDs responsible for that ceiling. If two components share the minimum, both are reported.
- Unspecified component limits do not affect the result; a missing value is not treated as zero or an assumed rating.
- Peak cylinder pressure remains separate. It is not converted to BMEP with an arbitrary multiplier; a later combustion-pressure model must establish the relationship before that field can affect simulation.
- Component maximum RPM, mass, rotating inertia, piston crown volume and bearing-clearance fields remain data-only until their respective physical models and resolver paths are implemented.

### 11.6 Mechanical limit after factory curve calibration

Factory-output calibration is an empirical correction used to align the stock dyno curve with the vehicle's published peak rating. It is not additional component strength. The dyno point now carries a torque ceiling derived from the active mechanical BMEP ceiling after the model's friction, fuel/air and ignition derates. The calibrated curve is clamped to that ceiling, and a newly active component limit is reported with its component instance IDs.

### 11.7 Component maximum-RPM limits

The engine's active mechanical speed ceiling is the lowest of the base engine redline and populated component-level `maximumRpm` ratings. ECU normalization clamps the soft limiter to this ceiling, and validation rejects a persisted ECU value above it. The same ceiling is consumed by dyno generation, factory curve calibration, ECU rev limiting and its tuning-slider bounds, shift recommendations and transient powertrain operation. The centrifugal-supercharger boost curve remains referenced to the base engine redline; a weaker internal component shortens the usable RPM range rather than artificially increasing boost at a given RPM.

When a component RPM rating is the active ceiling, an engine simulation point requested above it reports the limiting component instance IDs. The transient powertrain also prevents the state integrator from using the generic overspeed allowance beyond a component-rated RPM ceiling. This is a limit model, not yet a fatigue or damage model; overspeed exposure and component damage remain Stage 6 work.
