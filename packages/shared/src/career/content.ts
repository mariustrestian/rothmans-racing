/** The career: four leagues, their drivers, events and bosses. Only real catalogue cars and parts. */
import { applyTransmissionTuning, getDefaultTransmissionTuning } from "../vehicle/transmissionTuning.js";
import { buildVehicleWithParts, installEnginePart } from "../vehicle/partsCatalog.js";
import type { VehicleSpec } from "../vehicle/types.js";
import { getVehicleById } from "../vehicle/vehicleCatalog.js";
import type { Personality } from "./ai.js";

export type LeagueId = "local" | "city" | "syndicate" | "elite";

export interface League {
  id: LeagueId;
  tier: 1 | 2 | 3 | 4;
  title: string;
  tagline: string;
}

export interface Driver {
  id: string;
  name: string;
  personality: Personality;
  skill: number;
  vehicleId: string;
  parts: string[];
  /** Shorter or longer final drive than factory. */
  finalDrive?: number;
}

export interface CareerEvent {
  id: string;
  leagueId: LeagueId;
  title: string;
  blurb: string;
  distanceM: 500 | 1000;
  /** Opponents; with the player the grid has three or four cars. */
  rivals: string[];
  /** RC for first place. */
  prize: number;
  /** Bosses and championships must be won; other events pass with first or second place. */
  mustWin: boolean;
  bossId?: string;
}

export interface Boss {
  id: string;
  leagueId: LeagueId;
  name: string;
  title: string;
  story: string;
  challenge: string;
  driverId: string;
}

export const LEAGUES: readonly League[] = [
  { id: "local", tier: 1, title: "Local Scene", tagline: "Парковки и промзона. Здесь вас ещё никто не знает." },
  { id: "city", tier: 2, title: "City Circuit", tagline: "Ночной город и люди, которые готовят машины всерьёз." },
  { id: "syndicate", tier: 3, title: "Midnight Syndicate", tagline: "Закрытый клуб: частные боксы, наддув и закись." },
  { id: "elite", tier: 4, title: "Elite Circuit", tagline: "Лучшие пилоты и проекты без компромиссов." },
];

const BOLT = ["cold-air-intake", "sport-exhaust", "tyres-sport"];

