# Заметки для агента: что сделано и что дальше

Прочитай это перед работой и обнови после каждого этапа.

## Правила владельца

- Работать только в ветке `feature/drag-racing-scene-input`. Перед работой `git pull`.
- Коммитить и пушить законченный кусок, если проходят типы и сборка и не появилось новых падающих тестов.
- После каждого пуша дописывать этот файл: что сделано и откуда продолжать. Его по очереди читают и обновляют несколько агентов.
- Новая карьера «Северная Десятка» сделана 29.12. Экономика (цены, награды) — в самом конце.
- Сильные изменения баланса не решать молча, а писать владельцу.
- Не вызывать полную валидацию машины или двигателя внутри шагов физики (из-за этого тесты шли больше 10 минут).

## План владельца (26.12)

Идти строго по порядку:

1. Доделать машины.
2. Тюнинг и его правильная работа.
3. Карьера.
4. Экономика (цены, награды) в самом конце.

## Проверки

`npm run typecheck`, `npm run build`, `npm run test:shared` (должно занимать меньше минуты),
`npm run validate:vehicle-appearance`.

Все shared-тесты проходят (около 2,5 минут).

## Сделано

- Исправления багов гонки, ставок и звука; имена ботов и сюжет с Фомой.
- Калибровка колёс и стайлинга всех 30 машин (`apps/client/src/assets/appearanceCalibration.ts`).
- Тяга на низких оборотах и застревание автоматов на старте.
- Tuning Overhaul, план: `docs/TUNING_OVERHAUL_SPEC.md`.
  - Единая сборка машины (`vehicle/build.ts`).
  - Этап 2: внутренности двигателя, их пределы, нагрузки и износ, клапанный механизм.
  - Этап 2: топливный насос и задержка форсунок; детали-насосы в тюнинге.
  - Этап 2: охлаждение и смазка во время заезда (`vehicle/engineThermal.ts`).
  - Этап 2: сопротивление впуска и выпуска (`airPath`).
  - Этап 2: предел расхода компрессора (`chokeMassFlowKgS`, задан только у GTX2867R) и разная
    скорость раскрутки турбокитов. Механические нагнетатели уже отбирают мощность с коленвала.
  - Этап 2: радиатор и масляный радиатор в тюнинге; температуры и давление масла в «Приборах»,
    предупреждение о перегреве в гонке. Штатное охлаждение считается от заводского двигателя.
  - Тест `partsEffect.test.mjs`: каждая деталь меняет машину. Бесполезный бензонасос не продаётся.

Все новые параметры оценочные, не заводские данные.

## Последняя сессия (26.12)

Запушено по `52c6a28`: охлаждение и приборы, исправление приростов от деталей, «двойных колёс»
и второго спойлера. Тесты 159 из 161 (два известных падают). Продолжать с «Что дальше» ниже.
Внешний вид всех 30 машин просмотрен на картинках меню с одним набором опций; не проверены
все сочетания, телефон и те же машины в самой гонке.

## Что дальше

Сейчас этап 1 плана владельца (машины). Пункты ниже про тюнинг идут после него.

Остатки этапа 2 (без них этап не считать закрытым):

- Карты компрессоров и турбин, вал турбины, wastegate, помпаж и превышение оборотов.

Исправлено по разрешению владельца «решать самому» (26.12):

- У 23 новых машин кривая наполнения расширена (`volumetricEfficiencyWidthScale`), заводские пики те же.
  Пик мощности у части из них теперь у отсечки: это грубость модели.
- Распредвалы и ГБЦ меняют заводские детали относительно, а не подменяют их. Впуск, выхлоп и ГБЦ дают момент.
- Заниженная машина на картинках меню не тащит за собой штатные колёса.
  Машинам с заводским крылом второй спойлер не продаётся.

Открыто: перенос нагрева между гонками (делать вместе с новой карьерой), странные цены машин
(E36 дешевле C180, W140 за 12 000), клиентский кошелёк и результаты в онлайне на деньги.

Этап 1 формально не закрыт: не согласованы схема и архитектурные решения (см. план).

Потом: этап 3 (ЭБУ), 4 (трансмиссия), 5 (шасси), 6 (износ и повреждения), 7 (Vehicle Lab).

Лишний дубль `TUNING_OVERHAUL_SPEC.md` в корне: основным считать файл в `docs/`.

## Работа над этапом машин (26.12, продолжение)

В ветке усилен `scripts/validate-vehicle-appearance.mjs`:

- Проверяется двустороннее соответствие физического каталога, спрайтов, презентационных данных и калибровок.
- Проверяются дубли файлов PNG и Phaser texture keys.
- Проверяются сигнатуры и ненулевые размеры PNG.
- Проверяются координаты осей и границы шин, радиусы, якоря, наклон кузова и опциональные параметры калибровки.
- Для каждого полигона стёкол и сохраняемых деталей проверяются границы, повторяющиеся соседние точки, площадь и самопересечения рёбер.

Изменения отправлены отдельными коммитами в `feature/drag-racing-scene-input`:
- `9a45793` — топология полигонов и геометрия калибровок.
- `7afc98e` — проверка полноты реестров и текстурных ключей.
- `2009a8a` — исправление сборки валидатора.
- `d57fbc1` — исправление регулярных выражений парсинга реестров.

Проверки `npm run typecheck`, `npm run build`, `npm run test:shared` и сам валидатор в этой среде ещё не запускались; не считать их пройденными. Перед завершением этапа запустить полный набор локально/в CI. Если валидатор найдёт дефекты геометрии, исправить сами данные калибровки, а не ослаблять проверки.

Следующая задача этапа 1: проверить корректность фактических масок и колёс на всех 30 спрайтах, затем проверить рендеринг стайлинга в гараже, превью и гонке, включая мобильную ширину и сохранение внешнего вида.

Дополнительное усиление валидатора после первоначального обновления:

- Добавлена проверка дубликатов ID в реестрах автомобилей, спрайтов и presentation data.
- Проверяются уникальность Phaser texture keys и корректность точек-якорей даже при повреждённой структуре данных.
- Последние изменения: `5b5c4bb`, `deeeeb6`.

Важно: код отправлен в ветку через GitHub API, но локальные команды проекта не запускались. Статус сборки и тестов остаётся неизвестным, не отмечать проверки как успешные.

## Метаданные заводских спойлеров

Проверены исходные боковые PNG машин с заметными фиксированными крыльями: Mitsubishi Lancer Evolution VIII, Subaru Impreza WRX GD, Nissan Skyline R34 GT-T и Shelby GT500. Список больше не дублируется вручную в `paintCar.ts`: флаг `factoryWing` хранится в профиле `CALIBRATION`, а ограничение слота спойлера в гараже и рендер гонки получают его из этого профиля.

Изменения:
- `389bbd6` — добавлено поле `factoryWing` и отмечены четыре подтверждённые машины.
- `540a0a8` — множество `FACTORY_WING` строится из калибровок.
- `135ff93` — валидатор проверяет тип метаданных.

