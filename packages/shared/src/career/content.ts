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
  { id: "elite", tier: 4, title: "Elite Circuit", tagline: "Лучшие пилоты города. Наверху сидит Фома." },
];

const BOLT = ["cold-air-intake", "sport-exhaust", "tyres-sport"];

/** One rival per car, under the same name in every league; Foma alone has had two cars. */
export const DRIVERS: readonly Driver[] = [
  // Local Scene
  { id: "sanya", name: "Саня Чёрный", personality: "erratic", skill: 0.15, vehicleId: "lada-2114-21114", parts: [] },
  { id: "petru", name: "Винчестер", personality: "steady", skill: 0.2, vehicleId: "dacia-duster-i-k9k", parts: [] },
  { id: "vlad", name: "Саня Опер", personality: "aggressive", skill: 0.35, vehicleId: "lada-priora-21126", parts: [] },
  { id: "boss-zheka", name: "Саня Чёрный", personality: "aggressive", skill: 0.55, vehicleId: "lada-2114-21114",
    parts: [...BOLT, "weight-stage-1", "clutch-sport"], finalDrive: 3.9 },
  // City Circuit
  { id: "marin", name: "Гослинг", personality: "steady", skill: 0.5, vehicleId: "toyota-corolla-e120-3zzfe", parts: [...BOLT, "weight-stage-1"] },
  { id: "dasha", name: "Саня Опер", personality: "erratic", skill: 0.5, vehicleId: "lada-priora-21126",
    parts: [...BOLT, "nitrous-shot-50", "clutch-sport"] },
  { id: "kostya", name: "Винчестер", personality: "power", skill: 0.5, vehicleId: "dacia-duster-i-k9k",
    parts: ["turbo-stage-1", "front-mount-intercooler", "clutch-sport", "tyres-sport"] },
  { id: "boss-irina", name: "Фома", personality: "technical", skill: 0.75, vehicleId: "opel-astra-f-c16se",
    parts: [...BOLT, "turbo-kit-street", "clutch-sport"] },
  // Midnight Syndicate
  { id: "artur", name: "Влад Дракула", personality: "power", skill: 0.65, vehicleId: "bmw-e39-520i-m54b22",
    parts: [...BOLT, "turbo-kit-street", "clutch-race", "weight-stage-1"] },
  { id: "nika", name: "Гослинг", personality: "technical", skill: 0.75, vehicleId: "toyota-corolla-e120-3zzfe",
    parts: [...BOLT, "supercharger-centrifugal", "clutch-race", "short-shifter", "weight-stage-1"] },
  { id: "rustam", name: "Саня Опер", personality: "aggressive", skill: 0.7, vehicleId: "lada-priora-21126",
    parts: [...BOLT, "turbo-kit-street", "nitrous-shot-50", "clutch-race", "weight-stage-1"] },
  { id: "boss-baron", name: "Влад Дракула", personality: "steady", skill: 0.85, vehicleId: "bmw-e39-520i-m54b22",
    parts: ["cold-air-intake", "sport-exhaust", "turbo-kit-race", "forged-race-internals", "nitrous-shot-50", "clutch-race",
      "sequential-gearbox", "tyres-drag", "weight-stage-2"], finalDrive: 3.46 },
  // Elite Circuit
  { id: "maks", name: "Гослинг", personality: "aggressive", skill: 0.85, vehicleId: "toyota-corolla-e120-3zzfe",
    parts: ["cold-air-intake", "sport-exhaust", "turbo-kit-race", "forged-race-internals", "clutch-race", "tyres-drag", "weight-stage-2", "short-shifter"] },
  { id: "elena", name: "Влад Дракула", personality: "technical", skill: 0.9, vehicleId: "bmw-e39-520i-m54b22",
    parts: ["cold-air-intake", "sport-exhaust", "supercharger-centrifugal", "forged-race-internals", "clutch-race", "tyres-drag", "weight-stage-2"] },
  { id: "timur", name: "Саня Опер", personality: "power", skill: 0.8, vehicleId: "lada-priora-21126",
    parts: ["cold-air-intake", "sport-exhaust", "turbo-kit-race", "forged-race-internals", "nitrous-shot-100", "clutch-race", "tyres-drag", "weight-stage-1"] },
  // Your old W202, rebuilt by Foma.
  { id: "boss-rothman", name: "Фома", personality: "technical", skill: 1, vehicleId: "mercedes-w202-c180-m111",
    parts: ["cold-air-intake", "sport-exhaust", "turbo-kit-race", "forged-race-internals", "nitrous-shot-100", "clutch-race",
      "sequential-gearbox", "tyres-drag", "weight-stage-2"], finalDrive: 3.91 },
];

