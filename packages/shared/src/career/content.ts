/** The career: the "Northern Ten" of Moldova, their races and bosses. Only real catalogue cars and parts. */
import { applyTransmissionTuning, getDefaultTransmissionTuning } from "../vehicle/transmissionTuning.js";
import { buildVehicleWithParts, installEnginePart } from "../vehicle/partsCatalog.js";
import type { VehicleSpec } from "../vehicle/types.js";
import { getVehicleById } from "../vehicle/vehicleCatalog.js";
import type { Personality } from "./ai.js";
import { stockLook, type Look } from "./appearance.js";

/** One step of the ladder per boss of the Ten. */
export type LeagueId =
  | "sosik" | "kilat" | "liliya" | "seryi" | "kagor" | "kristian" | "winchester" | "gosling" | "dracula" | "foma";

export interface League {
  id: LeagueId;
  /** 1 for the first step, 10 for Foma. */
  tier: number;
  /** Place in the Northern Ten: 10 for the first step, 1 for Foma. */
  rank: number;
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
  look: Look;
  /** Shorter or longer final drive than factory. */
  finalDrive?: number;
  /** Work on the engine no catalogue part gives: a torque multiplier for the strongest bosses. */
  tune?: number;
}

export interface CareerEvent {
  id: string;
  leagueId: LeagueId;
  title: string;
  blurb: string;
  distanceM: 500 | 1000;
  /** The boss driver of a boss race; empty when the three rivals are drawn at random. */
  rivals: string[];
  /** RC for the first win. */
  prize: number;
  bossId?: string;
}

export interface Boss {
  id: LeagueId;
  leagueId: LeagueId;
  name: string;
  title: string;
  story: string;
  challenge: string;
  driverId: string;
}

/** Rivals of an ordinary race. The player makes four. */
export const RANDOM_RIVALS = 3;

export const BOT_NAMES: readonly string[] = [
  "Злога", "Денчик", "Олеся", "Виталик", "Женя", "Кизару", "Гриша", "Мусор", "Опер", "Кладмен", "Грязнулька",
  "Дана", "Билли", "Зелимхан", "Борат", "Ахмед", "Луи Картон", "Гучевский", "Игорек", "Тушканчик", "Джеффри",
  "Дидди", "Чичя", "Быжба", "Дима", "Сеня", "Македон", "Витя АК", "Миша Кукич", "Кончалыжник", "Георгий", "Андрюха",
];

const look = (changes: Partial<Look>): Look => ({ ...stockLook(), ...changes });

interface Step {
  id: LeagueId;
  name: string;
  races: number;
  /** How many of those races, the last ones, are over 1000 m. */
  long: number;
  /** Prize of one ordinary race; a boss leg pays twice that. Rises gently along the ladder. */
  prize: number;
  title: string;
  tagline: string;
  story: string;
  challenge: string;
  car: Omit<Driver, "id" | "name">;
}

const PARTS: Record<LeagueId, string[]> = {
  sosik: ["cold-air-intake", "sport-exhaust"],
  kilat: ["sport-exhaust", "tyres-sport"],
  liliya: [],
  seryi: ["sport-exhaust", "tyres-sport", "clutch-sport", "ported-cylinder-head", "weight-stage-2", "front-mount-intercooler"],
  kagor: ["cold-air-intake", "sport-exhaust", "turbo-kit-street", "clutch-sport", "tyres-sport", "weight-stage-1"],
  kristian: ["sport-exhaust", "camshaft-stage-3", "front-mount-intercooler", "weight-stage-3", "clutch-race", "tyres-sport"],
  winchester: ["cold-air-intake", "sport-exhaust", "turbo-stage-2", "camshaft-stage-3", "front-mount-intercooler", "weight-stage-3", "clutch-race", "tyres-drag", "sequential-gearbox"],
  gosling: ["cold-air-intake", "sport-exhaust", "turbo-kit-race", "forged-race-internals", "clutch-race", "tyres-drag", "weight-stage-2"],
  dracula: ["cold-air-intake", "sport-exhaust", "turbo-kit-race", "forged-race-internals", "nitrous-shot-50", "clutch-race", "sequential-gearbox", "tyres-drag", "weight-stage-2"],
  foma: ["cold-air-intake", "sport-exhaust", "rothman-quad-turbo", "forged-race-internals", "nitrous-shot-100", "clutch-race", "sequential-gearbox", "tyres-slick", "weight-stage-3"],
};