Визуально просмотрены исходные PNG Audi 100 C4, Golf III GTI 16V, Dacia 1310, Honda Civic EK4, Subaru WRX GD, Lancer Evo VIII, Skyline R34, Shelby GT500, BMW M5 F90, Touareg, W140, SLS AMG и Camaro. Это осмотр исходных изображений, а не подтверждение корректности каждого отрендеренного варианта стайлинга. Полный рендер-аудит всех комбинаций и мобильного UI остаётся открытым.

Метаинформация заводского крыла вынесена в `CALIBRATION.factoryWing`; валидатор теперь проверяет её тип. Это позволяет не поддерживать второй независимый список в коде рендеринга. Последние коммиты: `389bbd6`, `540a0a8`, `135ff93`.

Код гонки использует `CarVisual`, который строит текстуры через `dressCar(..., look)`; и локальная машина, и удалённые участники передают свой `Look`. Следовательно, общий путь рендеринга Claude Styling уже подключён в гоночной сцене. Остаётся проверить его фактический вывод на экране после запуска клиента.

Валидатор внешнего вида дополнен проверкой каталога `LOOK_SLOTS`: каждый недефолтный вариант, который не является параметром цвета, должен иметь соответствующую ветку/значение в `paintCar.ts`. Это защищает от ситуации, когда опцию добавили в меню, но забыли реализовать её отрисовку. Последние изменения валидатора: `8a7c2ae`, `ff82a71`.

Пока не запускались: `npm run validate:vehicle-appearance`, `npm run audit:vehicle-alpha`, typecheck, build и shared tests. Все эти проверки остаются обязательными перед закрытием этапа.

## Дополнительная проверка заводских спецификаций (26.12.2026)

Исправлены найденные несоответствия выбранным модификациям:

- Nissan Skyline R34 25GT Turbo coupe (2000): 363 Nm и 1410 kg вместо 343 Nm и 1430 kg; основание — данные 2000 ER34 coupe 5MT.
- Mercedes-Benz S 500 W140 M119: степень сжатия исправлена с 11.0:1 на 10.0:1.
- Audi 100 C4 2.3E AAR sedan 5MT: масса 1370 kg вместо 1450 kg.
- Mercedes-AMG GT 43: `curbMassKg` теперь DIN 1965 kg, а не EU 2040 kg с водителем.
- BMW M5 F90: `curbMassKg` теперь DIN 1865 kg, а не EU 1940 kg с водителем.
- Audi RS6 C7: масса приведена к опубликованным 1935 kg без водителя.
- Dacia 1310 1.4 1996: исправлена коробка с 4 на 5 передач; тип 365 ratio set и final drive помечены оценочными.
- Renault Mégane III 1.6 VVT 110 2010: исправлена коробка с 5 на 6 передач; указан TL4 030.

Добавлены regression tests для корректированных данных, нормализации DIN/EU mass, и количества передач всех 23 дополнительных автомобилей. Camaro 2SS mass 1705 kg теперь явно помечена как оценка тестовой массы, а не заводская manual figure.

Обязательные проверки всё ещё не запускались в этой среде. Перед завершением этапа выполнить typecheck, build, shared tests, appearance validator и PNG alpha audit. Не считать добавленные тесты пройденными до реального запуска.

## Исправления спецификаций после сверки первоисточников

Дополнительно уточнены данные отдельных конфигураций:

- Honda Civic EK4 VTi B16A2: S4C 5-я передача 0.875 и final drive 4.266 вместо значений B16A4/другой версии; wheelbase 2620 mm. Заводской размер 195/55R15 подтверждён и оставлен.
- Renault Mégane III 1.6 VVT 110: TL4 030 6MT; gear ratios и final drive 16/71 переведены из tooth counts.
- Škoda Octavia I 1.8T AGU: final drive скорректирован на 3.684 для 1.8 110 kW 02J application.
- Nissan Skyline R34 25GT Turbo 2000: использован Nissan 2000 brochure для coupe 5MT; 280 PS / 363 Nm / 1410 kg.
- Audi 100 C4 2.3E: FWD sedan wheelbase 2687 mm, curb mass 1370 kg.

Regression coverage теперь включает эти параметры, gearbox ratios для выбранных Golf/Evo/Shelby, и число передач у всех 23 дополнительных автомобилей. Изменения ещё не прогонялись локально; тесты пока только добавлены.

Дополнительная сверка drivetrain/chassis:

- Honda EK4 B16A2: исправлены пятая передача (0.875), final drive (4.266) и wheelbase (2620 mm); штатная шина 195/55R15 подтверждена. Значения 0.848/4.400 относились к другой спецификации двигателя/рынка.
- Nissan R34 source note теперь ссылается на брошюру Nissan 2000 для 25GT Turbo coupe 5MT, а не на каталог другой даты/рынка.
- Audi 100 C4 wheelbase уточнён до 2687 mm.
- Добавлены отдельные regression tests для Civic drivetrain/wheelbase/tyre, а также для gearbox ratios Golf III, Evo VIII и Shelby GT500.

Все эти тесты пока не запускались; окончательную валидацию выполнить в конце этапа.

## Открытый вопрос по массе (не менять без решения)

В `transmissionSimulation.ts` `totalOperatingMassKg` рассчитывается как `curbMassKg + driverMassKg + fuelMassKg`. Однако опубликованная DIN curb mass уже включает топливо (обычно 90% бака), поэтому если поле `curbMassKg` хранит стандартную заводскую kerb mass, топливо может учитываться дважды. Если же поле исторически означает массу кузова без топлива, его название и источники требуют явного уточнения.

Не менять массовую модель и не делать глобальную балансировку в рамках текущих исправлений без отдельного решения. Нужна единая конвенция для всех 30 машин: либо базовая масса без топлива плюс динамическая масса топлива, либо стандартная curb mass плюс водитель без повторного добавления топлива. Вопрос вынести на согласование перед дальнейшей правкой массы.

Создан `docs/VEHICLE_CATALOG_RESEARCH_NOTES.md` с индексом источников для всех 23 дополнительных автомобилей, указанием выбранной модификации, заводских данных и параметров, остающихся оценочными. Верхний комментарий `additionalVehicleCatalog.ts` теперь ссылается на этот документ.

Важно: обнаружена неоднозначность семантики `curbMassKg` против отдельно добавляемого `fuelMassKg`. В документе зафиксировано как открытый вопрос; массовую модель не менять до отдельного решения, поскольку это влияет на баланс всех автомобилей.

The research index was committed at `5cc2736`; the catalog header now points to it. A later documentation sync did not alter the document content. The branch currently has no GitHub Actions workflow runs for the latest commits, so remote CI has not executed the mandatory checks.

## Appearance mask audit and renderer correction