/** The story: the player's car, lost to Foma in the prologue and won back in the finale. */
export const HERO_CAR_ID = "mercedes-w202-c180-m111";
export const FINAL_BOSS_ID = "rothman";
export const PROLOGUE_DISTANCE_M = 500;
/** The player's W202 before Foma got it. */
export const HERO_DRIVER: Driver = {
  id: "hero", name: "Вы", personality: "technical", skill: 0.8, vehicleId: HERO_CAR_ID,
  parts: ["cold-air-intake", "sport-exhaust", "tyres-sport", "supercharger-centrifugal", "clutch-race"],
};
export const PROLOGUE_RIVAL: Driver = {
  id: "foma-prologue", name: "Фома", personality: "steady", skill: 0.6, vehicleId: "opel-astra-f-c16se",
  parts: [...BOLT],
};

const event = (id: string, leagueId: LeagueId, title: string, blurb: string, distanceM: 500 | 1000,
  rivals: string[], prize: number, mustWin = false, bossId?: string): CareerEvent =>
  ({ id, leagueId, title, blurb, distanceM, rivals, prize, mustWin, bossId });

export const EVENTS: readonly CareerEvent[] = [
  event("l1-first", "local", "Первый заезд", "Трое на парковке. Покажите, что умеете трогаться.", 500, ["sanya", "petru"], 1_100),
  event("l1-parking", "local", "Парковка у склада", "Короткая прямая и пара зрителей.", 500, ["sanya", "vlad"], 1_300),
  event("l1-night", "local", "Ночная смена", "Километр через промзону после смены.", 1000, ["petru", "vlad"], 1_600),
  event("l1-four", "local", "Местная четвёрка", "Четыре машины в ряд. Места хватит не всем.", 500, ["sanya", "petru", "vlad"], 1_900),
  event("l1-champ", "local", "Чемпионат района", "Победитель получает право вызвать Саню Чёрного.", 1000, ["vlad", "petru", "sanya"], 2_600, true),
  event("l1-boss", "local", "Саня Чёрный: 500 м", "Хозяин парковки ждёт.", 500, ["boss-zheka", "vlad", "petru"], 2000, true, "zheka"),
  event("l1-boss2", "local", "Саня Чёрный: 1000 м", "Хозяин парковки ждёт.", 1000, ["boss-zheka", "vlad", "petru"], 2000, true, "zheka"),
  event("c-sprint", "city", "Городской спринт", "Светофорный спринт по центру.", 500, ["marin", "dasha"], 2_600),
  event("c-industrial", "city", "Индустриальный район", "Длинная прямая между цехами.", 1000, ["marin", "kostya"], 3_200),
  event("c-highway", "city", "Короли трассы", "Километр на объездной.", 1000, ["marin", "kostya", "dasha"], 3_800),
  event("c-eliminator", "city", "Четвёрка на вылет", "Плотная сетка, ошибаться некогда.", 500, ["dasha", "kostya", "marin"], 4_000),
  event("c-champ", "city", "Чемпионат города", "Только первый поедет дальше.", 1000, ["kostya", "marin", "dasha"], 5_200, true),
  event("c-boss", "city", "Фома и его Astra: 500 м", "Первая машина Фомы снова на старте.", 500, ["boss-irina", "marin", "dasha"], 4000, true, "irina"),
  event("c-boss2", "city", "Фома и его Astra: 1000 м", "Первая машина Фомы снова на старте.", 1000, ["boss-irina", "marin", "dasha"], 4000, true, "irina"),
  event("s-private", "syndicate", "Частный трек", "Приглашение в закрытый клуб.", 500, ["artur", "nika"], 5_500),
  event("s-turbo", "syndicate", "Война турбин", "Наддув против наддува.", 1000, ["artur", "rustam"], 6_500),
  event("s-forced", "syndicate", "Испытание наддувом", "Турбины и компрессоры на одной прямой.", 500, ["nika", "rustam", "artur"], 7_500),
  event("s-champ", "syndicate", "Полночный чемпионат", "Главный кубок клуба.", 1000, ["nika", "rustam", "artur"], 10_000, true),
  event("s-boss", "syndicate", "Влад Дракула: 500 м", "Хозяин ночного клуба выходит сам.", 500, ["boss-baron", "nika", "rustam"], 8000, true, "baron"),
  event("s-boss2", "syndicate", "Влад Дракула: 1000 м", "Хозяин ночного клуба выходит сам.", 1000, ["boss-baron", "nika", "rustam"], 8000, true, "baron"),
  event("e-qualifier", "elite", "Элитная квалификация", "Слабых здесь не осталось.", 500, ["maks", "elena"], 9_000),
  event("e-killer", "elite", "Убийца суперкаров", "Километр против проектов без потолка.", 1000, ["elena", "timur"], 11_000),
  event("e-grid", "elite", "Последняя сетка", "Три лучших пилота и вы.", 500, ["maks", "elena", "timur"], 13_000),
  event("e-champ", "elite", "Элитный чемпионат", "Пропуск к финалу.", 1000, ["maks", "elena", "timur"], 18_000, true),
  event("e-boss", "elite", "Реванш с Фомой: 500 м", "Ваш W202 против вас.", 500, ["boss-rothman", "elena", "timur"], 15000, true, "rothman"),
  event("e-boss2", "elite", "Реванш с Фомой: 1000 м", "Ваш W202 против вас.", 1000, ["boss-rothman", "elena", "timur"], 15000, true, "rothman"),
];

