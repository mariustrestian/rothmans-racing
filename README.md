# Rothmans Racing

A browser-based 2D drag-racing and vehicle-tuning simulator.

## Current milestone: Vehicle Architecture v0.1

The repository now contains:

- `apps/client` — Phaser 4 + Vite browser client.
- `apps/server` — Colyseus multiplayer foundation.
- `packages/shared` — Phaser-independent vehicle contracts, validation and first-pass engine simulation.

The Garage opens the Engineering Lab. The lab now links to the component catalogue and an ECU calibration screen with a live dyno preview.

## Vehicle model included in v0.1

- Engine geometry: cylinder count, displacement, bore, stroke, compression ratio and RPM limits.
- Induction: naturally aspirated or turbocharged configuration, boost ramp, compressor efficiency and intercooler effectiveness.
- Cylinder head and camshaft parameters.
- Fuel injectors, fuel density, duty-cycle limit and stoichiometric AFR.
- ECU calibration: boost target, full-load lambda, high-load ignition advance, rev limiter and launch-control target.
- Simplified ignition-efficiency and knock-risk estimates, with fuel and hardware limits still applied.
- Engine condition and basic hot-oil derating.
- Chassis mass, driver/fuel mass, weight distribution and aerodynamic properties.
- Gear ratios, final drive, drivetrain efficiency and clutch capacity/condition.
- Front/rear tire dimensions, compound, pressure, temperature and tread health.

## Important simulation limitation

The first dyno implementation is an engineering approximation intended for gameplay iteration. It uses the four-stroke BMEP torque relationship, a simplified volumetric-efficiency curve, turbo pressure/charge-temperature estimation, approximate head-flow capacity and injector-flow limits. It is **not** a full combustion, CFD, knock, exhaust-pulse or turbo shaft-inertia simulation, and its sample output has not yet been calibrated against a real dyno sheet.

The sample vehicle is deliberately fictional and temporary. It will be replaced when the initial real-car list is supplied.

## Requirements

- Node.js 22.12+ (Node 26 LTS is the selected project runtime).
- npm 10+.
- VS Code (recommended).

## Install / update dependencies

From the repository root:

```bash
npm install --allow-git=all
```

The `--allow-git=all` flag is required in environments where npm blocks the Colyseus dependency fetched from GitHub. It applies only to this install command.

## Run client and server

```bash
npm run dev
```

This builds the shared simulation package, then starts:

- Client: http://localhost:5173
- Colyseus server: http://localhost:2567

Use **GARAGE** from the main menu to open the Engineering Lab.

## Публикация в интернете (Render)

Комнаты хранятся в памяти сервера, поэтому нужен один постоянно работающий процесс. Функции Vercel для этого не подходят: игроки одной комнаты могут попасть на разные экземпляры. Один веб-сервис Render отдаёт и игру, и комнаты.

1. Зарегистрируйтесь на render.com через GitHub.
2. New → Web Service → репозиторий `rothmans-racing`.
3. Branch: `feature/drag-racing-scene-input` (или `main` после объединения PR). Runtime: Node. Instance type: Free.
4. Build Command: `npm ci --include=dev && npm run build`
5. Start Command: `node apps/server/dist/index.js --play`
6. Environment: `NODE_VERSION` = `22`. Нажмите Deploy.

Адрес вида `https://….onrender.com` можно отправлять кому угодно: любой игрок создаёт свою комнату. Бесплатный сервис засыпает через 15 минут без обращений и просыпается около минуты. При перезапуске и обновлении комнаты пропадают.