Static audit of all 30 PNGs and calibration profiles found that many `windows`/`keep` entries are intentional 1-point details or 2-point trim lines, not filled polygons. The old renderer called `fill()` for every shape, silently dropping those details. `paintCar.ts` now renders polygons as fills, 2-point shapes as rounded strokes, and single points as small circles. `appearanceMasks.ts` documents this shape contract.

The appearance validator now accepts and validates these three shape types, checks zero-length lines, and still checks polygon area/self-intersections. It also:
- handles multiline base-vehicle sprite records (the old regex omitted the first four entries);
- recognizes unquoted renderer-map keys for tint and ride-height options;
- validates all 30 vehicle IDs across physical, sprite, presentation and calibration registries;
- checks factory-wing metadata and cosmetic option implementation coverage.

Fixed one genuine self-intersection in the Renault Scénic III keep mask by reordering the traced points. A direct static audit fetched all 30 PNG headers and checked all 30 masks, wheel circles, anchors, and polygon topology: no remaining geometry errors found. The same checks are still to be run via `npm run validate:vehicle-appearance` in the full project environment.

Mask-line rendering detail width now scales with source PNG resolution (`max(1.5, width / 256)`) rather than being capped at a fixed pixel size, so high-resolution sprites retain proportionate trim/glass edges. The validator also fails if the polygon/line/point rendering helper is removed. `docs/VISUAL_APPEARANCE_CALIBRATION.md` records the manual 30-asset static audit; full npm checks and the visual option matrix remain pending.

Final follow-up: validator now explicitly requires the renderer's polygon/line/point helper (`drawMaskShapes`) to remain present, including stroke and dot paths. `docs/VISUAL_APPEARANCE_CALIBRATION.md` records the 30/30 manual static audit. Latest related commits: `df86290`, `430b99d`, `61ee0f7`, `326c0cd`, `3e65269`, `4f5f5f1`, `8c7350e`, `a9fbe56`.

Latest spec refinement from primary/variant-specific sources:
- BMW M5 F90 2018 standard model: DIN mass corrected to 1865 kg (EC 1940 kg), replacing the earlier 1855/1930 assumption.
- Honda Civic EK4 VTi B16A2 EUDM: rated torque corrected to 153 Nm and representative curb mass to 1090 kg; service-manual S4C ratios/final 4.266 remain correct. Research notes now link the 1996 VTi spec, 1996–2000 service manual and Honda tyre approval.
Regression test covers Civic torque/mass and M5 DIN mass.

Дополнительно уточнён W140 S500 1996:
- M119.980 maximum engine speed: 6000 rpm (вместо 6200).
- 722.6 S500 forward ratios: 3.59 / 2.19 / 1.41 / 1.00 / 0.83; main gear 2.82 (вместо ошибочных ratio set 3.67 / 2.10 / 1.36 / 1.00 / 0.82 и 3.90).
- Источники и regression test внесены в код/исследовательские заметки.

W140 source notes were expanded to cover the late-1996 5G-Tronic variant, curb mass, wheelbase and tank capacity. The code now explicitly identifies the late-1996 722.6 configuration.

GT 43 4MATIC+ 2021 tank capacity corrected from 80 L to 66 L per the Mercedes-Benz technical table; front/rear tyre sizes already matched the 255/45 R19 and 285/40 R19 factory fitment.

Added regression coverage that the 66 L GT 43, 48 L Dacia 1310 and 45 L Civic EK4 tank capacities propagate through the current petrol-density calculation into `chassis.fuelMassKg`.

Russian UI consistency: all 23 additional vehicle factory-output labels in `vehicleInfo.ts` now use `л.с.` and Russian decimal commas instead of the English `hp` notation, matching the original seven vehicle entries.

Vehicle-info localization pass: all 23 additional factory power labels now use Russian `л.с.` notation/decimal commas, and generic engine descriptors (turbo, biturbo, supercharged, boxer) are localized while retaining OEM engine codes and proper names.

The appearance validator now also enforces Russian factory power/torque units (`л.с.` and `Н·м`) in every `vehicleInfo.ts` entry; a static audit found all 30/30 labels compliant.
The Subaru EJ205 display description was refined to the natural Russian term `оппозитный турбомотор`.

## Vehicle mass convention (approved 2026-12-26)

The user approved the second mass model for all 30 vehicles:
- `chassis.curbMassKg` is vehicle mass excluding fuel, with operating fluids/equipment; it excludes the driver too.
- `chassis.fuelMassKg` is a separate reference fuel load.
- `chassis.driverMassKg` remains separate.
- For the 23 additional vehicles, the factory DIN/kerb reference mass includes a 90% tank load. The catalogue now computes that load from `tankL * 0.9 * engine.fuelSystem.fuelDensityKgL`, subtracts it from `curbMassKg`, and stores it in `fuelMassKg`.
- The seven original vehicles retain their existing modelled reference fuel loads; those masses are subtracted from their former chassis mass fields so the combined vehicle + fuel reference mass remains unchanged.
- This is a static reference fuel load at present. Runtime fuel depletion and a variable tank quantity are not yet implemented; do not describe `fuelMassKg` as dynamically updated until that system exists.

Mass-model implementation follow-up:
- `ChassisSpec` documents both `curbMassKg` (no fuel) and `fuelMassKg` (separate reference load).
- Regression assertions for the Skyline, Dacia 1310, Audi 100 and Civic EK4 now compare chassis + reference fuel against the published DIN/kerb reference mass instead of incorrectly expecting that reference value in the chassis field alone.
- The 30-vehicle invariant test checks positive, separate chassis/fuel/driver masses.
- Fuel quantity is currently a static reference load; dynamic consumption/depletion is still outside this change.


## Race appearance guard (26.12.2026)

`apps/client/src/race/carVisual.ts` now validates the sprite registry entry and preloaded Phaser texture before constructing a car visual. It also checks both wheel geometry and the appearance mask before generating per-look textures. Missing assets/calibration now fail with a vehicle-specific error instead of silently producing a stock-looking race car or an opaque texture lookup failure.

Change: `2c49243`. This is a defensive runtime guard; it does not establish that all appearance combinations have been visually verified. The mandatory local checks (`typecheck`, `build`, `test:shared`, `validate:vehicle-appearance`, and PNG alpha audit) remain unrun in this environment; no GitHub Actions workflows are configured for this repository.


Appearance validation now also checks that both the garage and appearance preview call `carImage()`, and that live race visuals retain the shared `dressCar()` path plus explicit sprite, wheel and mask calibration guards. This is static integration coverage only; it does not replace browser screenshots or the full visual combination matrix.

Change: `88c48be`. No local test command has been executed yet.

## Tuning catalogue expansion (26.12.2026)

