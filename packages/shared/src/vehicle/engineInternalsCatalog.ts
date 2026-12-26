import type {
  EngineDataField,
  EngineDataProvenance,
  EngineInternalsSpec,
  EngineSpec,
} from "./types.js";

interface EngineDimensionSource {
  provenance: EngineDataProvenance;
  /** Measurements that come from a different source than the crankshaft data. */
  rodProvenance?: EngineDataProvenance;
  crankProvenance?: EngineDataProvenance;
  rodLengthMm?: number;
  rodBigEndBoreMm?: number;
  rodSmallEndBoreMm?: number;
  pistonPinDiameterMm?: number;
  crankMainJournalMm?: number;
  crankRodJournalMm?: number;
  mainBearingOilClearanceMm?: number;
  rodBearingOilClearanceMm?: number;
  rodBearingWidthMm?: number;
  mainBearingCount?: number;
}

const sources: Record<string, EngineDimensionSource> = {
  "renault-k9k-1.5-dci": {
    provenance: {
      kind: "oem-service-manual",
      reference: "Renault Technical Note 6006A, K9K engine workshop repair manual, sections 10A-41 and 10A-44",
      url: "https://eltrasteroloco.wordpress.com/wp-content/uploads/2019/01/167475512-k9k-engine-tech-note-6006a-renault-dci-1-5-diesel-kxx-repair-manual.pdf",
      notes: "Rod length 133.75 mm; big-end bore 47.619 ±0.009 mm; 2010-era small-end bush ID 26.019 ±0.006 mm. Crank mains 48.00 ±0.01 mm; crankpins 43.97 ±0.01 mm.",
    },
    rodLengthMm: 133.75,
    rodBigEndBoreMm: 47.619,
    rodSmallEndBoreMm: 26.019,
    pistonPinDiameterMm: 26.0,
    crankMainJournalMm: 48.0,
    crankRodJournalMm: 43.97,
    mainBearingCount: 5,
  },
  "mercedes-m111-e18": {
    provenance: {
      kind: "oem-service-manual",
      reference: "Mercedes-Benz WIS BE03.10-P-1000-01A, M111 connecting-rod inspection data",
      url: "https://lemon-manuals.org.ua/Mercedes%20Benz/2003/SLK320%20Automatic/Repair%20and%20Diagnosis/Engine%20Mechanical/Mechanical/Crank%20Assembly%20--%20170%20Chassis/Test%20%26%20Adjustment%20Values/Inspection%20data%20of%20connecting%20rod%20-%20BE03.10-P-1000/Inspection%20data%20of%20connecting%20rod%20-%20BE03.10-P-1000-01A/",
      notes: "Rod big-end and centre-distance data are from the WIS connecting-rod page. Crank journal dimensions are assigned a separate WIS source below.",
    },
    crankProvenance: {
      kind: "oem-service-manual",
      reference: "Mercedes-Benz WIS BE03.20-P-1000-02A, M111 crankshaft inspection data",
      url: "https://lemon-manuals.org.ua/Mercedes%20Benz/2003/SLK320%20Automatic/Repair%20and%20Diagnosis/Engine%20Mechanical/Mechanical/Crank%20Assembly%20--%20170%20Chassis/Test%20%26%20Adjustment%20Values/",
      notes: "Main-journal and crankpin values are stored as midpoints of the M111 specification ranges.",
    },
    rodLengthMm: 154,
    rodBigEndBoreMm: 51.61,
    crankMainJournalMm: 57.9575,
    crankRodJournalMm: 47.96,
    mainBearingCount: 5,
  },
  "bmw-m54b22": {
    provenance: {
      kind: "oem-service-manual",
      reference: "BMW AG TIS, M54 connecting rods and bearings, technical data",
      url: "https://workshop-manuals.com/bmw/5_series_e39/525i_m54_sal/3_technical_data/11__engine_%28m54%29/24__connecting_rod_with_bearing/1_td__connecting_rods_and_bearings_m54/",
      notes: "M54 family: big-end eye 48.000–48.016 mm; small-end bush bore 22.005–22.010 mm. Stored midpoints. M54 B25 page is used as family reference for B22; no B22-only rod mass was published.",
    },
    rodBigEndBoreMm: 48.008,
    rodSmallEndBoreMm: 22.0075,
    mainBearingCount: 7,
  },
  "toyota-3zz-fe": {
    provenance: {
      kind: "oem-service-manual",
      reference: "Toyota 3ZZ-FE/4ZZ-FE Engine Repair Manual RM928E, Toyota Motor Corporation, 2001",
      url: "https://jdmfsm.info/Auto/Japan/Toyota/Corolla/E120%20Corolla%20Matrix%20Allex%20Runx%20%282000-2006%29/2001%20Corolla%203ZZ-FE%204ZZ-FE%20Engine%20Repair%20Manual%20%28RM928E%29.pdf",
      notes: "Crank main journal 47.988–48.000 mm, crankpin 43.992–44.000 mm, piston pin 20.004–20.013 mm. Stored range midpoints; main and rod bearing oil clearances are likewise range midpoints.",
    },
    crankMainJournalMm: 47.994,
    crankRodJournalMm: 43.996,
    pistonPinDiameterMm: 20.0085,
    mainBearingOilClearanceMm: 0.0215,
    rodBearingOilClearanceMm: 0.044,
    mainBearingCount: 5,
  },
  "vaz-21126": {
    provenance: {
      kind: "oem-service-manual",
      reference: "VAZ-21126 engine repair specifications, crankshaft journal inspection",
      url: "https://avtomechanic.ru/en/systems/troubleshooting-engine-parts-vaz-21126",
      notes: "Main journal 50.799–50.819 mm and connecting-rod journal 47.830–47.850 mm; values stored as range midpoints.",
    },
    crankMainJournalMm: 50.809,
    crankRodJournalMm: 47.84,
    mainBearingCount: 5,
  },
  "amg-m159-62-v8": {
    provenance: {
      kind: "oem-service-manual",
      reference: "Mercedes-Benz WIS AR03.20-P-4341-01AMG, crankshaft bearings, Engine 159",
      url: "https://lemon-manuals.org.ua/Mercedes%20Benz/2006/R500/Repair%20and%20Diagnosis%20%28Single%20Page%29/Engine%20Mechanical/Mechanical/Crank%20Assembly%20--%20R500/Testing%20%26%20Repair/Install%2Fgauge%20crankshaft%20bearings%20-%20AR03.20-P-4341-01AMG/",
      notes: "WIS main bearing radial clearance 0.020–0.042 mm; stored midpoint 0.031 mm. This source does not publish component masses.",
    },
    mainBearingOilClearanceMm: 0.031,
    mainBearingCount: 5,
  },
  "mercedes-m256-30-i6": {
    provenance: {
      kind: "oem-service-manual",
      reference: "Mercedes-Benz WIS BE03.20-P-1000-02M, M256 crankshaft test specifications",
      url: "https://lemon.dogeware.me/Mercedes%20Benz/2025/S580e/Repair%20and%20Diagnosis%20%28Single%20Page%29/Engine%20Mechanical/Mechanical/Crank%20Assembly%20--%20223%20Chassis/Test%20%26%20Adjustment%20Values/Test%20Specifications%20For%20Crankshaft/Test%20Specifications%20For%20Crankshaft%20-%20BE03.20-P-1000-02M/",
      notes: "Main journal 54.940–54.965 mm, rod journal 47.940–47.965 mm, and main bearing radial clearance 0.022–0.054 mm. Values stored as range midpoints.",
    },
    crankMainJournalMm: 54.9525,
    crankRodJournalMm: 47.9525,
    mainBearingOilClearanceMm: 0.038,
    mainBearingCount: 7,
  },
  "bmw-m50b25": {
    provenance: {
      kind: "oem-service-manual",
      reference: "BMW AG TIS, M50 B25 crankshaft and bearing technical data",
      url: "https://workshop-manuals.com/bmw/3_series_e36/325i_m50_coupe/3_technical_data/11__engine_%28m50%29/21__crankshaft_with_bearing/8_td__crankshaft_and_bearings_m50_b_25/",
      notes: "Crankpin standard diameter is calculated from 45.00 mm nominal minus the midpoint of the specified negative tolerance.",
    },
    rodProvenance: {
      kind: "oem-service-manual",
      reference: "BMW AG TIS, M50 B25 connecting rods and bearings technical data",
      url: "https://workshop-manuals.com/bmw/5_series_e34/525ix_m50_sal/3_technical_data/11__engine_%28m50%29/24__connecting_rod_with_bearing/3_td__connecting_rods_and_bearings_m50_b_25/",
      notes: "Big-end eye and small-end bush diameters are stored as range midpoints from the M50 B25 rod-bearing data.",
    },
    crankRodJournalMm: 44.983,
    rodBigEndBoreMm: 48.008,
    rodSmallEndBoreMm: 22.0075,
    mainBearingCount: 7,
  },
  "mitsubishi-4g63-20-turbo": {
    provenance: {
      kind: "oem-service-manual",
      reference: "Mitsubishi 4G63 Turbo Engine Workshop Manual, crankshaft and cylinder block specifications",
      url: "https://manualmachine.com/mitsubishi/4g63turbo/5875982-workshop-manual/",
      notes: "Mitsubishi workshop data lists 57.0 mm main journals and 45.0 mm crankpins.",
    },
    rodProvenance: {
      kind: "manufacturer-datasheet",
      reference: "TOMEI 4G63-compatible connecting-rod specification",
      url: "https://www.tomei-p.co.jp/manuals_data/pdf/connecting.pdf",
      notes: "150 mm rod centre distance, big-end and small-end dimensions and rod-bearing width are aftermarket replacement-rod fitment specifications, not OEM dimensions.",
    },
    crankMainJournalMm: 57.0,
    crankRodJournalMm: 45.0,
    rodLengthMm: 150.0,
    rodBigEndBoreMm: 48.0,
    rodSmallEndBoreMm: 22.0,
    rodBearingWidthMm: 21.0,
    mainBearingCount: 5,
  },
  "renault-k4m-858-16v": {
    provenance: {
      kind: "manufacturer-datasheet",
      reference: "BMY Connecting Rod Catalogue 2021, K4M/K4J family",
      url: "https://exhibitorsearch.messefrankfurt.com/images/original/mics/10000007202201/0015042897/1655708102637_BMYCAT2021.pdf",
      notes: "Replacement-rod catalogue data for K4M: centre distance 128.8 mm, big-end bore 47.614–47.625 mm and small-end bore 20.0 mm. Stored midpoint for big-end bore; not a Renault OEM mass specification.",
    },
    rodLengthMm: 128.8,
    rodBigEndBoreMm: 47.6195,
    rodSmallEndBoreMm: 20.0,
    mainBearingCount: 5,
  },
  "renault-k4m-r858-16v": {
    provenance: {
      kind: "manufacturer-datasheet",
      reference: "BMY Connecting Rod Catalogue 2021, K4M/K4J family",
      url: "https://exhibitorsearch.messefrankfurt.com/images/original/mics/10000007202201/0015042897/1655708102637_BMYCAT2021.pdf",
      notes: "Replacement-rod catalogue data for K4M: centre distance 128.8 mm, big-end bore 47.614–47.625 mm and small-end bore 20.0 mm. Stored midpoint for big-end bore; not a Renault OEM mass specification.",
    },
    rodLengthMm: 128.8,
    rodBigEndBoreMm: 47.6195,
    rodSmallEndBoreMm: 20.0,
    mainBearingCount: 5,
  },
  "nissan-rb25det-neo-25-i6": {
    provenance: {
      kind: "manufacturer-datasheet",
      reference: "TOMEI forged H-beam connecting rod kit instruction sheet, RB25DE(T) standard-dimension application",
      url: "https://www.tomei-p.co.jp/manuals_data/pdf/connecting.pdf",
      notes: "TOMEI specification lists RB25DE(T) rod centre distance 121.5 mm, 51 mm big end ×21.8 mm, 21 mm small end, 48 mm bearing ID ×17 mm, 55 mm crank main journal and 48 mm crankpin. Aftermarket replacement-part dimensions, not an OEM mass claim.",
    },
    rodLengthMm: 121.5,
    rodBigEndBoreMm: 51.0,
    rodSmallEndBoreMm: 21.0,
    crankMainJournalMm: 55.0,
    crankRodJournalMm: 48.0,
    rodBearingWidthMm: 17.0,
    mainBearingCount: 7,
  },
  "vw-abf-20-16v": {
    provenance: {
      kind: "manufacturer-datasheet",
      reference: "K1 Technologies VW ABF connecting rod application specification",
      url: "https://www.k1technologies.com/shop/connecting-rods/individual-connecting-rods/individual-connecting-rods-european/043dq16159s/",
      notes: "K1 replacement rod fitment for ABF: 159 mm centre distance, 21 mm pin and 50.611 mm big-end bore. These are aftermarket replacement dimensions, not stock rod mass or strength ratings.",
    },
    rodLengthMm: 159.0,
    rodBigEndBoreMm: 50.611,
    rodSmallEndBoreMm: 21.0,
    mainBearingCount: 5,
  },
  "vw-agu-18t-20v": {
    provenance: {
      kind: "manufacturer-datasheet",
      reference: "Integrated Engineering 1.8T engine block and stock connecting-rod technical guide",
      url: "https://performancebyie.com/blogs/ie-auto-blog/guide-building-1-8t-1997-2005-engine-block-right-first-time",
      notes: "Guide states 144 mm centre distance for stock 06A/058 1.8T rods; pin size varies by block and is not assigned here.",
    },
    rodLengthMm: 144.0,
    mainBearingCount: 5,
  },
  "vw-aeb-18t-20v": {
    provenance: {
      kind: "manufacturer-datasheet",
      reference: "Integrated Engineering 1.8T engine block and stock connecting-rod technical guide",
      url: "https://performancebyie.com/blogs/ie-auto-blog/guide-building-1-8t-1997-2005-engine-block-right-first-time",
      notes: "Guide states 144 mm centre distance for stock 06A/058 1.8T rods; pin size varies by block and is not assigned here.",
    },
    rodLengthMm: 144.0,
    mainBearingCount: 5,
  },
  "audi-crdb-40tfsi-v8": {
    provenance: {
      kind: "oem-service-manual",
      reference: "Audi 4.0L TFSI workshop manual / Audi A7 Reference Specification Book, engine codes CEUC/CRDB",
      url: "https://oemdtc.com/tsb/10243896/?pg=8",
      notes: "CRDB is listed in the Audi 4.0L TFSI reference. Main journal 65 mm and connecting-rod journal 54 mm are the standard dimensions shown for the matching 4.0L engine family.",
    },
    crankMainJournalMm: 65.0,
    crankRodJournalMm: 54.0,
    mainBearingCount: 5,
  },
  "subaru-ej205-20-boxer": {
    provenance: {
      kind: "manufacturer-datasheet",
      reference: "TOMEI forged connecting rod kit specifications, EJ20/EJ25 application",
      url: "https://www.tomei-p.co.jp/manuals_data/pdf/connecting.pdf",
      notes: "TOMEI replacement rod catalogue lists EJ20/25 130.5 mm centre distance, 55 mm big end ×21.4 mm, 23 mm small end and 52 mm rod-bearing ID. Aftermarket replacement-part dimensions, not OEM component mass.",
    },
    rodLengthMm: 130.5,
    rodBigEndBoreMm: 55.0,
    rodSmallEndBoreMm: 23.0,
    rodBearingWidthMm: 16.5,
    mainBearingCount: 5,
  },
  "vaz-2106-16-ohv": {
    provenance: {
      kind: "oem-service-manual",
      reference: "VAZ-2106 service and repair specifications, section 8.1.1 crankshaft journal diameters",
      url: "https://www.vazbook.ru/en/06/2106/power/engine/kolenchatyy-val-snyatie-i-ustanovka",
      notes: "Main journals 50.775–50.795 mm and crankpins 47.814–47.834 mm; midpoints are stored.",
    },
    crankMainJournalMm: 50.785,
    crankRodJournalMm: 47.824,
    mainBearingCount: 5,
  },
  "amg-m177-40-v8": {
    provenance: {
      kind: "oem-service-manual",
      reference: "Mercedes-Benz WIS AR03.20-P-4351MNP, Engine 177 crankshaft inspection and bearing data",
      url: "https://lemon-manuals.org.ua/Mercedes%20Benz/2021/GLS63%20AMG/Repair%20and%20Diagnosis%20%28Single%20Page%29/Engine%20Mechanical/Mechanical/Crank%20Assembly%20-%20167%20Chassis/Testing%20%26%20Repair/Remove%2FInstall%20Crankshaft/Remove%2FInstall%20Crankshaft%20-%20AR03.20-P-4351MNP/",
      notes: "Engine 177 WIS standard main journal range 63.945–63.965 mm, crankpin 51.945–51.965 mm, and main-bearing radial clearance 0.022–0.046 mm. Stored as range midpoints.",
    },
    crankMainJournalMm: 63.955,
    crankRodJournalMm: 51.955,
    mainBearingOilClearanceMm: 0.034,
    mainBearingCount: 5,
  },
  "vw-baa-32-vr6": {
    provenance: {
      kind: "oem-service-manual",
      reference: "Volkswagen 3.2L V6 BAA workshop manual, crankshaft assembly overview",
      url: "https://charm.li/Volkswagen/2004/Touareg%20%287LA%29%20V6-3.2L%20%28BAA%29/Repair%20and%20Diagnosis/Engine%2C%20Cooling%20and%20Exhaust/Engine/Cylinder%20Block%20Assembly/Crankshaft/Service%20and%20Repair/Crankshaft%2C%20Assembly%20Overview/",
      notes: "Crankshaft data for exact BAA code: seven bearing caps are identified; main journal 59.958–59.978 mm and rod journal 53.958–53.978 mm. Midpoints are stored. Journal dimensions are exact BAA workshop data.",
    },
    crankMainJournalMm: 59.968,
    crankRodJournalMm: 53.968,
    mainBearingCount: 7,
  },
  "gm-lt1-62-v8": {
    provenance: {
      kind: "derived",
      reference: "OnAllCylinders / Summit Racing Gen-V LT1 rotating assembly technical guide, inch-to-SI conversion",
      url: "https://www.onallcylinders.com/2018/02/08/lt1-2014-present-engine-specs-performance-bore-stroke-cylinder-heads-cam-specs-more/",
      notes: "Stock Gen-V LT1 rod length, wrist-pin diameter, big-end housing bore and crank journal diameters are converted from published inch dimensions using 25.4 mm/in. The guide credits Summit Racing technical contributors; values are not claimed as an official GM workshop specification.",
    },
    rodLengthMm: 154.8892,
    rodBigEndBoreMm: 56.515,
    pistonPinDiameterMm: 23.95474,
    crankMainJournalMm: 65.000,
    crankRodJournalMm: 53.34,
    mainBearingCount: 5,
  },
  "honda-b16a2-16v-vtec": {
    provenance: {
      kind: "manufacturer-datasheet",
      reference: "SCAT 2009 crankshaft and connecting-rod catalog, B16A DOHC VTEC application",
      url: "https://www.hprengines.com/uploads/2/7/4/5/2745655/scat_crank_2009.pdf",
      notes: "Aftermarket B16A connecting-rod dimensions converted from SCAT's inch table: rod length 5.290 in, big-end journal/bore 1.771 in, wrist pin 0.827 in, and big-end width 0.935 in. These describe the catalogued replacement rod application, not OEM rod mass.",
    },
    rodLengthMm: 134.366,
    rodBigEndBoreMm: 44.9834,
    pistonPinDiameterMm: 21.0058,
    rodBearingWidthMm: 23.749,
    mainBearingCount: 5,
  },
  "mercedes-m119-50-v8": {
    provenance: {
      kind: "oem-service-manual",
      reference: "Mercedes-Benz WIS RA030B1193200X, M119.971/.975/.981/.985 crankshaft fit data",
      url: "https://lemon-manuals.la/Mercedes%20Benz/1993/500SEL/Repair%20and%20Diagnosis%20%28Single%20Page%29/Engine%20Mechanical/Mechanical/Crank%20Assembly%20-%20140%20Chassis/Repair%20%26%20Adjustments/Mounting%20crankshaft%20in%20bearings%20-%20RA030B1193200X%2803-3200%29/",
      notes: "Family service data gives main journal 63.960–63.965 mm and connecting-rod journal 47.955–47.965 mm; midpoint values stored. M119.980 is a closely related 5.0-litre family variant.",
    },
    crankMainJournalMm: 63.9625,
    crankRodJournalMm: 47.96,
    mainBearingCount: 5,
  },
};