/** The Northern Ten, from the bottom up. */
const STEPS: readonly Step[] = [
  { id: "sosik", name: "Сосик", races: 3, long: 1, prize: 1400, title: "Голубая шестёрка",
    tagline: "Окраина Бельц, где начинают с нуля.",
    story: "Десятое место Десятки. Его «шестёрка» старая, но он знает на ней каждый болт.",
    challenge: "Задний привод: не сожгите старт.",
    car: { personality: "erratic", skill: 0.35, vehicleId: "lada-vaz-2106-16",
      parts: PARTS.sosik, look: look({ paint: "lightblue" }) } },
  { id: "kilat", name: "Килат", races: 3, long: 1, prize: 1700, title: "Жёлтый Scenic",
    tagline: "Стоянки у рынка и длинные пустые улицы.",
    story: "Семейный минивэн жёлтого цвета, над которым перестают смеяться после старта.",
    challenge: "Дизельная тяга с самых низов.",
    car: { personality: "steady", skill: 0.45, vehicleId: "renault-scenic-3-16-k4m",
      parts: PARTS.kilat, look: look({ paint: "yellow" }) } },
  { id: "liliya", name: "Лилия", races: 4, long: 1, prize: 2000, title: "Чёрный Touareg",
    tagline: "Промзона на выезде из города.",
    story: "Единственная девушка Десятки. Большой чёрный Touareg срывается с места на всех четырёх.",
    challenge: "Полный привод и автомат: на старте её не обогнать ошибками.",
    car: { personality: "steady", skill: 0.55, vehicleId: "volkswagen-touareg-7l-32-v6",
      parts: PARTS.liliya, look: look({ paint: "black" }) } },
  { id: "seryi", name: "Серый", races: 4, long: 1, prize: 2400, title: "Белая Audi",
    tagline: "Старая объездная.",
    story: "Неразговорчивый хозяин белой «сотки». Говорят, её дизель пережил трёх владельцев.",
    challenge: "Длинные передачи и ровная тяга: опасен на километре.",
    car: { personality: "technical", skill: 0.55, vehicleId: "audi-100-c4-23e-aar",
      parts: PARTS.seryi, look: look({ paint: "white" }) } },
  { id: "kagor", name: "Кагор", races: 5, long: 2, prize: 2800, title: "Чёрная Самара",
    tagline: "Ночные дворы и набережная.",
    story: "Чёрная Самара лежит почти на асфальте. Внутри неё давно не тот мотор, что был с завода.",
    challenge: "Лёгкая и злая. Нужен старт без пробуксовки.",
    car: { personality: "aggressive", skill: 0.65, vehicleId: "lada-2114-21114",
      parts: PARTS.kagor, look: look({ paint: "black", drop: "slammed" }) } },
  { id: "kristian", name: "Кристиан", races: 5, long: 2, prize: 3200, title: "Синий Passat",
    tagline: "Трасса на Единцы.",
    story: "Ездит на синем Passat и никогда не спешит, пока не загорится зелёный.",
    challenge: "Много момента. Переключайтесь вовремя.",
    car: { personality: "technical", skill: 0.7, vehicleId: "volkswagen-passat-b5-18t-aeb", tune: 1.92,
      parts: PARTS.kristian, look: look({ paint: "blue" }) } },
  { id: "winchester", name: "Винчестер", races: 6, long: 2, prize: 3600, title: "Коричневый Duster",
    tagline: "Карьеры за городом.",
    story: "Коричневый Duster с виду трактор. Четвёртое место в Десятке он занял не видом.",
    challenge: "Полный проект на дизеле.",
    car: { personality: "power", skill: 0.7, vehicleId: "dacia-duster-i-k9k", tune: 1.95, finalDrive: 3.78,
      parts: PARTS.winchester, look: look({ paint: "brown" }) } },
  { id: "gosling", name: "Гослинг", races: 7, long: 2, prize: 4100, title: "Серебряная Corolla",
    tagline: "Центр Бельц после полуночи.",
    story: "Молчит, смотрит на светофор и почти никогда не ошибается. Третий в Десятке.",
    challenge: "Идеальный старт и переключения.",
    car: { personality: "technical", skill: 0.85, vehicleId: "toyota-corolla-e120-3zzfe", tune: 2.25, finalDrive: 3.97,
      parts: PARTS.gosling, look: look({ paint: "silver" }) } },
  { id: "dracula", name: "Дракула", races: 8, long: 3, prize: 4600, title: "Серебряный E39",
    tagline: "Ночная трасса на Бричаны.",
    story: "Выезжает только ночью. Второе место в Десятке и последняя дверь перед Фомой.",
    challenge: "Очень много мощности на задних колёсах.",
    car: { personality: "power", skill: 0.85, vehicleId: "bmw-e39-520i-m54b22", tune: 1.67,
      parts: PARTS.dracula, look: look({ paint: "silver" }) } },
  { id: "foma", name: "Фома", races: 10, long: 4, prize: 5200, title: "Ваш W202",
    tagline: "Все Бельцы смотрят.",
    story: "Первый номер Десятки. Он забрал ваш W202, починил и сделал ещё злее. Патрубок тогда лопнул не сам.",
    challenge: "Лучший пилот на вашей же машине. Нужен полный проект.",
    car: { personality: "technical", skill: 1, vehicleId: "mercedes-w202-c180-m111", tune: 1.53,
      parts: PARTS.foma, look: look({ paint: "black" }) } },
];