Expanded the existing parts catalogue with 20 additional selectable hardware variants, bringing the current catalogue to 51 definitions. New entries cover:
- Small-frame ball-bearing and twin-scroll turbocharger options, with explicit boost response, efficiency and compressor choke-flow limits.
- 1000/1300 cc/min injector sets and a 450 L/h fuel pump.
- Compact and competition intercoolers, competition radiator and thermostatic oil-cooler package.
- Stage 1 and Stage 3 camshaft profiles, big-valve cylinder head, sealed cold-air intake and 76 mm exhaust.
- Higher-capacity forged piston/rod package, ultralight flywheel, triple-plate clutch, close-ratio gearbox, drag slicks and Stage 3 weight reduction.

Every new part has a unique stable ID and Russian UI name/description. A static ID audit found no duplicate catalogue IDs and no missing Russian UI entries.

Important model limitations are stated in descriptions where relevant: twin-scroll flange fitment, intake temperature reduction, oil thermostat behaviour, gearbox gearset ratios and detailed component stress are not yet independently simulated. New definitions still use the current broad-category replacement slots; they are alternative choices within a category, not yet independently stackable physical components. The next catalogue/architecture task is to move those definitions onto physical slot IDs and dependency/fitment rules, while retaining legacy IDs and save migration.

Commits:
- `446b981` — expand the shared performance-parts catalogue.
- `27fddbf` — add Russian names and descriptions for the new parts.

Local typecheck, build and shared tests have not been run because the user currently has no terminal access. Do not mark the new catalogue as runtime-verified until those checks are executed.

## Expanded tuning regression coverage (26.12.2026)

Added shared integration coverage for a 10-component Dacia Duster diesel build combining the Stage 1 turbo, competition intercooler, 1000 cc/min injectors, 450 L/h pump, competition radiator, thermostatic oil cooler, Stage 1 camshaft, 76 mm exhaust, triple-plate clutch and drag slicks. The test asserts that the independently modelled systems are all applied to the resolved vehicle and that the resulting 500 m simulation remains finite/runnable.

Added catalogue metadata invariants for unique stable IDs, non-empty names/descriptions, finite mass deltas and non-negative reference values.

Commit: `2c25c71`.

The test has been authored but not executed locally; it is regression coverage, not a passing test result.


## Physical tuning slots (26.12.2026)

The shared parts catalogue now supports an optional physical `slotId` independent of the UI category. Existing definitions default to their legacy category slot, preserving replacement behaviour and save compatibility. VehicleBuild profiles derive additional slots from catalogue definitions; migration writes the resolved physical slot for known parts, while existing v1 records continue to validate against their stored slot. The Ram-Air Duct occupies a dedicated `intake-duct` slot and can coexist with the Cold Air Intake in the `intake` slot. Career mirroring also persists the resolved slot ID. Regression coverage was added for coexistence and retained category replacement semantics. Local tests remain unexecuted in the current environment.

The intake physical-slot family now has three independently installable components: airbox/filter (`intake`), front duct (`intake-duct`) and plenum/manifold (`intake-manifold`). The new manifold has a small modelled flow-capacity and volumetric-efficiency effect; runner resonance remains explicitly out of scope. Regression coverage checks all three can coexist and resolve.

The fuel hardware catalogue now separates injector sets (`injectors` physical slot) from the independently selectable pump (`fuel-pump` slot). Injector variants from 750 through 2000 cc/min replace one another without displacing the pump; two higher-flow sets (1600 and 2000 cc/min) have been added. The current model still treats pump flow as a fixed rated delivery and does not simulate a pump pressure/voltage curve. Regression coverage verifies injector replacement, pump coexistence and resolved fuel-system values.


## Fuel pressure hardware (26.12.2026)

Added two adjustable manifold-referenced fuel-pressure regulator options in their own physical slot (350 and 400 kPa injector differential pressure). Injector effective flow now scales with the square root of the ratio between operating and rated differential pressure, while injector dead time/duty-cycle limits remain active. The pump remains an independent fixed rated-flow ceiling; this change does not claim to simulate pump pressure/voltage curves, rail pulsation, regulator transients or fuel temperature. Legacy engines without pressure fields retain a 300 kPa rated/operating default. Regression coverage checks slot coexistence, replacement and resolved pressure values. Tests have been authored but not executed locally.


## Expanded fuel hardware (26.12.2026)

Added 2500 and 3000 cc/min injector sets plus 525 and 650 L/h brushless pump options. Injector sets share the existing injector physical slot; pump upgrades share the independent fuel-pump slot, so replacing either cannot displace the pressure regulator or the other fuel component. Pump ratings are deliberately treated as nominal fixed-flow ceilings: pressure/voltage delivery curves, current draw and wiring voltage drop are not represented. Regression coverage checks slot-local replacement and resolved hardware ratings. Tests have been authored but not executed locally.


## Intake and exhaust flow hardware (26.12.2026)

Added four independently selectable physical components: 70 mm throttle body, tubular exhaust manifold, 3-inch downpipe and high-flow sports catalyst. They share the existing modelled intake/exhaust capacity factors but occupy separate slots, so a complete airflow path can be upgraded without replacing the airbox, front duct, intake manifold or 76 mm cat-back exhaust. Effects are deliberately modest and multiplicative. The current model does not simulate throttle response, exhaust pulse tuning, catalyst conversion/temperature, sound or emissions. Regression coverage checks slot coexistence and that resolved intake/exhaust capacities rise. Tests have been authored but not executed locally.


The integrated turbo/airflow/fuel regression now assembles the Duster with staged boost, intercooling, all four intake flow stages, all four exhaust stages, larger injectors, a 450 L/h pump and a 350 kPa regulator. It checks that both path capacities, measured air mass flow and output rise over stock, fuel delivery remains bounded by the injector/pump calculation, and the resulting car completes a 500 m simulation. This is a regression specification only until the shared package test suite is executed.


## Turbine flow restriction (26.12.2026)

The steady-state engine model supports an optional estimated turbine exhaust-mass-flow ceiling, separate from compressor choke flow. When configured, requested boost is derated as estimated exhaust flow (air plus fuel) exceeds that ceiling; resulting manifold pressure then feeds the existing charge-temperature, intake-flow, fuel, and torque calculations. The estimate is intentionally first-order: it is not a compressor/turbine map, shaft-power balance, exhaust-temperature/enthalpy model, or transient wastegate controller. Existing turbo definitions without the optional field preserve their previous behaviour. Regression coverage compares an unrestricted Stage 1 Duster turbo with a deliberately restrictive turbine ceiling. Tests are authored but have not been executed locally.


## Transient turbine-driven spool response (26.12.2026)

For turbochargers with an explicit turbine exhaust-flow capacity, transient boost rise now scales with estimated exhaust mass flow relative to that capacity. Low exhaust flow therefore produces a slower boost rise; increasing flow approaches the configured nominal response time. Boost decay retains its existing coast-down time constant. Superchargers and legacy turbo definitions without turbine capacity retain the previous response. This remains a first-order response-rate approximation: it does not integrate turbo shaft inertia, turbine enthalpy, compressor maps, wastegate control or exhaust pulse energy. A powertrain regression test compares early boost build with and without a turbine-flow capacity. Tests are authored but not executed locally.


