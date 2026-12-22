# Shared game contracts

This package is reserved for contracts shared by the browser client and authoritative server.

Planned modules:

- `vehicle` — vehicle specification and installed component identifiers.
- `engine` — engine configuration, sensors and dyno output contracts.
- `transmission` — clutch, gear and final-drive configuration.
- `race` — race settings, player inputs and replicated race state.
- `economy` — server-validated currency and wager commands.

Keep simulation math independent from Phaser and browser APIs so the same implementation can run in local tests and on the authoritative game server.

## Vehicle dynamics and traction model

`vehicleDynamics.ts` estimates longitudinal force balance from the existing engine/driveline model. It includes axle load transfer, surface grip, tyre compound temperature window, pressure and tread condition, aerodynamic drag, rolling resistance, braking and a small-step runtime integrator. The tyre grip coefficients are game-model approximations and are not calibrated to real tyre test data.


## Vehicle Dynamics & Traction v0.5

`vehicleDynamics.ts` is a Phaser-independent longitudinal force model. It consumes the output of the existing driveline torque calculation and estimates tyre grip at each axle from road surface, tyre compound, pressure, tread health and tyre temperature. It iterates acceleration and longitudinal load transfer, then calculates aero drag, rolling resistance, braking force and net acceleration.

`stepVehicleDynamics` provides a fixed-small-timestep integrator for speed, distance, elapsed time and provisional tyre/clutch thermal state. It intentionally receives engine RPM and crankshaft torque from the caller; engine inertia, wheel angular velocity, physical slip ratio, differential torque split, suspension kinematics and gearshift transients remain future work. The wheelspin-risk output is a traction-demand heuristic, not a measured slip ratio.

All tyre grip and thermal factors are provisional gameplay approximations; they are not calibrated tyre test data.
