# Rothmans Racing — Tuning Overhaul Specification

**Status:** Stage 1 audit and architecture proposal  
**Audit baseline:** branch \`feature/drag-racing-scene-input\`, commit \`4fe7c0df0f3ffb30840964bd98148fecb551ded0\`  
**Date:** 2026-12-26  
**Scope:** vehicle construction, component catalogue, tuning, simulation, condition, persistence, multiplayer compatibility and Vehicle Lab  
**Explicitly out of scope:** career progression, tournaments, prizes, prices, rewards and economy redesign

---

## 1. Product and engineering objective

Rothmans Racing is to use a component-based vehicle engineering model, not a conventional upgrade shop whose parts grant arbitrary percentage bonuses.

Every installed component must have:

1. A stable identity and a precise installation slot.
2. Technical properties with explicit units.
3. Fitment requirements, exclusions and dependencies.
4. A declared provenance level for its specifications.
5. A defined effect on one or more simulation subsystems.
6. Operating limits and failure modes where appropriate.
7. A condition model when the component is subject to wear or damage.
8. Tests proving both its direct effects and important cross-system consequences.

The build pipeline must be deterministic. Changing a component must invalidate and recalculate every dependent subsystem. The dyno, drag simulation, diagnostics, save data and multiplayer representation must all describe the same build.

### Non-negotiable rules

- Do not add catalogue entries merely to reach a numeric target.
- Do not represent a component by a hidden power multiplier when a physical parameter can be modelled.
- Do not present estimated values as manufacturer specifications.
- Do not allow the UI, local storage and simulation to maintain competing versions of the same setting.
- Do not let an invalid or incompatible build silently become a different build.
- Do not rewrite career progression or economy as part of this technical overhaul.
- Do not discard a working simulation subsystem simply because it needs a more detailed model. Extend or replace it only after documenting its current role and migration path.

---

## 2. Audit findings — current implementation

### 2.1 Existing component catalogue

The current catalogue contains **27 parts** in **14 broad categories**:

| Current category | Parts | Current role |
|---|---:|---|
| Induction | 7 | Turbo replacements, turbo conversions and superchargers |
| Nitrous | 3 | Temporary power addition |
| Intake | 1 | VE multiplier |
| Exhaust | 1 | VE and head-flow multiplier |
| Fuel system | 1 | Injector flow replacement |
| Intercooler | 1 | Intercooler effectiveness |
| Camshaft | 1 | Cam timing/lift and VE peak |
| Cylinder head | 1 | Head-flow capacity |
| Bottom end | 2 | Maximum BMEP ceiling |
| Flywheel | 1 | Engine rotational inertia multiplier |
| Clutch | 2 | Clutch torque capacity multiplier |
| Gearbox | 2 | Shift-time multiplier |
| Tyres | 2 | Compound, friction coefficient and nominal pressure |
| Weight | 2 | Curb-mass reduction |

The entries are currently generic prototype parts. Most use **Rothmans Parts Lab** as their manufacturer label. The GTX2867R entry is described as a “Garrett-style” unit rather than a fully specified, source-backed manufacturer product. This is not yet a real-world branded parts catalogue.

The catalogue contains a useful starting set of functional effects, but it does not yet meet the proposed component standard. Most entries lack a manufacturer model number, source record, dimensional fitment, complete operating envelope, material properties, durability limits and explicit uncertainty classification.

The current 27 entries are a prototype baseline, not a target catalogue size. The future target of roughly 129–177 entries is a planning range only.

### 2.2 Part slots and compatibility

Current implementation:

- Each part category is treated as a single replacement slot.
- Fitting a part removes any other part with the same category.
- Compatibility can check induction type, displacement range and cylinder-count range.
- Parts are applied in a hard-coded category order.
- Induction parts are checked against the factory vehicle; most other parts are checked against the partially built vehicle.
- Incompatible parts can be pruned after a removal or installation.

Current limitations:

- A category is not the same thing as a physical installation slot. “Bottom end” currently combines multiple distinct components, while a future build needs separate block, piston, rod, crankshaft and bearing slots where the platform supports them.
- A single global “induction” slot cannot accurately represent every combination of turbocharger, wastegate, compressor, intercooler and charge plumbing.
- Requirements are not a general dependency graph. The system cannot yet express connector types, bolt patterns, flange sizes, ECU support, fuel compatibility, pressure ranges, displacement/architecture fitment or required companion components.
- Exclusions and mutually dependent components are not modelled as first-class rules.
- The fixed apply order is an implementation detail, not a domain-level dependency resolver.
- Compatibility currently describes a part against broad engine metadata, not against a full engine family, chassis platform or installed neighbouring components.

**Decision:** retain current part IDs and migration compatibility, but replace broad category-as-slot semantics with stable physical slot IDs and declarative fitment rules.

### 2.3 Which current part effects are real in the code

The following effects are consumed by the build compiler today:

| Existing effect | Current downstream use |
|---|---|
| Maximum BMEP | Caps calculated indicated engine load |
| Peak volumetric efficiency and RPM | Shapes engine breathing |
| Cylinder-head flow | Limits estimated airflow |
| Camshaft timing and lift | Changes the modelled VE curve |
| Fuel injector flow | Limits estimated fuel mass flow |
| Turbocharger properties | Changes boost target, charge temperature and engine output |
| Forced induction | Converts a compatible naturally aspirated engine to a boosted engine model |
| ECU defaults shipped with a part | Changes the base scalar ECU settings |
| Flow multiplier | Multiplies cylinder-head flow capacity |
| Engine inertia multiplier | Changes transient engine RPM response |
| Nitrous specification | Adds temporary crankshaft power |
| Clutch-capacity multiplier | Changes available clutch torque |
| Shift-time multiplier | Changes simulated shift interruption |
| Tyre properties | Changes compound, friction coefficient and nominal pressure |
| Part mass delta | Changes vehicle curb mass |

This is important: the current system is not entirely cosmetic. Several effects already reach the dyno or transient simulation. However, their parameterisation is too coarse to represent the intended technical depth.

Specific examples:

- A forged bottom end currently raises a single maximum-BMEP limit. It does not model piston alloy, ring land geometry, rod material, fastener preload, bearing load or component-specific limits.
- A turbo upgrade currently changes a few boost/spool/efficiency values. It has no compressor map, turbine flow map, shaft-speed state, wastegate dynamics, surge/choke envelope or exhaust backpressure model.
- Injectors are represented mainly by a single flow rating and aggregate duty-cycle limit. Fuel pressure differential, dead time, voltage compensation, spray/atomisation and per-cylinder distribution are absent.
- A clutch upgrade multiplies torque capacity. Clamp load, friction material, disc count, effective radius, thermal capacity and engagement progression are not separate properties.
- “Short shifter” and “sequential gearbox” currently change shift-time multipliers; they do not provide actual gearbox hardware, gearsets, dog engagement or selector mechanics.
- Tyre upgrades change a few aggregate tyre values. Tyre construction, load sensitivity, slip curve, growth and carcass temperature are absent.
- Weight reduction adds a fixed mass delta to curb mass. It does not specify which vehicle structure or interior component was removed, nor how the change affects axle distribution or centre of gravity.

### 2.4 Engine simulation

The current steady-state engine model in \`engineSimulation.ts\` includes:

- Four-stroke BMEP-to-torque calculation.
- RPM-dependent volumetric-efficiency approximation derived from cam timing and cylinder-head flow.
- Intake air mass-flow estimate.
- A cylinder-head flow limit.
- An injector-flow limit.
- Turbo pressure-ratio and compressor charge-temperature approximation.
- Intercooler effectiveness.
- Friction MEP estimate.
- Simple temperature and engine-health derates.
- A simplified high-load ignition/knock approximation.
- Factory peak-output calibration for catalogue engines.

Core relationships currently used:

- Four-stroke torque estimate: \`T = BMEP × 100000 × displacement(m³) / (4π)\`.
- Intake volume flow: \`Vdot = displacement(m³) × RPM / 120\`.
- Air mass flow: \`mdot_air = Vdot × VE × intake_air_density\`.
- Required fuel flow: \`mdot_fuel = mdot_air / (stoichiometric_AFR × target_lambda)\`.
- Available fuel flow is limited by injector count, nominal injector flow, fuel density and maximum duty cycle.
- Net BMEP is constrained by a maximum-BMEP ceiling and an estimated friction MEP.
- Power is derived from torque and angular speed.

These equations are useful foundations, but the model remains an engineering approximation rather than a full combustion or gas-exchange simulation. The factory calibration layer modifies the modelled curve to reproduce supplied peak figures. Its intermediate torque curve is not verified OEM dyno data.

Current scalar ECU controls are boost target, target lambda, high-load ignition advance, rev limiter, launch-control RPM and launch-control enablement. There are no RPM/load maps, gear-based targets, closed-loop sensors or full protection strategies.

#### Provisional turbo transient work

The latest commits introduce an actual induction-pressure state and first-order rise/decay response for exhaust-driven turbocharging. The Roots and centrifugal supercharger distinction has also been clarified. This work is **provisional**:

- The state is a response approximation, not turbo shaft-speed integration.
- It has no compressor or turbine map.
- It does not yet model exhaust mass flow, turbine power, wastegate flow or turbo shaft-speed limits.
- The steady-state dyno path and the transient race path are not yet a single complete thermodynamic model.
- The latest transient changes have not yet been verified by a user-reported local test run.

Retain this work only as a candidate foundation. Stage 1 does not grant it final architectural approval.

### 2.5 Transmission and transient powertrain

Current static driveline calculations include tyre rolling radius, gear ratios, final drive, drivetrain efficiency, clutch capacity, clutch engagement and operating mass.

The transient powertrain adds:

- Engine rotational inertia.
- A slipping/locked manual clutch approximation.
- A conventional torque-converter approximation.
- Shift interruption with configurable time multiplier.
- Wheel rotational inertia.
- Lumped driven-axle wheel slip.
- Clutch heat accumulation and cooling.

Important simplifications documented in the code include:

- No calibrated shaft inertias.
- No differential behaviour or left/right wheel speed split.
- No separate axle/prop-shaft/CV-joint losses.
- No detailed synchroniser or dog engagement model.
- No measured torque-converter maps.
- No true tyre slip-ratio curve.
- A fixed kinetic-grip factor for sliding tyres.
- No brake-induced wheel lock-up model.

Transmission setup currently saves gear ratios and final-drive ratio. Clutch capacity is deliberately taken from installed clutch hardware in the build assembly, not treated as an independent persistent slider. Gearbox parts only change shift-time multipliers.

### 2.6 Chassis, tyres and aerodynamics

Current chassis tuning exposes:

- Front tyre pressure.
- Rear tyre pressure.
- Ride-height delta.

These values currently affect the calculated vehicle through pressure-dependent tyre grip/rolling resistance, centre-of-gravity height and a simplified drag-coefficient adjustment.

Current vehicle dynamics include:

- Front/rear static axle loads from total mass distribution.
- A fixed-point longitudinal load-transfer approximation.
- Surface grip factors.
- Tyre compound target temperature and pressure.
- Tread-health scaling.
- Aerodynamic drag proportional to relative airspeed squared.
- Rolling resistance.
- FWD/RWD/AWD driven-axle grip selection.
- A simplified longitudinal acceleration model.

Missing or incomplete:

- Spring and damper force curves.
- Motion ratios, bump stops and suspension travel.
- Anti-squat/anti-dive and suspension geometry.
- Dynamic front/rear ride-height changes.
- Tyre load sensitivity and a calibrated slip-angle/slip-ratio model.
- Per-wheel tyre force and differential torque distribution.
- Wheel/tire mass and rotational inertia changes from wheel choices.
- Downforce, lift, aero balance and ground-effect behaviour.
- Detailed chassis stiffness and structural safety components.

There is no full suspension subsystem yet. Current centre-of-gravity and load-transfer values are chassis inputs, not an actual suspension model.

### 2.7 Wear, condition and damage

Current persistent car condition is an aggregate record:

- Odometer and fuel.
- Oil and coolant condition.
- Tyre, clutch and engine condition.
- One active fault.
- A fault clock and next-fault threshold.

A run report records distance, limiter time, wheelspin time, nitrous time, throttle-on shifts and maximum clutch temperature.

Current wear rates are explicitly game-balance values. A fault is selected after an abuse-weighted race counter reaches a random threshold. Faults include misfire, boost leak, clutch slip, radiator, oil leak, puncture and gearbox.

The condition application currently maps aggregate condition into a few vehicle properties: engine health/BMEP, friction, coolant/oil temperatures, clutch health, tyre tread health, fuel mass and fault-specific penalties.

This is not yet a progressive component damage model:

- There is no per-component wear, stress, fatigue or damage state.
- Stress is not accumulated from actual component loads.
- Damage does not arise from explicit operating-limit violations.
- A single engine-health value cannot identify whether pistons, rods, bearings, valves or head gasket are degraded.
- A boost leak is represented as a reduction in turbo maximum boost rather than a leak location/area.
- There is no component-specific repair/replacement state or failure threshold.

The existing condition data must be migrated, not discarded. Detailed component damage is Stage 6 and must not be introduced by arbitrary random breakage.

### 2.8 Current persistence and competing sources of truth

The current client assembles a runtime vehicle in \`apps/client/src/state/currentBuild.ts\`. It starts from the factory catalogue and applies, in order:

1. Installed part IDs from the career save.
2. ECU settings from a per-vehicle local-storage key.
3. Transmission ratios/final drive from another per-vehicle local-storage key.
4. Chassis/tyre setup from another per-vehicle local-storage key.
5. Aggregate career condition.

Current storage locations include:

- Career: \`rothmans-racing:career:v2\`.
- Selected vehicle: \`rothmans-racing:selected-vehicle:v1\`.
- ECU, transmission and chassis: namespace keys generated by \`getVehicleStorageKey\`, currently with a \`:v2\` suffix and separate data blobs per vehicle.

Per-car installed/owned part IDs and wear are in \`CareerState.cars[vehicleId]\`. ECU, transmission and chassis settings are outside that car record.

Consequences:

- There is no single serialisable object describing the complete vehicle build.
- The build order is implicit in client code.
- Several screens rebuild vehicles independently and apply only a subset of settings.
- ECU reset behaviour is implemented as storage deletion when selected hardware categories change.
- Transmission storage contains settings which are later partially overridden by installed hardware.
- Save migration is split between career parsing and independent settings normalisers.
- A future component can be saved but forgotten by one build path unless every assembly path is updated.

Current \`loadBuiltVehicle\`, \`loadCurrentVehicle\`, \`loadBalanceVehicle\` and \`buildRaceCar\` intentionally return different stages of assembly. Their differences must become explicit named compile options or separate projections from one canonical build, not separate ad hoc assembly implementations.

### 2.9 Multiplayer and authoritative build gap

Current network lobby data sends vehicle ID and cosmetic look. It does **not** transmit a complete mechanical build or setup.

During an online race:

- The local player builds their car from their own local parts, ECU, transmission and chassis storage, plus condition.
- A remote rival is initially constructed from the factory vehicle catalogue entry.
- The server room stores identity, vehicle ID, cosmetic look, readiness, race result and room rules.
- The server relays runtime position snapshots and ranks client-reported results.
- The server does not reconstruct or validate the opponent's installed parts or tuning.
- The snapshot does not carry a build ID/hash or component configuration.

This is acceptable for the current prototype relay design but not a robust basis for a competitive tuning system. Different clients can simulate mechanically different versions of what the lobby presents as the same car. Client-reported outcomes are not proof that a legal build produced them.

Before a competitive or authoritative multiplayer release, the protocol must carry a versioned build identity or canonical build payload, and the server must validate it against the catalogue and constraints. The exact server-authoritative simulation scope is a separate design decision; at minimum, build validation and protocol versioning are required.

### 2.10 Current UI and Vehicle Lab

Current interfaces expose:

- Parts catalogue with broad category tabs and estimated deltas in peak hp, peak torque, mass and estimated 500 m time.
- ECU screen with scalar boost, lambda, ignition, rev limiter and launch settings.
- Transmission screen with individual gear ratios and final drive.
- Chassis screen with tyre pressure and ride height.
- Vehicle Lab with peak output, total mass, installed part count, dyno curve and speed-at-limiter gear table.

Vehicle Lab currently has no dedicated engine-health, fuel/boost, drivetrain-temperature, suspension, stress/damage or diagnostic tabs. It also lacks a structured explanation engine that links observed limitations to the components responsible.

---

## 3. Target architecture

### 3.1 Canonical data flow

The canonical pipeline is:

\`\`\`
Factory Vehicle Definition
          +
Versioned VehicleBuild
          |
          v
Build Schema Validation
          |
          v
Slot / Fitment / Dependency Resolution
          |
          v
Component Specifications
          |
          v
System Constraint Solver
          |
          v
Compiled VehicleSpec + Runtime Model
          |
          +------> Dyno / Engine Simulation
          +------> Drivetrain Simulation
          +------> Chassis / Tyre Simulation
          +------> Thermal / Wear / Damage Simulation
          +------> Vehicle Lab Diagnostics
          +------> Drag Run / Multiplayer Validation
\`\`\`

One pure build compiler must be the only place that converts a saved build into the derived vehicle configuration. It must not read local storage, browser globals, UI state or network state.

### 3.2 Canonical VehicleBuild

The following is the target conceptual schema. It is a design contract, not a drop-in replacement for the current interfaces.

\`\`\`ts
interface VehicleBuild {
  schemaVersion: number;
  vehicleId: string;
  buildId: string;

  installedParts: Record<string, string | null>;

  engineSetup: EngineSetup;
  ecuCalibration: EcuCalibration;
  transmissionSetup: TransmissionSetup;
  suspensionSetup: SuspensionSetup;
  tireSetup: TireSetup;
  aeroSetup: AeroSetup;

  componentCondition: Record<string, ComponentCondition>;
}
\`\`\`

Requirements:

- \`vehicleId\` is immutable for the build and must match the factory vehicle definition.
- \`schemaVersion\` controls data migration.
- \`buildId\` identifies a canonical serialised configuration; it is not a replacement for server validation.
- \`installedParts\` maps stable physical slot IDs to stable part IDs. A part cannot occupy two incompatible slots unless explicitly allowed.
- Setup objects contain player-adjustable values only. Hardware capabilities come from installed component definitions.
- Component condition is per component, not an aggregate modifier attached to the whole vehicle.
- Transient simulation state (RPM, turbo shaft speed, temperatures during a run, wheel speeds, slip, active ECU protection state) is never persisted as static setup.
- Derived values (peak power, calculated airflow, effective torque ceiling, tyre grip, shift speed, diagnostics) are computed, not stored as a second source of truth.

### 3.3 Build compiler responsibilities

Provide a pure compiler with clear stages, conceptually:

\`\`\`ts
compileVehicleBuild(
  factoryVehicle: VehicleDefinition,
  build: VehicleBuild,
  options?: BuildCompileOptions
): CompiledVehicleBuild
\`\`\`

It must:

1. Validate schema version and vehicle identity.
2. Validate every slot and part ID.
3. Check physical fitment requirements and exclusions.
4. Resolve component dependencies.
5. Compose component specifications deterministically.
6. Resolve ECU and hardware limits.
7. Apply component condition and installed consumables.
8. Produce a complete derived vehicle and a structured validation report.
9. Return diagnostics for blocked, limited or degraded configurations.
10. Never mutate the factory definition or saved build.

Invalid builds should return structured errors. They must not silently drop a part during normal gameplay. Silent sanitisation is only allowed during explicit legacy migration or recovery from corrupt save data, and every removed/repaired field must be reported.

### 3.4 Single source of truth

The saved per-car VehicleBuild becomes the canonical source for:

- Installed parts.
- ECU maps and protections.
- Transmission setup.
- Suspension setup.
- Tyre setup.
- Aero and weight setup.
- Component condition.

The runtime VehicleSpec is a derived projection. Existing factory catalogue data remains the source of baseline vehicle specifications; it is not overwritten by player tuning.

The migration target is to place each owned car's build alongside its ownership and condition data in the versioned career save envelope, or in one versioned per-car build record referenced by that envelope. The implementation must choose one persistence strategy and document it; it must not retain parallel editable ECU/transmission/chassis blobs after migration is complete.

The selected vehicle ID remains a UI preference, not a source of mechanical configuration.

### 3.5 Build identity and deterministic compilation

Canonical serialisation must:

- Sort slot keys.
- Use stable numeric precision and units.
- Omit undefined/default-only fields consistently.
- Include build schema version and factory vehicle revision.
- Exclude runtime-only data.
- Produce the same canonical representation for equivalent builds regardless of part installation order.

A build hash may be derived from this representation for cache invalidation, replay records and multiplayer protocol negotiation. A hash is an identifier, not a substitute for validating every value.

---

## 4. Slot model, fitment and dependency rules

### 4.1 Slots are physical positions, not broad UI categories

The ten user-facing subsystems remain the top-level catalogue navigation:

1. Engine internals.
2. Cylinder head and valvetrain.
3. Intake and exhaust.
4. Forced induction.
5. Fuel system.
6. Cooling and lubrication.
7. ECU and electronics.
8. Drivetrain.
9. Chassis and tyres.
10. Aero, weight and safety.

Inside each subsystem, define specific slots. Examples:

| Subsystem | Candidate physical slots |
|---|---|
| Engine internals | Block, sleeves, pistons, rings, rods, rod bolts, crankshaft, main bearings, head gasket, head studs, oil pump, harmonic damper |
| Head / valvetrain | Cylinder head, intake valves, exhaust valves, valve springs, retainers, followers/lifters, intake camshaft, exhaust camshaft, VVT actuator |
| Intake / exhaust | Air filter, intake pipe, throttle body, intake manifold, exhaust manifold, downpipe, catalyst, resonator, exhaust system |
| Forced induction | Turbocharger assembly, compressor wheel, turbine housing, wastegate, boost-control solenoid, blow-off/diverter valve, intercooler, charge pipe |
| Fuel | Pump, injectors, rail, regulator, filter, feed line, return line, flex-fuel sensor |
| Cooling / lubrication | Radiator, fan, thermostat, coolant pump, oil pump, oil cooler, sump, baffle, oil filter |
| ECU / electronics | ECU, MAP/MAF sensor, IAT sensor, crank/cam sensor, knock sensor, wideband lambda, fuel-pressure sensor, boost controller, harness |
| Drivetrain | Clutch, flywheel, gearbox assembly, gearset, final drive, differential, driveshaft, axle/CV shafts, mounts, shifter |
| Chassis / tyres | Spring set, damper set, anti-roll bar, control arms, bushing set, tyre set, wheel set, brake package |
| Aero / weight / safety | Front splitter, undertray, diffuser, wing, body panel, seat, battery, roll cage, fire system |

The list is a slot-design guide, not a demand to add every item to every car. Slots must be declared per platform and may be absent where the vehicle cannot physically accept that component.

### 4.2 Fitment rule schema

Each part definition must carry structured requirements, including where applicable:

- Supported vehicle platform / engine family / architecture.
- Displacement and cylinder-count ranges.
- Bore spacing, deck height, bore/stroke compatibility.
- Cylinder head and valve-train layout.
- Intake/exhaust flange, bolt pattern and pipe diameter.
- Turbo flange, compressor/turbine configuration and wastegate arrangement.
- Fuel type, injector impedance/connector, rail and pressure compatibility.
- ECU protocol, sensor type, wiring and actuator compatibility.
- Gearbox bellhousing, input shaft, clutch spline and torque rating.
- Differential type, axle spline and final-drive compatibility.
- Wheel bolt pattern, centre bore, offset, brake clearance and tyre dimensions.
- Required supporting parts and prohibited combinations.

Fitment rules must produce human-readable reasons and a machine-readable validation code.

### 4.3 Dependency and exclusion graph

Represent hard dependencies and exclusions explicitly rather than relying on application order.

Examples:

- Higher-flow injectors may require suitable fuel-pump capacity and ECU injector characterisation.
- A turbocharger conversion requires a compatible exhaust manifold, oil feed/return, charge routing, wastegate strategy, intercooler policy and ECU boost/fuel/ignition calibration.
- A higher boost target must be limited by compressor operating range, fuel delivery, charge temperature, engine mechanical limit and fuel octane.
- A clutch must fit the flywheel, gearbox input spline and bellhousing and must be rated for transmitted torque.
- A gearbox must fit the engine/chassis mounts and be compatible with the clutch and final-drive/differential arrangement.
- Tyres and wheels must clear suspension, bodywork and brakes.
- A safety cage must be compatible with the body/chassis platform and any required interior components.

The dependency solver must distinguish:
- **Hard requirement:** build cannot be installed or operated legally without it.
- **Soft recommendation:** build works but produces a warning or known limitation.
- **Operating limit:** build is valid, but ECU/system derates or prevents operation outside its safe envelope.

---

## 5. Component specification and provenance

### 5.1 Standard component record

Every real component should support a schema conceptually similar to:

\`\`\`ts
interface ComponentDefinition {
  id: string;
  slotId: string;
  subsystem: TuningSubsystem;

  manufacturer: string;
  model: string;
  partNumber?: string;

  specifications: Record<string, Quantity>;
  fitment: FitmentRule[];
  dependencies: DependencyRule[];
  exclusions: ExclusionRule[];

  provenance: SpecificationProvenance;
  effects: ComponentModelBinding[];
  operatingLimits: OperatingLimit[];
  failureModes: FailureMode[];
}
\`\`\`

Quantities must include explicit units. Avoid untyped numeric fields whose units are implicit.

### 5.2 Provenance levels

Each specification field must carry a provenance classification:

- **Manufacturer-sourced:** exact model/part number and a traceable manufacturer document or official product data.
- **Measured/test-derived:** an explicitly described measurement or test source, with method and conditions.
- **Engineering estimate:** value inferred from known dimensions, comparable parts or a documented engineering approximation.
- **Gameplay calibration:** value intentionally adjusted for game balance and not claimed as real-world data.

The UI and diagnostic/export views must be able to identify estimates. Never use a real brand name to imply that a generic invented specification is an official product.

For sourced data, store source URL/document title, retrieval date, applicable revision and the exact fields supported. If no reliable technical data exists, mark the field as an estimate and give a reasonable uncertainty range where useful.

### 5.3 Physical parameters by subsystem

| Subsystem | Representative component properties |
|---|---|
| Engine internals | Material, density, mass, compression height, ring pack, rod length, beam section, fastener grade/preload, bearing dimensions/clearance, crank counterweight/inertia, compression ratio, allowable cylinder pressure and RPM |
| Head / valvetrain | Port flow versus valve lift, valve diameter/mass, spring rate, installed height, seat/open pressure, cam lift/duration/timing, lobe separation, VVT range, follower geometry |
| Intake / exhaust | Flow versus pressure drop, cross-section, diameter, runner length, plenum volume, throttle area, exhaust backpressure and temperature limit |
| Forced induction | Compressor map, corrected flow, pressure ratio, efficiency islands, surge/choke boundary, turbine flow/capacity, turbine A/R, shaft inertia/speed limit, wastegate flow, bearing limits, intercooler effectiveness and pressure drop |
| Fuel system | Injector flow at stated differential pressure, dead time versus voltage/pressure, impedance, pump flow versus pressure/voltage, regulator range, rail volume, line diameter, fuel type and maximum duty cycle |
| Cooling / lubrication | Heat rejection, coolant/oil flow, pump curve, pressure drop, fan curve, thermostat temperature, oil pressure versus RPM/temperature, sump capacity and pickup/baffling limits |
| ECU / electronics | Supported sensors/actuators, sampling/control rates, map axes, calibration range, failsafe behaviour, boost/fuel/ignition control authority |
| Drivetrain | Friction coefficient, effective radius, clamp load, disc count, inertia, torque rating, gear ratios, gear strength, synchroniser/dog characteristics, differential bias/lock, shaft inertia and efficiency |
| Chassis / tyres | Spring/damper curves, motion ratio, suspension travel, geometry, wheel mass/inertia, tyre load/slip curve, pressure/temperature window, growth, rolling resistance |
| Aero / weight / safety | Drag/lift/downforce maps versus speed/yaw/ride height, aero balance, component mass and position, centre-of-gravity change, structural load limits and safety-device capabilities |

Not every field is required on every part. A component must expose the subset that actually governs its behaviour and constraints.

---

## 6. Simulation system contracts and cross-system dependencies

### 6.1 Engine

The engine model must ultimately resolve:

- Cylinder geometry, compression ratio and mechanical limits.
- Airflow and cylinder filling across RPM/load.
- Fuel mass flow, injection timing and mixture.
- Combustion efficiency, ignition timing and knock.
- Friction and accessory losses.
- Exhaust energy and pumping losses.
- Thermal state and component loads.
- Crankshaft torque as a function of RPM, load, environmental conditions and component condition.

A component's effect must enter through the physical property it changes. For example, a head-flow upgrade changes the flow-capacity curve; a piston change changes the mechanical limit and possibly mass/compression geometry; it must not simply add a fixed horsepower value.

Factory calibration may be retained to anchor baseline vehicles to known peak output, but calibration must not erase the real consequences of installed parts. Calibration scope, data provenance and interpolation behaviour must be documented and tested.

### 6.2 Forced induction

A turbo model should progress towards coupled compressor/turbine operation:

- Compressor pressure ratio and corrected mass flow from a compressor map.
- Compressor efficiency and charge-air temperature.
- Turbine flow, expansion ratio, efficiency and exhaust backpressure.
- Turbo shaft power balance and rotational inertia.
- Wastegate/bypass control.
- Intercooler heat rejection and pressure drop.
- Over-speed, over-temperature, surge and choke limits.
- Transient boost response caused by shaft acceleration, not an arbitrary RPM bonus.

Mechanical superchargers must use the appropriate drive model and parasitic crankshaft power. Roots and centrifugal designs must not be modelled as exhaust-driven turbochargers.

The current first-order boost response is an interim approximation only. It may be kept as a fallback model for parts without sufficient data, but must be labelled as estimated and must not masquerade as a compressor-map simulation.

### 6.3 Fuel and combustion

Fuel delivery must be checked against actual required fuel flow under the current airflow, fuel type, pressure differential, voltage and injector dead time. A build must be able to expose the actual limiting component.

ECU controls must influence mixture and ignition at the relevant operating point. Excessively lean mixtures, insufficient fuel pressure, high charge temperature and excessive ignition advance must produce specific protection or stress consequences.

### 6.4 Cooling and lubrication

Thermal models must use generated heat, flow, heat capacity and heat rejection rather than a single after-race penalty. Oil pressure and coolant/oil temperature must influence bearing, piston, turbocharger and head-gasket limits.

### 6.5 Drivetrain

Torque must pass through the installed clutch, gearbox, differential and shafts with their own limits and losses. A component can become the limiting element even when the engine can produce more torque.

The model should support:
- Clutch torque capacity and slip heat.
- Flywheel/shaft/wheel inertia.
- Gear ratio, final drive and shift interruption.
- Gear/synchroniser/dog load and wear.
- Differential torque distribution and locking behaviour.
- Driveline efficiency and mechanical failure limits.

### 6.6 Chassis, tyre and aero

The current longitudinal model is a useful base but must evolve from aggregate axle grip towards per-wheel load, tyre slip and suspension response. Tyre grip depends nonlinearly on vertical load, slip, temperature, pressure, compound and wear.

Suspension setup must change dynamic load distribution and tyre contact, not only static centre-of-gravity height. Aero components must change drag, lift/downforce and aero balance as functions of speed and configuration.

### 6.7 Constraint resolution

The compiler and runtime model must expose the active limiting chain. Example:

\`\`\`
Engine airflow
   -> required fuel flow
      -> injector / pump capability
         -> allowed lambda
            -> combustion torque
               -> clutch capacity
                  -> gearbox / shaft rating
                     -> tyre contact force
                        -> vehicle acceleration
\`\`\`

A limit in one subsystem must propagate to downstream output. A component that has no material effect on any equation, operating limit, mass property or failure mode is not yet a meaningful simulation component.

---

## 7. ECU architecture

The scalar ECU settings currently in the project are a prototype. The target ECU calibration is map-based and versioned.

### 7.1 Required map groups

**Fuel**
- Target lambda versus RPM/load.
- Injector characterisation and dead time.
- Fuel pressure target/compensation.
- Cranking, transient enrichment and fuel cut where relevant.

**Ignition**
- Ignition timing versus RPM/load.
- Knock correction and recovery.
- Launch retard strategy.
- Temperature and fuel-quality compensation.

**Boost**
- Target boost versus RPM.
- Target boost by gear.
- Wastegate duty/control.
- Boost cut and overboost protection.

**Launch**
- Launch RPM.
- Launch ignition strategy.
- Launch boost target.
- Limiter strategy and clutch/gear-dependent behaviour.

**Safety**
- Overboost.
- Lean mixture.
- Knock.
- Oil pressure.
- Coolant temperature.
- Oil temperature.
- Intake-air temperature.
- Fuel pressure.
- Component speed/temperature/load limits.

### 7.2 ECU requirements

- Map axes, interpolation and units must be explicit.
- Map values must be clamped to hardware capability.
- ECU must not create capability that the installed hardware does not possess.
- Protection events must be observable and logged.
- Diagnostic messages must identify the sensor/limit and the action taken.
- ECU base maps supplied with hardware must be distinct from the player's current calibration.
- A hardware change must invalidate or revalidate dependent maps, not silently erase unrelated calibrations.

---

## 8. Progressive wear, stress and damage

Stage 6 must separate three concepts:

### Wear
Gradual loss of service life. Examples: clutch friction material, bearing clearance, tyre tread, oil degradation and valve-spring fatigue.

### Stress
Current or accumulated demand relative to a component's capability. Examples: cylinder pressure, rod load, shaft speed, oil-film condition, clutch slip energy, gear tooth load and turbo temperature.

### Damage
Persistent loss of integrity caused by operation outside a limit or by a defined failure event. Damage must remain until repaired/replaced.

A component condition record should eventually hold fields such as:

\`\`\`ts
interface ComponentCondition {
  wear: number;
  damage: number;
  fatigue: number;
  operatingHours?: number;
  cycles?: number;
  lastFailure?: string;
}
\`\`\`

Exact normalisation and units are to be specified per component family. Avoid a universal percentage if a component needs clearance, crack length, remaining thickness or another meaningful unit.

Damage rules must be causal:
- Detonation and excessive cylinder pressure load pistons, rods, bearings and head-gasket interfaces.
- Oil starvation affects bearings and rotating assemblies.
- Coolant loss/overheat affects head/block sealing and lubrication.
- Turbo overspeed and excessive temperature affect rotating assembly/bearings.
- Clutch slip energy heats and wears friction surfaces.
- Gearshift shock and torque spikes load gear teeth, dog rings and shafts.
- Tyre slip/temperature/load affect tread and carcass life.

A correctly specified and tuned vehicle must be capable of repeated hard drag passes without arbitrary failures. Wear rates must be tuned to gameplay, but physical triggers and failure logic must remain explainable.

Legacy aggregate condition must migrate to conservative component-level starting conditions. Do not invent precise past component damage that the old save never recorded.

---

## 9. Vehicle Lab requirements

Vehicle Lab is the engineering interface for understanding a build. It must be a projection of the same compiled build and simulation data used in racing.

Required tabs:

| Tab | Required output |
|---|---|
| Dyno | Torque/power curves, selected environment, active limits and comparison to factory |
| Engine Health | Oil/coolant temperature and pressure, knock, component stress, wear and damage |
| Fuel & Boost | Airflow, fuel flow, injector duty, fuel pressure, lambda, boost, compressor/turbine operating point and protection state |
| Drivetrain | Gear ratios, road speed/RPM, torque at each shaft, clutch slip/temperature, differential state and losses |
| Chassis | Axle/per-wheel loads, suspension travel, tyre pressure/temperature/slip/grip and wheelspin |
| Aero & Mass | Drag/downforce, aero balance, mass distribution and component mass contribution |
| Diagnostics | Prioritised cause-and-effect messages with measured value, limit, affected component and corrective action |

Diagnostics examples:

- “Injector capacity is limiting fuel delivery at 5,800 RPM.”
- “Fuel pressure differential falls below the injector calibration range.”
- “Compressor is operating beyond its efficient flow region.”
- “Clutch slip energy has exceeded the thermal limit.”
- “First-gear tyre force is traction-limited; additional engine torque will not improve launch acceleration.”
- “Final-drive selection causes an additional shift before the 500 m finish.”

Messages must be generated from actual simulation limit flags and dependency paths, not hand-written guesses based only on part IDs.

---

## 10. Persistence, migration and multiplayer

### 10.1 Save migration

The current save data must remain readable. Migration needs to support:

- Existing career v2 records with owned/installed part IDs.
- Existing aggregate wear/fault records.
- Separate ECU v2 settings.
- Separate transmission v2 settings.
- Separate chassis v2 settings.
- Old saves missing newer fields.
- Corrupt or unknown part IDs.
- Builds that became incompatible after catalogue/schema changes.

Migration must be deterministic and idempotent. Running migration twice must produce the same final build. A migration report should identify defaulted, clamped, removed or untranslatable values.

No player's owned parts or money may be silently discarded. If a part becomes incompatible after a catalogue revision, preserve ownership; do not auto-install it. The migration policy for an already-installed but no-longer-valid part must be explicit and compensated/flagged without touching the economy design in this phase.

### 10.2 Build versioning

Keep separate versions for:
- VehicleBuild schema.
- Factory vehicle definition/catalogue revision.
- Component definition/catalogue revision.
- ECU map schema.
- Multiplayer build protocol.

A schema version alone cannot identify a changed factory vehicle or part specification.

### 10.3 Multiplayer

At minimum, the room protocol must identify the exact build schema and canonical build identity for each racer. The server must validate vehicle ID, installed parts, setup ranges, fitment and derived limits.

Do not trust a client-supplied horsepower, mass, torque or race time as proof of legality. The server should reconstruct or validate the build from authoritative catalogue data.

The implementation must choose one of:
- Server-authoritative race simulation; or
- Deterministic shared simulation with validated canonical build inputs and robust result/snapshot validation.

Until that decision is implemented, multiplayer tuning must be treated as a prototype and not as competitive anti-cheat-safe play.

Cosmetic appearance remains a separate payload, but it must reference the same vehicle/build owner and continue to be sanitised independently.

---

## 11. Implementation roadmap

Career, tournaments, rewards and economy remain untouched throughout these stages.

### Stage 1 — Audit and architecture
**Deliverable:** this file, \`docs/TUNING_OVERHAUL_SPEC.md\`.

- Complete the code audit.
- Define canonical VehicleBuild and build compiler.
- Define physical slots, part requirements and dependency graph.
- Define component provenance and units.
- Define migration and multiplayer build identity.
- Agree on simulation subsystem contracts and test plan.

**Exit criteria:** the schema, compilation pipeline, migration policy and subsystem interfaces are agreed before production implementation begins.

### Stage 2 — Engine and hardware
- Engine block and rotating assembly.
- Pistons, rods, crankshaft, bearings and compression.
- Cylinder head, ports, valves, springs and camshafts.
- Intake and exhaust flow.
- Turbochargers and mechanical superchargers.
- Fuel delivery.
- Cooling and lubrication.

**Exit criteria:** every installed engine component changes a relevant physical property; engine output and stress limits are traceable through the model; supported platform builds pass tests.

### Stage 3 — ECU
- Fuel and ignition maps.
- Boost control by RPM and gear.
- Launch control.
- Sensors and actuator capability.
- Safety protection and logged intervention.

**Exit criteria:** map validation, hardware limits and protection responses are covered by unit and integration tests.

### Stage 4 — Drivetrain
- Clutch and flywheel hardware.
- Gearboxes and gearsets.
- Differential.
- Shafts and driveline losses.
- Shift mechanics and component-specific limits.

**Exit criteria:** torque flow and limiting components are observable and tested under launch, shift and wheelspin scenarios.

### Stage 5 — Chassis
- Suspension and geometry.
- Per-wheel load and tyre model.
- Wheels and tyre construction.
- Aero.
- Mass and safety components.

**Exit criteria:** setup changes have physically consistent effects on grip, load transfer, drag/downforce, mass and race performance.

### Stage 6 — Wear and damage
- Per-component stress and wear.
- Thermal/fatigue accumulation.
- Limit-triggered damage.
- Component failures.
- Repair/replacement and legacy-condition migration.

**Exit criteria:** damage is persistent, causal, testable and not randomly punitive.

### Stage 7 — Vehicle Lab and fleet balancing
- All diagnostic tabs.
- Graphs and limit explanations.
- Whole-build comparison.
- Regression against all 30 factory vehicles.
- Compatibility and build-combination tests.
- Multiplayer build validation.
- Performance profiling.

**Exit criteria:** every supported vehicle can be built, tuned, diagnosed, raced, saved, loaded and validated without divergent configuration state.

---

## 12. Test strategy and acceptance criteria

### 12.1 Unit tests

- Component schema validation, units and provenance completeness.
- Slot occupancy, fitment, prerequisites and exclusions.
- Deterministic build compilation independent of installation order.
- Build hash stability.
- Each component's direct physical effect.
- Important cross-system dependencies.
- Operating-limit detection and protection response.
- Wear/stress/damage state transitions.
- ECU map interpolation and clamping.
- Save migration and idempotence.

### 12.2 Integration tests

- Build -> dyno -> drag run uses identical hardware and setup.
- A component change updates every dependent model.
- ECU and component defaults are merged deterministically.
- No stale build is used after a part or setup change.
- Save/load reproduces the same canonical build and derived output.
- Legacy career and tuning data migrate without losing ownership, parts or money.
- Multiplayer clients and server agree on canonical build identity and legality.

### 12.3 Fleet regression

All 30 vehicles must be included in the factory regression suite. Tests should cover:

- Stock output against cited factory peak figures where available.
- Clearly marked estimates where authoritative data is unavailable.
- Valid default configurations.
- All compatible components and representative combinations.
- Gear speed tables and transmission behaviour.
- Drag runs at 500 m and 1,000 m.
- Temperature, fuel, tyre and condition limits.
- Save/load and multiplayer build serialization.

A single generic elapsed-time band is not a substitute for vehicle-specific physical validation. Plausibility envelopes must consider power, mass, gearing, tyre, drivetrain and the declared simulation conditions.

### 12.4 Final completion criteria

The overhaul is complete only when:

- Every supported component has physical specifications and provenance.
- Fitment is based on platform and component constraints, not only broad categories.
- Build compilation is deterministic and is the sole source of derived vehicle configuration.
- There are no duplicated editable sources of truth.
- Every component effect reaches the appropriate simulation subsystem.
- Non-linear cross-system constraints are active.
- ECU maps and protections operate within installed hardware limits.
- Per-component wear, stress and damage persist.
- Legacy saves migrate safely.
- Multiplayer builds are versioned and validated.
- Vehicle Lab explains actual active limits.
- All 30 factory vehicles pass the full regression suite.

---

## 13. Stage 1 audit decision log

| Finding | Decision |
|---|---|
| 27 parts already have a basic functional effect model | Preserve stable IDs and migrate the definitions; do not treat current effects as a finished component schema |
| Broad category is used as a single replacement slot | Replace with explicit physical slot IDs and fitment rules |
| Fixed part application order | Replace with dependency/constraint resolution |
| \`currentBuild.ts\` assembles separate stores | Introduce one canonical VehicleBuild and one pure compiler |
| ECU uses scalar settings | Evolve to versioned RPM/load/gear maps and protection logic |
| Turbo has static target approximation plus provisional first-order transient boost | Audit and retain only as an explicitly provisional fallback until map/shaft model is defined |
| Transmission and tyre models already affect longitudinal simulation | Keep as foundations; expand to component-level torque paths and tyre behaviour |
| Chassis setup only exposes tyre pressure and ride height | Build a real suspension/geometry subsystem in Stage 5 |
| Wear is aggregate and race-balance driven | Preserve legacy state; replace with component-level causal condition in Stage 6 |
| Vehicle Lab has dyno and gear-speed output only | Expand after the underlying models can provide trustworthy diagnostics |
| Online protocol sends vehicle ID and look, not a complete build | Add canonical build identity and server validation before tuning is considered multiplayer-safe |

---

## 14. Known audit limitations and immediate next work

This document records the repository implementation observed at the audit baseline. It does not claim that the proposed architecture is implemented.

The user-reported shared test run at commit \`fc3b718\` passed 95 of 97 tests; the two remaining failures were in career tests and are outside this workstream. That run occurred before the later provisional transient-induction commits, so those later changes still require a fresh local regression run.

**Next code task after this specification is reviewed:** design and implement the VehicleBuild schema, migration adapter and pure build compiler in the shared package. Do not expand the parts catalogue or proceed with another isolated physics feature before that foundation is in place.