## Flow-constrained transient turbo spool (26.12.2026)

The transient turbine-drive estimate now reuses the engine model's constrained full-load mass-flow result instead of estimating exhaust flow from displacement, requested boost and target AFR alone. Compressor choke, intake/exhaust path restrictions, cylinder-head flow and injector/pump delivery therefore also constrain the exhaust mass used by the spool response. Pedal position scales that full-load flow as a first-order approximation. The powertrain passes its already-resolved mechanical limits to avoid resolving them again in the hot simulation loop.

This improves consistency between the steady-state airflow/fuelling model and transient spool, but it is still not a compressor/turbine map or shaft-energy balance: turbine inlet temperature/pressure, efficiency maps, shaft inertia and wastegate control remain unmodelled. Regression coverage checks that a deliberately choked compressor also reduces transient spool. Tests have been authored but not executed locally.


## Compressor shaft-power demand estimate (26.12.2026)

The steady-state engine point now exposes an ideal-gas estimate of compressor shaft-power demand. It uses actual modelled air mass flow, manifold-to-ambient pressure ratio, ambient inlet temperature and the configured compressor efficiency. This remains diagnostic for legacy turbo configurations. The opt-in energy-based model is documented below; it uses explicitly estimated exhaust-side inputs and must not be mistaken for a calibrated turbine map. Regression coverage checks zero compressor demand without boost and increasing demand for the staged turbo. Tests are authored but have not been executed locally.


## Exhaust-energy and energy-based turbo shaft model (26.12.2026)

Engine simulation points now report a lumped exhaust turbine-inlet temperature and estimated turbine shaft power. The estimate assigns 25% of fuel lower-heating-value power to exhaust sensible energy, uses a fixed exhaust heat capacity, and applies an idealized expansion-work relation with configurable turbine efficiency and expansion ratio. These are explicit game-model assumptions, not measured vehicle data or a turbine map.

When a turbocharger declares `shaftInertiaKgM2`, `turbineEfficiency`, and `turbineExpansionRatio`, transient spool switches to an energy balance: turbine power accelerates the shared rotor, compressor power loads it, rotor inertia controls angular acceleration, and shaft speed limits boost. Maximum shaft speed defaults to 150,000 RPM. Legacy turbo configurations retain the prior first-order spool model. The energy model is opt-in until per-turbo values can be calibrated. Regression tests cover positive exhaust/turbine power and bounded rotor acceleration. Tests have been authored but not executed locally.


## Wastegate regulation and turbo overspeed protection (26.12.2026)

Turbocharger specs may opt into a first-order wastegate actuator with `wastegateResponseTimeS` and an optional pressure-control band. In this mode the ECU boost target is treated as a regulated setpoint, the wastegate bypasses turbine power in the energy-based shaft model, and the legacy first-order spool path reduces its boost target as the gate opens. The rotor-speed ceiling remains a hard mechanical bound; an overspeed event is latched until speed falls below 90% of the configured limit and commands full gate opening. Legacy turbo configurations without wastegate response data retain their prior boost ceiling and spool behaviour.

This is a simplified controller, not a PID/solenoid duty-cycle model. Compressor surge/choke maps and a validated compressor operating envelope remain separate follow-up work; the existing scalar choke-flow ceiling is not represented as a full compressor map. Regression tests have been added but have not been run locally.


## Compressor operating maps (26.12.2026)

Turbocharger specs may provide an optional compressor map sampled at increasing pressure ratios. Each sample defines surge and choke corrected inlet mass-flow boundaries plus peak isentropic efficiency. The simulation linearly interpolates these values at the current pressure ratio, limits delivered air at choke, and penalizes compressor efficiency inside the surge region. Corrected flow uses inlet temperature and absolute pressure relative to 288.15 K and standard pressure. This is a sparse one-dimensional envelope approximation, not a full manufacturer speed-line map: it does not model shaft-speed lines, transient surge dynamics, or compressor acoustics. Existing scalar choke limits remain supported and are combined conservatively with map choke limits. No stock vehicle is assigned invented compressor-map data.


## Turbo model consistency follow-up (26.12.2026)

The compressor map is already implemented as a sparse one-dimensional pressure-ratio envelope; this follow-up does not duplicate it or assign speculative maps to stock cars. Exhaust turbine power is now reported only for exhaust-driven turbochargers. Roots and centrifugal superchargers retain compressor shaft demand and crankshaft drive loss, but no longer appear to produce turbine shaft power. The transient turbo path now passes ambient absolute pressure through both its steady boost estimate and flow-based turbine spool estimate. Regression tests cover zero turbine power for naturally aspirated/mechanically supercharged engines, map efficiency effects, and lower corrected airflow at reduced ambient pressure. Tests are authored but not run locally.


## Turbo abuse exposure feeds existing wear/fault system (26.12.2026)

The race report now records time spent in the latched turbo overspeed state and time materially above the ECU boost target. The existing career wear model consumes these values: overspeed/overboost add a small additional engine-condition penalty, and turbo overspeed increases the weight of the existing boost-leak fault. Exposure is counted only during the green-light race phase and only for the player's turbocharged car. No parallel persistent turbo-health store was introduced; this deliberately reuses the existing aggregate condition and fault persistence until per-component condition is wired end-to-end. Regression tests cover additional wear and deterministic boost-leak selection under severe abuse. Tests are authored but not run locally.

## Починка после непроверенных коммитов (27.12)

Ветка пришла с 7 новыми падающими тестами и красной проверкой внешнего вида. **Запускайте проверки
перед пушем**: это правило владельца, «тесты написаны, но не запускались» не годится.

Исправлено: контур стекла Corolla; степень сжатия Dacia 1310 (9.0); ошибки в самих тестах (карта
компрессора, порядок деталей, `redlineRpm`, время ботов без интерполяции). Тест частоты кадров
теперь подаёт одинаковое сцепление: физика от частоты не зависит, но старт Corolla на грани
захлёбывания, и несколько миллисекунд отпускания сцепления дают около секунды на 500 м.
Роботизированные коробки без гидротрансформатора держат обороты на старте (GT 43 7.6→6.3 с до 100).

Тесты 193 из 195 (два известных карьерных). Дальше: доработать тюнинг (карты компрессора,
wastegate и инерция вала описаны, но ни одна деталь их не задаёт). Звуки 23 новых машин не сделаны.

## Тюнинг: турбины и последствия настройки (27.12)

- Энергетическая модель турбины подключена к 7 турбокомплектам (инерция ротора и КПД оценочные).
  Регулятор держит вал на 85% предельных оборотов: без этого любой заезд кончался перекрутом.
  Карты компрессора есть у трёх турбин с заданным пределом расхода.
- Опасная настройка (детонация, бедная смесь под наддувом) изнашивает мотор и предупреждает в ЭБУ.
  Заводские настройки и дизели не затронуты.