export const BOSSES: readonly Boss[] = [
  { id: "zheka", leagueId: "local", name: "Саня Чёрный", title: "Хозяин парковки", driverId: "boss-zheka",
    story: "Без него к Фоме не подобраться: Чёрный решает, кого пускают в город. Свою 2114 он перебрал до болта.",
    challenge: "Бросает сцепление рано и резко. Держите старт чисто и не буксуйте." },
  { id: "irina", leagueId: "city", name: "Фома", title: "Первая машина: Opel Astra F", driverId: "boss-irina",
    story: "Та самая Astra, против которой вы потеряли W202. Фома выкатил её с турбиной, чтобы проверить, чего вы теперь стоите.",
    challenge: "Переключается без ошибок. На километре нужна и мощность, и точность." },
  { id: "baron", leagueId: "syndicate", name: "Влад Дракула", title: "Хозяин полночного клуба", driverId: "boss-baron",
    story: "E39, которая выезжает только ночью. Только Дракула может дать вам вызов на лучшего гонщика города.",
    challenge: "Очень много мощности. Без серьёзного проекта не подходите." },
  { id: "rothman", leagueId: "elite", name: "Фома", title: "Лучший гонщик города", driverId: "boss-rothman",
    story: "Он забрал ваш W202, починил и сделал ещё злее. Патрубок тогда лопнул не сам. Пора вернуть машину.",
    challenge: "Лучший пилот на вашей же машине. Нужен полный проект и два чистых заезда." },
];

export const getLeague = (id: LeagueId): League => LEAGUES.find((league) => league.id === id)!;
export const getDriver = (id: string): Driver => DRIVERS.find((driver) => driver.id === id)!;
export const getCareerEvent = (id: string | undefined): CareerEvent | undefined => EVENTS.find((item) => item.id === id);
export const getBoss = (id: string): Boss | undefined => BOSSES.find((boss) => boss.id === id);
/** A boss falls only after both of his races, 500 m and 1000 m, are won. */
export const bossEvents = (bossId: string): CareerEvent[] => EVENTS.filter((item) => item.bossId === bossId);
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