const ESTIMATE_PROVENANCE: EngineDataProvenance = {
  kind: "estimated",
  reference: "Rothmans Racing internal-mass estimator v1 (simulation input; not OEM component data)",
  notes: "Piston assembly mass estimate = 0.12 + 0.000065 × bore² kg. Connecting-rod mass estimate = 0.15 + 0.0009 × displacement-per-cylinder kg, divided 60/40 into rotating and reciprocating end masses. Unsourced rod length estimate = 1.72 × stroke. These estimates are for relative simulation only and must not be represented as measured or manufacturer specifications.",
};

function field<T>(value: T, provenance: EngineDataProvenance): EngineDataField<T> {
  return { value, provenance: { ...provenance } };
}

function mainBearingCount(engine: EngineSpec, dimensions?: EngineDimensionSource): number {
  if (dimensions?.mainBearingCount) return dimensions.mainBearingCount;
  if (engine.geometry.architecture === "boxer") return 5;
  if (engine.geometry.architecture === "v") return engine.geometry.cylinders / 2 + 1;
  return engine.geometry.cylinders + 1;
}

function reciprocatingVelocityFactor(strokeMm: number, rodLengthMm: number): number {
  const radius = strokeMm / 2_000;
  const length = rodLengthMm / 1_000;
  const samples = 128;
  let factor = 0;
  for (let index = 0; index < samples; index += 1) {
    const theta = 2 * Math.PI * (index + 0.5) / samples;
    const sine = Math.sin(theta);
    const cosine = Math.cos(theta);
    const root = Math.sqrt(length ** 2 - radius ** 2 * sine ** 2);
    const dxDTheta = radius * sine + radius ** 2 * sine * cosine / root;
    factor += dxDTheta ** 2 / samples;
  }
  return factor;
}