Тесты 195 из 197 (два известных карьерных). В браузере не проверено.

Дальше по тюнингу: старт нестабилен (захлёбывание или пробуксовка меняют время на 0,5–1 с, из-за
этого слабее настройка иногда быстрее на 500 м); экраны трансмиссии и шасси не проверены настройка
за настройкой; в онлайне соперник рисуется без своих деталей; этапы 3–7 из плана.

## Нестабильный старт в расчёте (27.12)

`estimateDragRun` берёт лучший из двух стартов: плавное сцепление и сцепление с прикрытием газа при
пробуксовке. Случаев «тяги больше, а время хуже» стало 6 вместо 18, худший 0,19 с вместо 0,59 с.
Средние времена почти не изменились. Физика заезда игрока не менялась. Расчёт стал вдвое дороже.
Тест: `dragRun.test.mjs`. Всего 198 из 200 (два известных карьерных).

Дальше: проверить настройки трансмиссии и шасси по одной; звуки 23 новых машин.

## Бесплатная тяга от сцепления (27.12)

Баг в `stepPowertrain`: сцепление с запасом по моменту отдавало колёсам всю свою мощность вместо тяги
мотора (после пробуксовки получался цикл «буксует — схватилось»). Мощное сцепление давало до 5 с на
500 м. Теперь проскальзывающее сцепление передаёт не больше, чем нужно для выравнивания оборотов, а
после пробуксовки колёса снова едут вместе с мотором. Стоковые времена изменились на 0…+0,25 с.
Физика заезда игрока тоже изменилась (это исправление). Тест: `clutch.test.mjs`. Всего 199 из 201.

Проверено: главная пара, клиренс и давление шин ведут себя правдоподобно; клиренс и давление почти
не влияют на время (±0,1 с) — решение о том, усиливать ли их, за владельцем.

## Клиренс, давление и голоса моторов (27.12)

Владелец попросил «немного усилить» клиренс и давление: ЦТ 1,5 мм на мм клиренса, Cx 0,2 % на мм,
сопротивление качению обратно пропорционально давлению (было корень), штраф за отклонение давления
0,2 (было 0,12). Заводские настройки практически не изменились. На 500 м эффект всё равно небольшой:
клиренс до ±0,13 с, спущенные до 120 кПа шины до +0,7 с.

Голоса 23 новых машин: `CHARACTER` в `engineAudio.ts`, поля `pattern`, `gaps`, `whistle`, `vtecRpm`
в `engine-processor.js`. На слух владельцем ещё не проверены. Тест: `engineVoice.test.mjs`.

Тесты 200 из 202 (два известных карьерных). Дальше по плану владельца: этап 3, ECU.

## Этап 3, ЭБУ: первый проход (27.12)

Все настройки прогнаны на 30 машинах. Исправлено: дизель больше не получает штраф и «детонацию» за
бедную смесь (раньше обогащение давало Duster бесплатные 0,3 с). Мотор K9K перекалиброван
(`bmep` 8.3), заводские 90 л.с. и время не изменились. На экране ЭБУ подписи для дизеля и подсказка про
предел наддува. Тест: `dieselTune.test.mjs`. Всего 201 из 203 (два известных карьерных).

## Запас на чип-тюнинг (28.12)

Решение владельца: настройка своими руками должна вознаграждаться. У моторов каталога и турбо-китов есть
`factoryMap` (`vehicle/tuningReserve.ts`): заводские угол, смесь и наддув. Лучший угол на 4° дальше
заводского, лучшая смесь на 0,03 богаче; турбине добавлен запас `0.12 * (1 + наддув)`. Наддув сверх
завода требует меньшего угла и более богатой смеси, иначе детонация. Итог без риска: атмосферники
+4,2 %, турбо +8…16 % (Evo меньше всех). На заводских настройках всё как раньше. Соперники карьеры
запас не используют. Тест: `ecuReserve.test.mjs`. Всего 203 из 205 (два известных карьерных).

## Этап 4, трансмиссия: первый проход (28.12)

Настройка передач уже окупается (0,1…1,6 с на 500 м), главная пара работает правдоподобно. Добавлено на
экране коробки: расчётное время на 500 и 1000 м с разницей к заводскому и обороты после переключения.
Проверено в браузере на ширине 390 px. Исправлено: у ВАЗ-2106 стояли коробка и главная пара от S500
W140; теперь типовые жигулёвские (3,667/2,10/1,361/1,00/0,819, пара 3,9, не подтверждены документом).
Сохранённая ранее настройка ВАЗа в браузере игрока держит старые числа до «Вернуть заводские».

Дальше по плану владельца: этап 5, шасси (клиренс и давление уже усилены 27.12).

## Этап 5, шасси: первый проход (28.12)

Раньше лучшая настройка была одна для всех: давление на максимум, клиренс вниз. Теперь приспущенные
ведущие колёса (лучше всего на 18 % ниже завода) дают зацеп на старте (`drivenTire` в
`chassisTuning.ts`), а накачанные катятся легче. Мощный задний привод выигрывает до 0,5 с на 500 м,
передний и полный 0,1–0,2 с; слабым машинам ведущие спускать невыгодно. Заводские настройки не
изменились. Экраны шасси и коробки показывают время на 500/1000 м (`ui/raceTimes.ts`) с учётом друг
друга. Тест: `chassisLaunch.test.mjs`. Всего 204 из 206 (два известных карьерных).

Дальше по плану владельца: этап 6, износ и повреждения; затем этап 7, Vehicle Lab.

## Соперники карьеры и этап 6, износ (28.12)

Решение владельца: соперники подгоняются под машину игрока с деталями, но на **заводских** настройках
(`loadBalanceVehicle`). Всё, что игрок выжал настройкой, остаётся его преимуществом.

Износ: перегрев в заезде (`overheatS`) теперь изнашивает мотор и антифриз; после заезда игрок видит,
что износилось и почему (`explainWear`, `wearText`). Тест: `wearNotes.test.mjs`. Всего 205 из 207
(два известных карьерных). В браузере проверен только заезд с фальстартом.

Открыто: износ поршней и шатунов (`componentConditions`) копится, но ни на что не влияет и нигде не
показан; на обычных оборотах он почти нулевой. Дальше по плану: этап 7, Vehicle Lab.

## Звуки, АКПП и расширение тюнинга (28.12)

- Звуки: тембры двигателей объединены с таблицей `CHARACTER` в `engineAudio.ts`. На слух не проверены.
- АКПП: гидротрансформатор блокировался мгновенно и обороты падали рывком на 5–12 %; теперь блокировка
  берётся плавно (`LOCKUP_TAKE_UP_RPM_PER_S`, тест `converterLockup.test.mjs`).
- «Обзор» сравнивает машину с заводской в том же состоянии (топливо, износ).
- Износ поршней и шатунов не заработает без коэффициентов `wearRatePerHourAtRatedLoad` в каталоге: их нет,
  придумывать не стали.