export const DRIVERS: readonly Driver[] = [
  // Local Scene
  { id: "sanya", name: "Санёк Гараж", personality: "erratic", skill: 0.15, vehicleId: "lada-2114-21114", parts: [] },
  { id: "petru", name: "Петру", personality: "steady", skill: 0.2, vehicleId: "dacia-duster-i-k9k", parts: [] },
  { id: "lilia", name: "Лиля", personality: "technical", skill: 0.3, vehicleId: "opel-astra-f-c16se", parts: [] },
  { id: "vlad", name: "Влад Короткий", personality: "aggressive", skill: 0.35, vehicleId: "lada-priora-21126", parts: [] },
  { id: "boss-zheka", name: "Жека", personality: "aggressive", skill: 0.55, vehicleId: "lada-2114-21114",
    parts: [...BOLT, "weight-stage-1", "clutch-sport"], finalDrive: 3.9 },
  // City Circuit
  { id: "marin", name: "Марин", personality: "steady", skill: 0.5, vehicleId: "toyota-corolla-e120-3zzfe", parts: [...BOLT, "weight-stage-1"] },
  { id: "dasha", name: "Даша Нитро", personality: "erratic", skill: 0.5, vehicleId: "lada-priora-21126",
    parts: [...BOLT, "nitrous-shot-50", "clutch-sport"] },
  { id: "gosha", name: "Гоша", personality: "technical", skill: 0.55, vehicleId: "mercedes-w202-c180-m111",
    parts: [...BOLT, "weight-stage-1", "short-shifter"] },
  { id: "kostya", name: "Костя Дизель", personality: "power", skill: 0.5, vehicleId: "dacia-duster-i-k9k",
    parts: ["turbo-stage-1", "front-mount-intercooler", "clutch-sport", "tyres-sport"] },
  { id: "boss-irina", name: "Ирина Волк", personality: "technical", skill: 0.75, vehicleId: "opel-astra-f-c16se",
    parts: [...BOLT, "turbo-kit-street", "clutch-sport"] },
  // Midnight Syndicate
  { id: "artur", name: "Артур", personality: "power", skill: 0.65, vehicleId: "bmw-e39-520i-m54b22",
    parts: [...BOLT, "turbo-kit-street", "clutch-race", "weight-stage-1"] },
  { id: "nika", name: "Ника", personality: "technical", skill: 0.75, vehicleId: "toyota-corolla-e120-3zzfe",
    parts: [...BOLT, "supercharger-centrifugal", "clutch-race", "short-shifter", "weight-stage-1"] },
  { id: "rustam", name: "Рустам", personality: "aggressive", skill: 0.7, vehicleId: "lada-priora-21126",
    parts: [...BOLT, "turbo-kit-street", "nitrous-shot-50", "clutch-race", "weight-stage-1"] },
  { id: "boss-baron", name: "Барон", personality: "steady", skill: 0.85, vehicleId: "mercedes-w202-c180-m111",
    parts: [...BOLT, "supercharger-roots", "forged-race-internals", "nitrous-shot-50", "clutch-race", "short-shifter", "weight-stage-2"],
    finalDrive: 3.91 },
  // Elite Circuit
  { id: "maks", name: "Макс Ноль", personality: "aggressive", skill: 0.85, vehicleId: "toyota-corolla-e120-3zzfe",
    parts: ["cold-air-intake", "sport-exhaust", "turbo-kit-race", "forged-race-internals", "clutch-race", "tyres-drag", "weight-stage-2", "short-shifter"] },
  { id: "elena", name: "Елена Грин", personality: "technical", skill: 0.9, vehicleId: "bmw-e39-520i-m54b22",
    parts: ["cold-air-intake", "sport-exhaust", "supercharger-centrifugal", "forged-race-internals", "clutch-race", "tyres-drag", "weight-stage-2"] },
  { id: "timur", name: "Тимур", personality: "power", skill: 0.8, vehicleId: "mercedes-w202-c180-m111",
    parts: ["cold-air-intake", "sport-exhaust", "turbo-kit-race", "forged-race-internals", "nitrous-shot-100", "clutch-race", "tyres-drag", "weight-stage-1"] },
  { id: "boss-rothman", name: "Ротман", personality: "technical", skill: 1, vehicleId: "bmw-e39-520i-m54b22",
    parts: ["cold-air-intake", "sport-exhaust", "turbo-kit-race", "forged-race-internals", "nitrous-shot-50", "clutch-race",
      "sequential-gearbox", "tyres-drag", "weight-stage-2"], finalDrive: 3.46 },
];

const event = (id: string, leagueId: LeagueId, title: string, blurb: string, distanceM: 500 | 1000,
  rivals: string[], prize: number, mustWin = false, bossId?: string): CareerEvent =>
  ({ id, leagueId, title, blurb, distanceM, rivals, prize, mustWin, bossId });