export function createEngineInternalsSpec(engine: EngineSpec): EngineInternalsSpec {
  const dimensions = sources[engine.id];
  const provenance = dimensions?.provenance;
  const rodProvenance = dimensions?.rodProvenance ?? provenance;
  const crankProvenance = dimensions?.crankProvenance ?? provenance;
  const cylinders = engine.geometry.cylinders;
  const bore = engine.geometry.boreMm;
  const stroke = engine.geometry.strokeMm;
  const rodLength = dimensions?.rodLengthMm ?? Math.round(stroke * 1.72 * 10) / 10;
  const pistonMassKg = Math.round((0.12 + 0.000065 * bore ** 2) * 1_000) / 1_000;
  const rodMassKg = Math.round((0.15 + 0.0009 * engine.geometry.displacementCc / cylinders) * 1_000) / 1_000;
  const rotatingRodMassKg = Math.round(rodMassKg * 0.6 * 1_000) / 1_000;
  const reciprocatingRodMassKg = Math.round((rodMassKg - rotatingRodMassKg) * 1_000) / 1_000;

  const pistons = Array.from({ length: cylinders }, (_, index) => ({
    instanceId: `${engine.id}:piston:${index + 1}`,
    massKg: field(pistonMassKg, ESTIMATE_PROVENANCE),
    ...(dimensions?.pistonPinDiameterMm !== undefined && rodProvenance
      ? { wristPinDiameterMm: field(dimensions.pistonPinDiameterMm, rodProvenance) }
      : {}),
  }));
  const connectingRods = Array.from({ length: cylinders }, (_, index) => ({
    instanceId: `${engine.id}:connecting-rod:${index + 1}`,
    massKg: field(rodMassKg, ESTIMATE_PROVENANCE),
    rotatingMassKg: field(rotatingRodMassKg, ESTIMATE_PROVENANCE),
    reciprocatingMassKg: field(reciprocatingRodMassKg, ESTIMATE_PROVENANCE),
    centerToCenterLengthMm: field(rodLength, dimensions?.rodLengthMm !== undefined && rodProvenance
      ? rodProvenance : ESTIMATE_PROVENANCE),
    ...(dimensions?.rodBigEndBoreMm !== undefined && rodProvenance
      ? { bigEndBoreMm: field(dimensions.rodBigEndBoreMm, rodProvenance) } : {}),
    ...(dimensions?.rodSmallEndBoreMm !== undefined && rodProvenance
      ? { smallEndBoreMm: field(dimensions.rodSmallEndBoreMm, rodProvenance) } : {}),
  }));

  const crankInertiaKgM2 = (engine.rotationalInertiaKgM2 ?? 0.16) * 0.65;
  const crankRadiusM = stroke / 2_000;
  const velocityFactor = reciprocatingVelocityFactor(stroke, rodLength);
  let componentInertia = 0;
  for (let index = 0; index < cylinders; index += 1) {
    componentInertia += rotatingRodMassKg * crankRadiusM ** 2;
    componentInertia += (pistonMassKg + reciprocatingRodMassKg) * velocityFactor;
  }
  const aggregateInertia = engine.rotationalInertiaKgM2 ?? 0.16;
  const flywheelAndAccessoriesInertiaKgM2 = aggregateInertia - crankInertiaKgM2 - componentInertia;

  const mainCount = mainBearingCount(engine, dimensions);
  const mainBearings = Array.from({ length: mainCount }, (_, index) => ({
    instanceId: `${engine.id}:main-bearing:${index + 1}`,
    ...(dimensions?.crankMainJournalMm !== undefined && crankProvenance
      ? { journalDiameterMm: field(dimensions.crankMainJournalMm, crankProvenance) } : {}),
    ...(dimensions?.mainBearingOilClearanceMm !== undefined && crankProvenance
      ? { oilClearanceMm: field(dimensions.mainBearingOilClearanceMm, crankProvenance) } : {}),
  }));
  const rodBearings = Array.from({ length: cylinders }, (_, index) => ({
    instanceId: `${engine.id}:rod-bearing:${index + 1}`,
    ...(dimensions?.crankRodJournalMm !== undefined && crankProvenance
      ? { journalDiameterMm: field(dimensions.crankRodJournalMm, crankProvenance) } : {}),
    ...(dimensions?.rodBearingOilClearanceMm !== undefined && crankProvenance
      ? { oilClearanceMm: field(dimensions.rodBearingOilClearanceMm, crankProvenance) } : {}),
    ...(dimensions?.rodBearingWidthMm !== undefined && rodProvenance
      ? { bearingWidthMm: field(dimensions.rodBearingWidthMm, rodProvenance) } : {}),
  }));

  return {
    block: { instanceId: `${engine.id}:block` },
    pistons,
    connectingRods,
    crankshaft: {
      instanceId: `${engine.id}:crankshaft`,
      strokeMm: field(stroke, {
        kind: "derived",
        reference: "Rothmans Racing catalogue engine geometry",
        notes: "Mirrors the installed EngineSpec geometry.strokeMm value; not independently measured here.",
      }),
      rotationalInertiaKgM2: field(crankInertiaKgM2, ESTIMATE_PROVENANCE),
      ...(dimensions?.crankMainJournalMm !== undefined && crankProvenance
        ? { mainJournalDiameterMm: field(dimensions.crankMainJournalMm, crankProvenance) } : {}),
      ...(dimensions?.crankRodJournalMm !== undefined && crankProvenance
        ? { rodJournalDiameterMm: field(dimensions.crankRodJournalMm, crankProvenance) } : {}),
    },
    mainBearings,
    rodBearings,
  };
}