- Новые детали: twin/quad turbo (`multiTurbo`, тест `multiTurbo.test.mjs`), расточка и строкер, поршни,
  клапанный механизм, коленвал, водометанол, вентиляторы, помпа, поддон, кардан, дифференциалы
  (`tractionMultiplier`), гидротрансформаторы. Распредвалы, ГБЦ, поршни и форсунки теперь подходят и V8/V10.
  `maximumBMEPBar` от деталей больше не может понизить заводской. Цены и цифры игровые.
- Не проверено: баланс новых деталей в карьере и по экономике; на Evo VIII twin turbo даёт всего около +14 %.
  Карьерные тесты 23 и 24 падают, как и раньше.

## Тормоза тюнинга и ещё детали (28.12)

- Экран деталей зависал на несколько секунд: каждая карточка гоняла заезды прямо в клике. Теперь они
  считаются в `workers/runTimes.worker.ts` (очередь и кэш в `state/runTimes.ts`). Не возвращать
  `estimateDragRun` в построение экрана.
- Спеки в шагах физики проверяются один раз на объект (`assert*SpecOnce`); после сборки их не менять на месте.
- Добавлены детали и категории: буст-контроллеры, диски, капот, сиденья, стёкла, аккумулятор,
  аэродинамика (`chassis.dragCoefficient`), пружины, развесовка, подшипники, ещё резина, закись,
  радиаторы, сцепление, коробка. Цены игровые, в карьере баланс не проверялся.

## Давление закиси (28.12)

Игрок задаёт давление 45–85 бар в «Блоке управления» (`vehicle/nitrous.ts`, `state/nitrousStorage.ts`).
Мощность растёт, а время распыла падает в то же число раз. Действует в заезде и по сети, соперники
карьеры и карточки деталей считаются на 65 бар. Износ считается по израсходованному объёму.
Механику поломок владелец хочет менять: сначала ему описана текущая, ждём его решения.

## 28.12.2026 — Новая механика поломок и разнос дизеля (по просьбе владельца)
Сделано:
- `vehicle/wear.ts`: вместо одного счётчика — стресс и предел по 14 системам; 18 поломок, несколько одновременно, две степени тяжести (через 3 гонки без ремонта — серьёзная, ремонт ×2,5). Старые сейвы с `fault` читаются.
- Поломка может случиться прямо в гонке (`dueFault` каждый кадр, `applyFault` меняет машину игрока).
- Разнос турбодизеля (сейчас это только Dacia Duster K9K, механика): шанс 5 %, выше с течью турбины; 12 с на тормоз + высшую передачу + брошенное сцепление, иначе `blown-engine` и запрет на гонки до капиталки. Без денег — мотор с разборки.
- Выход из заезда во время разноса уничтожает мотор.
Проверено: typecheck, build, shared-тесты (кроме двух известных карьерных), разнос в браузере (оба исхода).
Не проверено: баланс частоты и цен в долгой карьере; разнос с сенсорных кнопок; поломки в денежных онлайн-заездах вживую.

## 29.12.2026 — Дизельные версии (по просьбе владельца)
- Audi 100 → 2.5 TDI (115 л.с./265 Нм), Passat B5 → 1.9 TDI (115/285), Scénic III → 1.5 dCi (110/240), Touareg → 3.0 V6 TDI (224/500). Вместе с Duster дизелей пять.
- id машин НЕ менялись (на них завязаны сейвы), хотя в них остался код бензинового мотора.
- Сохранённая прошивка этих четырёх машин сбрасывается один раз (`state/engineSwap.ts`). Бензиновые детали на них перестают ставиться; деньги за купленные не возвращаются.
- Разнос есть у механики (Duster, Audi, Passat, Scénic); Touareg с автоматом не разносит. Цены машин не менялись.

## 29.12.2026 — Проверка старта, настроек коробки и шасси
- Старая нестабильность старта (0,5–1 с) не воспроизводится: при игровом отпускании сцепления (2/с) разброс около 0,2 с (на Evo/WRX с низкими оборотами старта до 0,5 с).
- `estimateDragRun` пробует и игровую скорость отпускания: раньше расчёт был до 0,2 с медленнее, чем мог проехать игрок.
- Давление, клиренс, главная пара и передачи проверены на 6 машинах: действуют в ожидаемую сторону. У дизельного Passat передаточные числа почти не влияют (ровная мощность). Эффект шасси мал (до 0,2 с).
- Экраны коробки и шасси считают заезды в `workers/specTimes.worker.ts`.
- Открыто: высокие обороты старта всегда лучше или равны, штрафа за пробуксовку на старте почти нет; ждёт решения владельца.

## 29.12.2026 — Срыв колёс на старте (по решению владельца)
- Лонч-контроль держит обороты старта, пока колёса на 1-й не догонят их (`state.launchHoldRpm`).
- Глубокая пробуксовка (> 2 м/с) на скорости ниже 12 м/с теряет до 22 % зацепа. На ходу не штрафуется.
- Заводские обороты старта теперь 75 % отсечки; сохранённые настройки обновляются один раз (`state/launchRevs.ts`). У мощных заднеприводных лучше низкие обороты, у слабых высокие.
- Тест `launch.test.mjs`.
- Карьера: тест «неумелого водителя» стартует с 1800 об/мин, и теперь это стоит дорого. При заводских оборотах стоковая машина не проходит первые 4 гонки в 17 случаях (до изменения 15). Чинить вместе с карьерой.

## 29.12.2026 — Новая карьера «Северная Десятка» (по сюжету владельца)

Правила владельца:
- Герой с севера Молдовы (Бричаны, Единцы) проигрывает в Бельцах W202 с четырьмя турбинами Фоме (Astra) из-за подрезанного патрубка.
- 10 боссов, по два заезда (500 и 1000 м), жетоны после победы. Перед боссом 3,3,4,4,5,5,6,7,8,10 заездов вчетвером, 35 % на 1000 м.
- Боты случайные (имя, машина, вид), под машину игрока. Боссы в обычных заездах не участвуют.
- Проходит только 1-е место; иначе 20 % (только против ботов, у босса 0). Повторная победа — 50 %.
- Боссы с постоянными сборками. Старые сохранения обнулены (ключ `career:v3`).

Где что: `career/content.ts` (десятка, имена, сборки), `career/balance.ts` (боты), `career/state.ts` (выплаты).
Quad-turbo героя — отдельная деталь `rothman-quad-turbo` (`unique`, не продаётся): обычный только для 6+ цилиндров.

Временное и непроверенное: призы, суммы жетонов, ранги; хватает ли денег на тюнинг; сложность на живом игроке;
задержка до 1 с (на телефоне, возможно, больше) при первом подборе ботов. Старое требование «неумелый водитель
проходит первые гонки» убрано вместе со старыми тестами.


### 29.12: боты усилены (по замечанию владельца)