export const EVENTS: readonly CareerEvent[] = [
  event("l1-first", "local", "Первый заезд", "Трое на парковке. Покажите, что умеете трогаться.", 500, ["sanya", "petru"], 1_100),
  event("l1-parking", "local", "Парковка у склада", "Короткая прямая и пара зрителей.", 500, ["sanya", "lilia"], 1_300),
  event("l1-night", "local", "Ночная смена", "Километр через промзону после смены.", 1000, ["petru", "lilia"], 1_600),
  event("l1-four", "local", "Местная четвёрка", "Четыре машины в ряд. Места хватит не всем.", 500, ["sanya", "lilia", "vlad"], 1_900),
  event("l1-champ", "local", "Чемпионат района", "Победитель получает право вызвать Жеку.", 1000, ["petru", "lilia", "vlad"], 2_600, true),
  event("l1-boss", "local", "Вызов Жеки", "Хозяин парковки ждёт.", 500, ["boss-zheka", "vlad", "lilia"], 2_000, true, "zheka"),
  event("c-sprint", "city", "Городской спринт", "Светофорный спринт по центру.", 500, ["marin", "dasha"], 2_600),
  event("c-industrial", "city", "Индустриальный район", "Длинная прямая между цехами.", 1000, ["gosha", "kostya"], 3_200),
  event("c-highway", "city", "Короли трассы", "Километр на объездной.", 1000, ["marin", "gosha", "dasha"], 3_800),
  event("c-eliminator", "city", "Четвёрка на вылет", "Плотная сетка, ошибаться некогда.", 500, ["dasha", "kostya", "gosha"], 4_000),
  event("c-champ", "city", "Чемпионат города", "Только первый поедет дальше.", 1000, ["marin", "gosha", "kostya"], 5_200, true),
  event("c-boss", "city", "Вызов Ирины", "Инженер, который не теряет ни одной передачи.", 1000, ["boss-irina", "gosha", "dasha"], 4_000, true, "irina"),
  event("s-private", "syndicate", "Частный трек", "Приглашение в закрытый клуб.", 500, ["artur", "nika"], 5_500),
  event("s-turbo", "syndicate", "Война турбин", "Наддув против наддува.", 1000, ["artur", "rustam"], 6_500),
  event("s-forced", "syndicate", "Испытание наддувом", "Турбины и компрессоры на одной прямой.", 500, ["nika", "rustam", "artur"], 7_500),
  event("s-champ", "syndicate", "Полночный чемпионат", "Главный кубок клуба.", 1000, ["nika", "rustam", "artur"], 10_000, true),
  event("s-boss", "syndicate", "Вызов Барона", "Председатель Синдиката выходит сам.", 1000, ["boss-baron", "nika", "rustam"], 8_000, true, "baron"),
  event("e-qualifier", "elite", "Элитная квалификация", "Слабых здесь не осталось.", 500, ["maks", "elena"], 9_000),
  event("e-killer", "elite", "Убийца суперкаров", "Километр против проектов без потолка.", 1000, ["elena", "timur"], 11_000),
  event("e-grid", "elite", "Последняя сетка", "Три лучших пилота и вы.", 500, ["maks", "elena", "timur"], 13_000),
  event("e-champ", "elite", "Элитный чемпионат", "Пропуск к финалу.", 1000, ["maks", "elena", "timur"], 18_000, true),
  event("e-boss", "elite", "Финал Rothmans", "Один заезд за имя лучшего.", 1000, ["boss-rothman", "elena", "timur"], 15_000, true, "rothman"),
];

export const BOSSES: readonly Boss[] = [
  { id: "zheka", leagueId: "local", name: "Жека", title: "Хозяин парковки", driverId: "boss-zheka",
    story: "Довёл 2114 в отцовском гараже, перебрал каждый узел и с тех пор никого не пропускает вперёд.",
    challenge: "Бросает сцепление рано и резко. Держите старт чисто и не буксуйте." },
  { id: "irina", leagueId: "city", name: "Ирина Волк", title: "Королева объездной", driverId: "boss-irina",
    story: "Инженер с мотоциклетным прошлым. Её старая Astra едет так, как не должна.",
    challenge: "Переключается без ошибок. На километре нужна и мощность, и точность." },
  { id: "baron", leagueId: "syndicate", name: "Барон", title: "Председатель Синдиката", driverId: "boss-baron",
    story: "Чёрный W202 с компрессором. Барон не торопится и почти никогда не проигрывает.",
    challenge: "Ровный старт и тяга с низов. Без серьёзного наддува не подходите." },
  { id: "rothman", leagueId: "elite", name: "Ротман", title: "Легенда круга", driverId: "boss-rothman",
    story: "Никто не знает его настоящего имени. Его E39 видели все, а догнали единицы.",
    challenge: "Лучший пилот игры на лучшей машине. Нужен полный проект и чистый заезд." },
];

export const getLeague = (id: LeagueId): League => LEAGUES.find((league) => league.id === id)!;
export const getDriver = (id: string): Driver => DRIVERS.find((driver) => driver.id === id)!;
export const getCareerEvent = (id: string | undefined): CareerEvent | undefined => EVENTS.find((item) => item.id === id);
export const getBoss = (id: string): Boss | undefined => BOSSES.find((boss) => boss.id === id);
export const leagueEvents = (id: LeagueId): CareerEvent[] => EVENTS.filter((item) => item.leagueId === id);

/** The exact car a driver races: catalogue base, real parts, real gearing. */
export function buildDriverVehicle(driver: Driver): VehicleSpec {
  const base = structuredClone(getVehicleById(driver.vehicleId)!);
  let parts: string[] = [];
  for (const id of driver.parts) parts = installEnginePart(base, parts, id);
  let vehicle = buildVehicleWithParts(base, parts).vehicle;
  if (driver.finalDrive) {
    vehicle = applyTransmissionTuning(vehicle, { ...getDefaultTransmissionTuning(vehicle), finalDriveRatio: driver.finalDrive });
  }
  vehicle = structuredClone(vehicle);
  vehicle.engine.ecu.launchControlEnabled = true;
  return vehicle;
}