export function attachEngineInternals(engine: EngineSpec): EngineSpec {
  const internals = createEngineInternalsSpec(engine);
  const aggregateInertia = engine.rotationalInertiaKgM2 ?? 0.16;
  const crankRadiusM = engine.geometry.strokeMm / 2_000;
  const rodLengthMm = internals.connectingRods[0]!.centerToCenterLengthMm!.value;
  const pistonMassKg = internals.pistons[0]!.massKg!.value;
  const rotatingRodMassKg = internals.connectingRods[0]!.rotatingMassKg!.value;
  const reciprocatingRodMassKg = internals.connectingRods[0]!.reciprocatingMassKg!.value;
  const factor = reciprocatingVelocityFactor(engine.geometry.strokeMm, rodLengthMm);
  const componentInertia = engine.geometry.cylinders * (
    rotatingRodMassKg * crankRadiusM ** 2
    + (pistonMassKg + reciprocatingRodMassKg) * factor
  );
  const crankInertia = internals.crankshaft.rotationalInertiaKgM2!.value;
  const flywheelInertia = aggregateInertia - crankInertia - componentInertia;
  if (!Number.isFinite(flywheelInertia) || flywheelInertia <= 0) {
    throw new Error(`Estimated internal inertia decomposition is invalid for ${engine.id}.`);
  }

  const valves = Array.from({ length: engine.geometry.cylinders * engine.cylinderHead.valveCountPerCylinder }, (_, index) => {
    const cylinderIndex = Math.floor(index / engine.cylinderHead.valveCountPerCylinder) + 1;
    const valveIndex = index % engine.cylinderHead.valveCountPerCylinder + 1;
    const intakeCount = Math.ceil(engine.cylinderHead.valveCountPerCylinder / 2);
    const position = valveIndex <= intakeCount ? "intake" as const : "exhaust" as const;
    return {
      instanceId: `${engine.id}:valve:${cylinderIndex}:${valveIndex}`,
      position,
      cylinderIndex,
      valveIndex,
    };
  });
  const valveSprings = valves.map((valve) => ({
    instanceId: `${valve.instanceId}:spring`,
    valveInstanceId: valve.instanceId,
  }));
  const followers = valves.map((valve) => ({
    instanceId: `${valve.instanceId}:follower`,
    valveInstanceId: valve.instanceId,
    type: "unknown" as const,
  }));

  return {
    ...engine,
    internals,
    valvetrain: {
      cylinderHead: { instanceId: `${engine.id}:cylinder-head` },
      valves,
      valveSprings,
      followers,
      camshaftAssembly: { instanceId: `${engine.id}:camshaft-assembly` },
    },
    flywheelAndAccessoriesInertiaKgM2: field(flywheelInertia, {
      kind: "derived",
      reference: "Rothmans Racing aggregate inertia decomposition v1",
      notes: "Residual after subtracting estimated crankshaft and slider-crank inertia from the previous aggregate rotational inertia. Calibrated to preserve the old simulation baseline; not measured flywheel/accessory data.",
    }),
  };
}