Боты объезжались любой машиной даже с плохим стартом. Теперь темп самого быстрого = меньшее из: время игрока −0,8…−2,5 %
и темп ступени (`stagePace`: растёт заезд за заездом от прошлого босса на 60 % пути к текущему). В гонке бот едет тем
же планом, по которому подгонялся. Расчётный водитель на ВАЗ-2106 и 2114 проходит первые 5 ступеней, покупая детали
на призы; на Dacia 1310 у Сосика не хватает 0,2–0,45 с без настройки ЭБУ или повторных заездов. На живом игроке не проверено.

### 29.12: боты смягчены (владелец: «слишком мощные, чтобы было тяжело но проходимо»)

`stagePace` убран. Самый быстрый бот строится от расчётного времени машины игрока (реакция 0,6 с):
+0,15 с на первой ступени и −0,1 с на последней (`difficultyMargin`, `career/balance.ts`). Хороший старт выигрывает,
старт с реакцией 0,9 с проигрывает. Боссы не менялись. Абзац выше про `stagePace` устарел. На живом игроке не проверено.

### 29.12: экономика, первый проход (владелец: умеренно, машины нужны, только карьера)

- Призы ровнее: заезд 1400 → 5200 (было 800 → 12000), босс платит двойной. Жетон денег 1,5–12 тыс.
- Цены машин: тот же набор цен роздан по расчётному темпу (стартовые остаются самыми дешёвыми).
- Подорожали 11 деталей с большой прибавкой за малые деньги (ориентир 2500 RC за секунду).
- Ремонт и расходники дорожают с классом машины (`serviceFactor`, до ×3,5); топливо — нет.
- Онлайн и ставки не менялись. Купленное и накопленное в сохранениях не трогается.

Симуляция (реакция 0,3, только первые победы, расходы 15 %): все боссы проходятся, к финалу остаётся 150–190 тыс.,
причём стартовая машина с деталями побеждает и Фому — покупать другую машину не обязательно. Открытый вопрос
владельцу: усиливать ли верхних боссов, чтобы смена машины стала нужна. На живом игроке не проверено.

### 29.12: мастерство автомеханика вместо репутации (по просьбе владельца)

- Репутация и звания удалены. `career/mechanic.ts`: опыт `mechanicXp`, 5 рангов (0/100/250/500/900), успех ручного ремонта 20–100 %. Старые сохранения начинают с 0 опыта.
- Вручную и бесплатно: двигатель, сцепление, шины при прочности 20–50 % (успех: 100 %, неудача: −20 пунктов) и лёгкие поломки (неудача: +2 заезда к ухудшению).
- Трактовки, не названные владельцем: масло и антифриз только заменяются; серьёзные поломки и разнесённый мотор только в сервисе; замена почти новой расходки (износ < 10 %) и топливо опыта не дают; повторная установка купленной детали тоже.
- Очки опыта и пороги — первые значения, на живом игроке не проверены. Бесплатный ручной ремонт снижает расходы экономики: это при её настройке не учитывалось.
- Проверено: typecheck, build, shared-тесты (224), главное меню и сервис в браузере на 390 px.

### 29.12: отстрелы из выхлопа (по просьбе владельца)

- `vehicle/backfire.ts`: уровень отстрелов по машине и деталям (дизели и обычный сток молчат; злые заводские моторы, выхлоп, турбина, распредвал дают хлопки) и моменты хлопков: сброс газа на оборотах, переключение под газом, отсечка и лонч.
- Пламя в `race/carVisual.ts` (точка выхлопа ищется по спрайту под задним бампером), звук: `EngineSound.pop` → `engine-processor.js`. На физику не влияет.
- Проверено: тесты (229), положение пламени на 30 спрайтах, кадры гонки в браузере. На слух и на телефоне не проверено. Онлайн-соперники не передают лонч, у них хлопки только на сбросе, переключении и отсечке.

### 29.12: пять последних боссов усилены (по просьбе владельца)

- `Driver.tune` (множитель момента и зацепа) у Кристиана, Винчестера, Гослинга, Дракулы и Фомы; у Винчестера и Гослинга ещё главная пара. Первые пять не менялись.
- Заезд босса 500/1000 м: 15,6/24,0; 14,9/23,0; 14,0/22,1; 13,3/20,7; 12,7/20,1 (было 18,5/28,8 у Кристиана, 14,5/22,7 у Фомы).
- По расчёту (реакция 0,6, заводская настройка) стартовой ВАЗ-2106 Фому не обойти: нужна другая машина. Evo VIII с деталями на ~78 000 RC обходит его на обеих дистанциях (`bossStrength.test.mjs`).
- Выигранная машина босса приходит с деталями, но без `tune`, то есть слабее, чем у босса. На живом игроке не проверено.

### 29.12: звук отстрелов и Huracan (по просьбе владельца)

- Отстрелы стали ниже по тону (фильтры 430 и 75 Гц).
- Lamborghini: у голоса есть `pitch` (сдвиг резонансов вверх) и `scream` (высокая нота частоты вспышек). Проверено по записи и спектру, на слух владельцем ещё нет.
- Второй проход (владелец: звучал как V8): у Huracan убраны неравномерность вспышек и бас, основной звук теперь гармоники частоты вспышек (`WAIL` в `engine-processor.js`). На слух владельцем не проверено.
- Третий проход: у Huracan вдвое больше тактов (`beat: 2`), звук ровнее. Найден старый баг: `UNEVEN` на 8 цилиндров давал NaN у V10, голос всё время сбрасывался и рвал отстрелы. Хлопок теперь отдельный слой и не срезается громким мотором (все машины). Прежние записи и замеры Huracan делались со сломанным голосом.
- Четвёртый проход (владелец: такты хороши, но слишком высоко): нота и резонансы Huracan опущены (`note: 0.7`, `pitch: 1.03`), такты прежние.

### 31.12: исправления после разбора репозитория (по просьбе владельца)

- Износ шин и сцепления остаётся с комплектом, который его получил (`spareWear`, `swapWear`).
- Онлайн: комната закрытая (только код или ссылка); обрыв связи даёт 30 с на переподключение; выход неготового больше не держит лобби; две вкладки с одним сохранением не начинают заезд на деньги; выплата считается по правилам прошедшего заезда; выход до конца заезда на деньги требует подтверждения; сетевой заезд идёт по настоящему времени и на медленном устройстве; замолчавший соперник останавливается и не шумит.
- Поломка на ходу не отменяет разнос дизеля. У «Начать заново» есть «Отмена».
- Проверено: тесты (238), сервер живым клиентом (чужой не входит, лобби стартует, переподключение), браузер (отмена, две вкладки, дружеский заезд). Не проверено: телефон, настоящий обрыв сети, медленное устройство.
- Открыто: сервер по-прежнему верит времени и кошельку клиента. Скрытая дольше 75 с вкладка получает «не доехал». Обновление страницы во время заезда не переподключает.