Локально то же самое запускает `npm run play` (http://localhost:5173).

## Сетевые гонки

- 2–4 игрока, только на своих машинах, с их деталями и состоянием.
- Дружеский заезд: без денег, топлива и износа.
- Заезд на деньги: ставка 100–5000 RC с каждого, призы на выбор хозяина комнаты: «победитель забирает всё» или «сбалансированный» (банк делится по местам: 2:1:0 на троих, 3:2:1:0 на четверых; вдвоём весь банк получает первый; доли не доехавших делятся между финишировавшими в той же пропорции). Ставка списывается на старте, машина тратит топливо и изнашивается. Если не финишировал никто, оставшиеся получают ставки назад. При обрыве связи ставка сгорает.
- Карьера и баланс хранятся в браузере игрока, поэтому их можно подделать. Для честной экономики нужны аккаунты и хранение на сервере.

## Звук

Звук мотора синтезируется в браузере (`apps/client/public/audio/engine-processor.js`), записей нет: учитываются обороты, газ, число цилиндров, дизель или бензин, турбина, компрессор, спортивный выхлоп и холодный впуск, есть отсечка, закись и визг шин. Кнопка 🔊 в заезде выключает звук. Нужен `https` или `localhost`: по адресу вида `http://192.168.x.x` игра будет без звука. Это приближение, а не точная копия конкретных моторов.

## Validation commands

```bash
npm run typecheck
npm run test:shared
npm run build
```

## Architecture rules

1. Phaser is responsible for rendering and input presentation, not authoritative vehicle simulation.
2. Vehicle simulation math lives in `packages/shared` and must remain independent of Phaser/browser APIs.
3. In online races, clients send validated driver inputs; the server owns race state and results.
4. The server, not the browser, will validate currency, vehicle ownership, wagers and rewards.
5. The shared package is built before client/server startup so both can consume the same model implementation.

## Planned development order

1. Foundation and project tooling.
2. Vehicle data model and component compatibility. **(initial model implemented)**
3. Engine simulation and dyno curves. **(first approximation implemented; calibration pending)**
4. Transmission, clutch and gear ratios.
5. Tire grip, launch, traction and vehicle dynamics.
6. Garage upgrades, part installation and visual part swapping.
7. Single-player race loop and AI opponents.
8. Career, economy, repairs and tournaments.
9. Online lobbies, wagers, authoritative races and tournament brackets.
10. Persistence, authentication, deployment and polish.

## Current milestone: Component Catalogue & Installation v0.2

The prototype now has a first modular engine-parts catalogue in `packages/shared/src/vehicle/partsCatalog.ts`:

- GTX2867R-style turbocharger upgrade.
- 750 cc/min injector set.
- High-flow front-mount intercooler.
- Stage 2 camshaft set.
- Ported cylinder head.
- Forged piston and connecting-rod kit.

Each item has a component slot, compatibility constraints, reference mass delta, indicative catalogue value and typed effects applied to the engine model. Installing a new part in an occupied category replaces that category's currently fitted part. The effects are recalculated into the dyno curve and vehicle mass.

The client includes an Engineering Lab → Parts & Upgrades flow. The prototype build is saved in browser local storage so installed parts remain fitted after navigating between scenes or refreshing the page. Reference prices are shown for future economy balancing, but the prototype catalogue does not yet charge credits. This is local prototype storage only; authenticated server-side inventory and currency are planned for the economy milestone.

Run `npm run typecheck` and `npm run test:shared` after installing dependencies to verify the update.


## Current milestone: ECU Calibration & Responsive UI v0.3

The Engineering Lab now has an **ENGINE TUNING** entry point. ECU settings are saved independently in browser local storage and applied to both the dyno preview and the parts catalogue summary:

- Boost target is capped by the installed turbocharger's hardware boost rating.
- Full-load target lambda changes required fuel flow, so injector capacity remains a real constraint.
- High-load ignition advance affects modelled combustion efficiency and a simplified knock-risk estimate.
- The ECU rev limiter caps the calculated dyno curve below or at the mechanical redline.
- Launch-control enable state and target RPM are stored for the upcoming launch / traction simulation.

The ECU model is deliberately transparent: the ignition and knock calculations are first-pass gameplay approximations, not a calibrated knock model, individual-cylinder ignition map, or substitute for a real dyno tune. Launch-control settings are stored now; their active RPM-hold behaviour will be implemented with the launch and vehicle-dynamics milestone.

Button labels across the main menu, Engineering Lab, Parts Catalogue and ECU screen now use a shared viewport-aware sizing helper, with minimum readable text sizes and width-fit safeguards. Main menu layout also reflows on resize.

Run after updating:

```bash
npm run typecheck
npm run test:shared
npm run build
```

## Current milestone: ECU Calibration & Responsive Controls v0.3.1

The main menu, Engineering Lab, Parts Catalogue and ECU Tuning screen now share a responsive button typography helper. Button text grows on larger viewports, respects available button width, and keeps a readable minimum on compact screens. Touch-oriented button heights are increased on mobile layouts, and scenes rebuild their layout when the browser viewport changes.

The Engineering Lab's boost card now reports the active ECU boost target, not the turbocharger's hardware ceiling. The parts catalogue retains its local build persistence and the ECU screen retains independent local calibration persistence.

No new dependencies were added. Apply the patch, then run `npm run typecheck`, `npm run test:shared`, and `npm run dev`.


## Current milestone: Transmission & Driveline v0.4

The shared vehicle package now calculates the first transmission/driveline layer independently of Phaser:

- Tire rolling radius from metric tire dimensions.
- Engine RPM ↔ road speed conversion for every forward gear.
- Post-shift RPM at unchanged road speed.
- Per-gear speed at the active ECU RPM limit.
- Clutch torque capacity after clutch condition and pedal engagement.
- Clutch-capacity torque limiting and estimated slip heat rate.
- Gearbox/final-drive torque multiplication and combined driven-axle tractive force.
- Transmission-health derating and operating vehicle mass.

The client now includes a **TRANSMISSION** screen accessible from Engineering Lab. It supports local tuning of each gear ratio, final-drive ratio and clutch torque capacity, and includes an interactive driveline bench for gear selection, engine RPM, road speed and clutch engagement. Gearbox settings persist in browser local storage.

Simulation boundary: this is a static driveline calculation. It does not yet integrate wheel/tire grip, engine rotational inertia, differential behavior, tire growth, gearshift time, launch-control RPM hold, transient clutch thermal capacity or accumulated clutch wear. Tractive force is calculated before tire-grip, aerodynamic and rolling-resistance limits. These are the next vehicle-dynamics tasks.

Validation:

```bash
npm run typecheck
npm run test:shared
npm run build
```

The shared package currently has 24 automated tests covering engine, components, ECU, tire radius, gearbox kinematics, clutch capacity, torque multiplication and tuning validation.

## Current milestone: Vehicle Dynamics & Traction v0.5

The Engineering Lab now includes a **DYNAMICS** screen with an interactive longitudinal-force bench. It combines the engine model, ECU settings, installed components and gearbox tuning. The shared simulation calculates:

- Driven-axle tractive force from engine torque, clutch engagement, gear ratio and final drive.
- Longitudinal load transfer from vehicle mass, wheelbase, approximate CG height and acceleration.
- Front/rear normal loads and tyre grip estimates.
- Tyre compound operating-temperature window, inflation pressure, tread condition and road-surface grip factor.
- Aerodynamic drag (including headwind/tailwind) and rolling resistance.
- Brake force, net longitudinal force, acceleration and a traction-excess / wheelspin-risk indicator.

A small-timestep runtime integrator advances speed, distance and elapsed time and estimates tyre/clutch temperature changes. Engine RPM is still supplied by the caller; engine rotational inertia, wheel angular speed, true longitudinal slip ratio, differential torque split, suspension geometry and shift transients have not yet been integrated. The wheelspin indicator is therefore a traction-demand heuristic, not a measured slip ratio.

**Model limitation:** tyre friction factors are provisional gameplay/engineering approximations. They are not calibrated Pacejka coefficients or real tyre test data. The current model is suitable for prototyping and comparative tuning; it must be calibrated against measured vehicle and tyre data before being described as a high-fidelity simulator.

Validation: `npm run test:shared` currently runs 36 tests across engine, component, ECU, transmission and vehicle dynamics systems.

## Current milestone: Single-player race rewards & local parts economy v0.6

The first drag-racing scene now closes a basic single-player progression loop:

- Completing a 500 m event awards 350 credits; a win adds a 250-credit bonus and a draw adds 125.
- Completing a 1,000 m event awards 600 credits; a win adds a 400-credit bonus and a draw adds 200.
- False starts and timed-out races do not award completion credits.
- A new local career wallet starts with 1,000 credits and tracks completed races, wins, draws and losses.
- Engine parts must be purchased once. Purchased parts remain in inventory when removed and can be fitted to compatible cars without paying again.
- Existing installed parts are grandfathered into inventory when the parts catalogue is opened, preserving pre-economy builds.
- The garage and parts catalogue display the current balance; the parts catalogue disables purchases that the player cannot afford.

This is local browser persistence for the current single-player prototype. It is not authoritative for multiplayer, does not use a server-side account, and can be reset by clearing browser storage. Online currency, inventory validation and race rewards remain server responsibilities.

Validation commands:

```bash
npm run typecheck
npm run test:shared
npm run build
```

The browser-side economy and Phaser result flow should additionally be verified in a manual playtest: complete a win, loss and draw, reload the page, purchase a part, remove it, and fit it to another compatible car.

## Current milestone: Transient Powertrain v0.7 (stage A — audit and stabilisation)

The drag race now uses `packages/shared/src/vehicle/powertrain.ts`, integrated at 240 Hz:

- engine rotational inertia, idle control and engine braking with a closed throttle;
- slipping / locked clutch with heat and high-temperature fade, plus an anti-stall release;
- rev limiter (torque is cut at the limit, so a car can no longer keep accelerating in first gear);
- torque converter with lock-up for the BMW automatic;
- shift interruption without teleporting engine speed;
- ECU launch control while the START control is held (when enabled in engine tuning).

The earlier +35 % low-speed torque multiplier has been removed. The K9K and M54 models were re-calibrated so that every catalogue engine is within 5 % of its stated factory power and torque.

Race controls: hold the clutch (manual) or START (automatic) with throttle before the green light. With no throttle input the car is held on the line during the countdown. The time limit is 60 s.

**Limitations:** engine, wheel and converter inertia/capacity values are estimates; wheel angular speed is not simulated, so wheelspin clips tyre force without flaring engine RPM; turbo shaft lag, gearbox inertia and differential behaviour are not modelled. Clutch temperature is not yet persisted as wear.

## Current milestone: Interface redesign v0.8

- Menu, garage and tuning screens are HTML/CSS (`apps/client/src/ui/`) over the Phaser canvas; Phaser scene keys still handle routing.
- Shared top navigation with balance; tuning tabs for overview, parts, ECU, gearbox and clutch bench.
- Parts show their effect on power and torque before buying, and a purchase needs a second click.
- ECU and gearbox use sliders with live charts and can be reset to factory values.
- Race screen: progress strip, tachometer with shift zone, start lights, timing slip, side view that follows the player, touch pedals.
- The developer-only sprite preview screen was removed; the vehicle PNG assets are unchanged.

## Current milestone: Wheels, wheelspin and body motion v0.9

- The powertrain simulates a slip speed for the driven axle: the engine revs up while the tyres spin and the car gets reduced kinetic grip. Times change slightly compared with v0.7.
- Wheels rotate (with a blurred rim at speed), spinning tyres leave smoke and rubber marks.
- The body is sprung over the wheels: squat on launch, dive under braking, a jolt on gear changes. The motion is exaggerated for readability.
- Wheels are cut from the side-view PNGs at runtime; the asset files are unchanged.
- Not modelled: brake lock-up.

## Current milestone: Career and upgrade tuning v1.0

- A new career starts with one free stock car (player's choice) and 0 credits. Other cars are bought in the garage.
- Six events unlock in order; rewards accumulate in `rothmans-racing:career:v2`. Earlier v1 saves are left in storage but not imported.
- Upgrade slots: forced induction (turbo stages, turbo kits, Roots and centrifugal superchargers), nitrous, intake, exhaust, cams, head, injectors, intercooler, internals, flywheel, clutch, gearbox, tyres, weight.
- Every part changes the simulation; the tuning screen previews power, torque, mass and estimated 500 m time (`estimateDragRun`).
- Nitrous key: `F` (rebindable) or the `N₂O` touch button.
- Part figures and prices are game-balance estimates, not manufacturer data.

## Current milestone: Wear, service and breakdowns v1.1

- Currency is Rothmans Coin (RC).
- Launch control holds the chosen revs until the car catches up with them; deep wheelspin at the start loses grip, so every car has its own best launch revs.
- Each owned car has an odometer, fuel, oil, coolant, tyre, clutch and engine condition; all of them affect the simulation (`packages/shared/src/vehicle/wear.ts`).
- The Service screen refuels and replaces consumables. A free can of fuel is offered when the player cannot afford to refuel.
- Manual shifting with the throttle held wears the clutch.
- Each system (14 of them) builds up its own stress and breaks at its own limit: roughly every 6–7 races with gentle driving, every 2–3 with abuse. It can happen in the middle of a race.
- 18 faults; several can be active at once. A light fault left for 3 races turns serious: stronger effect, 2.5× repair cost.
- Turbodiesels can run away. The player has 12 s to stop, select top gear and drop the clutch on the brake; otherwise the engine is destroyed and the car cannot race until overhauled (or given a half-worn breaker's engine for all remaining money).
- Wear is applied when a run ends, including a run abandoned after the green light.
- Wear rates and prices are game-balance values.

## Current milestone: Friendly network races v1.2

- Rooms for 2–4 players with a five-character code and invitation link; the Colyseus `race` room replaces the old participant-list `lobby`.
- Race rules live in `packages/shared/src/net/race.ts` and are covered by tests.
- `npm run play` builds the game and serves client and server from one port.
- Money races (100–5000 RC, winner takes the pot, car wear), own cars only, one-tap touch shifting, `render.yaml`.
- Limitations: no reconnection after a dropped connection, no anti-cheat, a hidden browser tab pauses that player's car, no permanent hosting.

## Current milestone: Lada and Opel v1.3

Three more cars, drawn from the owner's side-view pictures (scaled to 640 px wide). All are front-wheel drive with a five-speed manual, bought later, tuned with the same parts as the Corolla and raced online.

| Car | Engine | Model output | Factory | Dealer price |
| --- | --- | --- | --- | --- |
| Lada Samara 2114 | 1.6 8V VAZ-11183 | 78 hp, 124 Nm | 81 hp, 120 Nm | 4500 RC |
| Opel Astra F Hatchback | 1.6 C16SE | 98 hp, 138 Nm | 100 hp, 135 Nm | 5500 RC |
| Lada Priora | 1.6 16V VAZ-21126 | 98 hp, 146 Nm | 98 hp, 145 Nm | 6500 RC |

Each has its own engine voice (`CHARACTER` in `apps/client/src/audio/engineAudio.ts`). Limitations: the 2114 torque peak sits near 4000 rpm in the model, higher than on the real engine; masses, gear ratios and drag figures are approximations; the wheels in a picture share one radius even where perspective makes the two differ slightly.

## Current milestone: Underground Racing Circuit v2.0

The single-player career is four leagues (Local Scene, City Circuit, Midnight Syndicate, Elite Circuit) with 22 events and four bosses.

- Every event has a grid of three or four cars. Each AI driver has its own `VehicleSpec`, powertrain state, personality, reaction time and finish time (`career/ai.ts`); places come from the simulated times. Prizes: 100 / 65 / 35 / 15 % by place.
- An event is cleared by finishing first or second; championships and bosses require first place.
- Beating a boss rolls four sealed tokens (RC, full service voucher, free upgrade voucher, the boss's car with its parts). The order is rolled once and saved; exactly two can be opened; each tap is stored at once.
- Vouchers are spent by hand on any owned car: service from the Service screen, upgrade from the parts catalogue. They are used up only on success.
- Content and rules: `packages/shared/src/career/` (`content.ts`, `state.ts`, `ai.ts`), tests in `packages/shared/tests/career.test.mjs`.
- Saves keep the `rothmans-racing:career:v2` key. Old saves keep cars, parts, condition and money; old event wins map to the new ones; no boss rewards are granted retroactively.

Known limitations:

- A winnable path was checked with a simulated ideal driver, without wear and service costs. Dacia Duster and Toyota Corolla stopped at "The Final Grid" in that check (greedy part buying); the Dacia is too slow for the Elite league even fully built, so another car is needed.
- RC piles up in the late game (roughly 90–120 thousand unspent in the check).
- Elite times depend heavily on a spooled launch and well-timed nitrous.
- Saves live in the browser only and can be edited by the player.
- Reputation gives a rank title only; it does not unlock anything.

The free first car is always one of the three weakest stock cars by simulated peak power (`starterVehicles`). With the expanded catalogue, the current choices are Dacia 1310 1.4, VAZ-2106 1.6 and Lada 2114. The choice is derived from the catalogue, not hard-coded.

## Rival balancing (v2.1)

Career rivals are matched to the car the player brings and to career progress (`career/balance.ts`). Each rival keeps its car and parts, and its torque (plus tyre grip when stronger) is scaled until its simulated time hits a target:

- first four events: 17 / 14 / 12 / 10 % slower than the player's car, so any stock car can clear them;
- later: the margin falls from 7 % to about 0.5 %, and the target follows the player's car only by 75 %, so upgrades still matter.

Wear is ignored when matching, so servicing the car stays worthwhile. A boss car won from a token keeps its catalogue parts without the race scaling. Checked with simulated drivers only.

## Сюжет и боссы

Пролог: гонка на машину с Фомой, из-за подрезанного топливного патрубка W202 достаётся ему. Дальше игрок берёт простую машину и идёт по четырём лигам: Саня Чёрный (2114), Фома (Astra F, первая машина), Влад Дракула (E39) и финал — Фома на W202. Каждый босс — два заезда, 500 и 1000 м. Победа в финале возвращает W202.

Выход, перезагрузка или закрытие страницы после зелёного считаются поражением с расходом топлива и износом. Ставка сетевого заезда списывается на старте и при обрыве связи не возвращается.

Сервер не моделирует машины сам: он отбрасывает только невозможные времена. Полностью авторитетная физика на сервере пока не реализована.

## Внешний вид машины (v2.2)

«Тюнинг → Внешний вид»: цвет кузова и мат, диски и их цвет, тонировка, занижение, наклейки,
неон, спойлеры и воздухозаборники. Всё покупается за RC отдельно для каждой машины; купленное
ставится повторно бесплатно. Вид виден в меню, в гараже, в гонке и соперникам в сетевой комнате.

- Только косметика: на скорость и управление не влияет.
- Исходные PNG не меняются: всё рисуется поверх в canvas (`apps/client/src/race/paintCar.ts`).
- Для первых семи автомобилей используются вручную размеченные маски в `apps/client/src/assets/appearanceMasks.ts`; дополнительные PNG используют профильные маски, обрезанные по исходной прозрачности спрайта.
- Геометрия колёс первых семи машин измерена отдельно; для новых спрайтов добавлены нормализованные макеты в `apps/client/src/assets/wheelGeometry.ts`. Их можно уточнять независимо по каждому PNG.
- Новые профильные маски — первоначальная аппроксимация. Перед выпуском нужно визуально проверить границы окон, фар и кузова для каждой машины.
- Соперники карьеры и Фома в прологе ездят на заводских машинах.


## Расширение автопарка: 23 новых автомобиля

В каталоге теперь 30 автомобилей. Дополнительные 23 модели лежат в
`apps/client/public/assets/vehicles/racing/additional/` и подключены к
`packages/shared/src/vehicle/additionalVehicleCatalog.ts`.

Добавлены: Mercedes-Benz SLS AMG, Mercedes-AMG GT 43, Audi 100 C4, BMW E36 325i,
Chevrolet Camaro 2SS, Dacia 1310 1.4, Mercedes-AMG G 63, Volkswagen Golf III GTI 16V,
Honda Civic EK4 VTi, Lamborghini Huracán LP610-4, Mitsubishi Lancer Evolution VIII,
BMW M5 F90, Renault Mégane III, Shelby GT500, Nissan Skyline R34 25GT Turbo,
Škoda Octavia I 1.8T, Volkswagen Passat B5 1.9 TDI, Audi RS6 Avant C7,
Renault Scénic III 1.5 dCi, Subaru Impreza WRX GD, Volkswagen Touareg I 3.0 TDI,
VAZ-2106 1.6 и Mercedes-Benz S 500 W140.

Дизельные: Dacia Duster 1.5 dCi, Audi 100 C4 2.5 TDI, Passat B5 1.9 TDI, Scénic III 1.5 dCi, Touareg 3.0 TDI.

- Для каждого автомобиля добавлены двигатель, геометрия цилиндров, модельные параметры наполнения и топлива, масса, привод, КПП, передаточные числа и шины.
- Заводские мощность и момент в паспорте автомобиля не являются автоматическим результатом симуляции. BMEP, VE, потоки ГБЦ, длительность распредвалов, инерция, сцепление шин и некоторые передаточные числа — расчётные стартовые значения для упрощённой модели.
- Новые машины подключены к ценам автосалона, начальному пробегу и объёму бака в `packages/shared/src/career/state.ts`.
- Все 23 PNG зарегистрированы в `vehicleSprites.ts`; новые машины получают профильные маски стайлинга и нормализованную геометрию колёс.
- Первичный отдельный валидатор новых спецификаций проверил 23 записи: геометрия рабочего объёма, порядок передач и основные числовые диапазоны прошли. `npm run typecheck` и `npm run build` после интеграции проходят.

## Охлаждение (Tuning Overhaul, этап 2)

«Тюнинг → Детали → Охлаждение»: алюминиевый радиатор и масляный радиатор. В гонке кнопка
«Приборы» показывает температуру антифриза и масла и давление масла, а при перегреве появляется
предупреждение. Значения охлаждения игровые, не заводские. Заметнее всего они на турбосборках
на 1000 м; тепло между заездами не накапливается.