export const LEAGUES: readonly League[] = STEPS.map((step, i) => ({
  id: step.id, tier: i + 1, rank: STEPS.length - i,
  title: step.name, tagline: step.tagline,
}));

/** The bosses' own cars. Their builds are fixed: they never follow the player's car. */
export const DRIVERS: readonly Driver[] = STEPS.map((step) => ({ id: `boss-${step.id}`, name: step.name, ...step.car }));

/** The story: the player's car, lost to Foma in the prologue and won back in the finale. */
export const HERO_CAR_ID = "mercedes-w202-c180-m111";
export const FINAL_BOSS_ID: LeagueId = "foma";
export const PROLOGUE_DISTANCE_M = 500;
/** The player's W202 before Foma got it. */
export const HERO_DRIVER: Driver = {
  id: "hero", name: "Вы", personality: "technical", skill: 0.8, vehicleId: HERO_CAR_ID,
  parts: ["cold-air-intake", "sport-exhaust", "rothman-quad-turbo", "forged-bottom-end", "clutch-race", "tyres-sport"],
  look: look({ paint: "black" }),
};
export const PROLOGUE_RIVAL: Driver = {
  id: "foma-prologue", name: "Фома", personality: "steady", skill: 0.6, vehicleId: "opel-astra-f-c16se",
  parts: ["cold-air-intake", "sport-exhaust", "turbo-kit-street", "tyres-sport", "clutch-sport"],
  look: look({ paint: "white" }),
};

const BLURBS = ["Трое местных на прямой.", "Ставки небольшие, самолюбие большое.", "Зрители уже собрались.",
  "Кто первый, того и запомнят.", "Ещё один шаг к боссу."];

export const EVENTS: readonly CareerEvent[] = STEPS.flatMap((step) => [
  ...Array.from({ length: step.races }, (_, i): CareerEvent => ({
    id: `${step.id}-${i + 1}`, leagueId: step.id, title: `Заезд ${i + 1} из ${step.races}`,
    blurb: BLURBS[i % BLURBS.length]!, distanceM: i >= step.races - step.long ? 1000 : 500, rivals: [], prize: step.prize,
  })),
  ...([500, 1000] as const).map((distanceM): CareerEvent => ({
    id: `${step.id}-boss${distanceM}`, leagueId: step.id, title: `${step.name}: ${distanceM} м`,
    blurb: "Заезд с боссом один на один.", distanceM, rivals: [`boss-${step.id}`], prize: step.prize * 2, bossId: step.id,
  })),
]);

export const BOSSES: readonly Boss[] = STEPS.map((step) => ({
  id: step.id, leagueId: step.id, name: step.name, title: step.title, story: step.story,
  challenge: step.challenge, driverId: `boss-${step.id}`,
}));

export const getLeague = (id: LeagueId): League => LEAGUES.find((league) => league.id === id)!;
export const getDriver = (id: string): Driver => DRIVERS.find((driver) => driver.id === id)!;
export const getCareerEvent = (id: string | undefined): CareerEvent | undefined => EVENTS.find((item) => item.id === id);
export const getBoss = (id: string): Boss | undefined => BOSSES.find((boss) => boss.id === id);
/** A boss falls only after both of his races, 500 m and 1000 m, are won. */
export const bossEvents = (bossId: string): CareerEvent[] => EVENTS.filter((item) => item.bossId === bossId);
export const leagueEvents = (id: LeagueId): CareerEvent[] => EVENTS.filter((item) => item.leagueId === id);

/** A car with its torque scaled; far stronger cars also need tyres that can put it down. */
export function scaleTorque(vehicle: VehicleSpec, scale: number): VehicleSpec {
  const grip = Math.max(1, scale) ** 0.35;
  return {
    ...vehicle,
    torqueScale: scale,
    frontTires: { ...vehicle.frontTires, frictionCoefficient: vehicle.frontTires.frictionCoefficient * grip },
    rearTires: { ...vehicle.rearTires, frictionCoefficient: vehicle.rearTires.frictionCoefficient * grip },
  };
}

/** The exact car a driver races: catalogue base, real parts, real gearing and his own tune. */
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
  return driver.tune ? scaleTorque(vehicle, driver.tune) : vehicle;
}