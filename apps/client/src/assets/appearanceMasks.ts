/**
 * Where the paint and the glass are on each side-view PNG. Traced by hand at twice the
 * image size (hence `AT`); the files themselves are never changed.
 */
export type Point = [number, number];

export interface CarMask {
  /** Painted panels. Wheel arches, glass and `keep` areas are cut out of them. */
  paint: Point[][];
  windows: Point[][];
  /** Lamps, handles, mirrors and black trim that keep their own colour. */
  keep: Point[][];
  /** Rear end of the deck or roof, where a spoiler sits. */
  spoiler: Point;
  /** Middle of the bonnet, where an air intake sits. */
  hood: Point;
}

export const MASK_AT = 0.5;

/** Shorthand for a rectangle from two corners. */
const box = (x1: number, y1: number, x2: number, y2: number): Point[] => [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];

export const CAR_MASKS: Record<string, CarMask> = {
  "bmw-e39-520i-m54b22": {
    paint: [[[40, 112], [190, 96], [310, 42], [400, 10], [480, 4], [600, 4], [660, 10], [760, 42], [890, 110], [1060, 142], [1190, 168], [1250, 196], [1272, 246], [1262, 300], [1190, 322], [975, 330], [400, 334], [175, 315], [30, 298], [14, 236], [36, 210]]],
    windows: [[[306, 112], [312, 82], [360, 44], [414, 24], [560, 17], [640, 20], [700, 36], [780, 70], [838, 94], [838, 125], [600, 122], [330, 117]]],
    keep: [box(34, 136, 60, 190), box(346, 147, 399, 163), box(618, 151, 668, 169), box(838, 92, 870, 130), box(1222, 196, 1252, 232), box(940, 220, 968, 232),
      [[10, 228], [182, 230], [176, 242], [12, 240]], [[394, 234], [988, 243], [985, 253], [396, 246]], [[1198, 244], [1274, 244], [1272, 258], [1200, 258]]],
    spoiler: [58, 108], hood: [1040, 143],
  },
  "mercedes-w202-c180-m111": {
    paint: [[[30, 130], [160, 120], [330, 30], [420, 10], [580, 8], [680, 18], [760, 46], [915, 135], [1060, 152], [1185, 176], [1262, 258], [1255, 300], [1175, 352], [960, 356], [400, 358], [185, 345], [22, 300], [10, 250], [26, 210]]],
    windows: [[[320, 132], [360, 88], [410, 52], [462, 36], [640, 34], [720, 50], [805, 110], [805, 145], [600, 141], [330, 134]], [[165, 120], [325, 34], [250, 92], [200, 119]], [[776, 56], [912, 134], [870, 138], [830, 100]]],
    keep: [box(26, 130, 70, 212), box(1190, 200, 1232, 244), box(340, 160, 412, 176), box(598, 170, 670, 184), box(792, 114, 836, 150), box(928, 230, 952, 238)],
    spoiler: [66, 126], hood: [1060, 155],
  },
  "dacia-duster-i-k9k": {
    paint: [[[92, 215], [112, 180], [175, 114], [232, 104], [400, 108], [620, 110], [720, 130], [890, 228], [1000, 234], [1080, 250], [1150, 276], [1186, 310], [1198, 372], [1120, 388], [870, 432], [440, 428], [150, 376], [70, 372], [68, 340]]],
    windows: [[[220, 190], [240, 132], [345, 127], [355, 140], [325, 222], [230, 198]], [[368, 226], [398, 130], [552, 127], [560, 238], [380, 232]], [[596, 132], [660, 134], [730, 160], [815, 214], [822, 262], [614, 248]]],
    keep: [box(84, 206, 118, 296), box(1146, 284, 1188, 342), box(806, 212, 858, 256), box(367, 269, 423, 282), box(610, 282, 667, 296), box(886, 272, 906, 286)],
    spoiler: [190, 108], hood: [1030, 250],
  },
  "lada-2114-21114": {
    paint: [[[36, 196], [40, 146], [160, 82], [318, 9], [420, 8], [640, 10], [780, 28], [940, 144], [1100, 170], [1236, 206], [1262, 252], [1272, 330], [1255, 352], [1180, 362], [975, 352], [930, 350], [620, 356], [420, 350], [160, 345], [20, 340], [4, 268], [30, 250]]],
    windows: [[[176, 108], [240, 62], [322, 27], [392, 27], [336, 137], [200, 134]], [[376, 140], [420, 38], [604, 40], [615, 150]], [[632, 40], [760, 50], [880, 146], [868, 156], [648, 153]]],
    keep: [box(30, 200, 56, 260), box(1232, 218, 1260, 254), box(878, 116, 928, 170), box(334, 168, 428, 192), box(640, 178, 724, 202), box(975, 230, 1002, 246),
      [[406, 262], [634, 265], [634, 278], [408, 276]], [[638, 265], [940, 267], [936, 281], [640, 279]]],
    spoiler: [56, 128], hood: [1085, 176],
  },
  "lada-priora-21126": {
    paint: [[[20, 175], [40, 126], [180, 106], [320, 28], [400, 7], [560, 5], [720, 18], [900, 126], [960, 134], [1090, 153], [1215, 202], [1258, 262], [1276, 290], [1268, 340], [1250, 362], [1160, 372], [945, 368], [380, 368], [170, 365], [30, 345], [6, 300], [6, 262], [20, 240]]],
    windows: [[[240, 140], [268, 100], [320, 62], [370, 40], [300, 145]], [[330, 146], [384, 38], [545, 36], [560, 152]], [[586, 36], [700, 40], [800, 118], [780, 160], [604, 156]]],
    keep: [box(12, 180, 58, 252), box(1215, 215, 1258, 272), [[788, 118], [815, 113], [842, 122], [844, 155], [815, 168], [790, 185], [766, 188], [766, 170], [786, 158]], box(308, 174, 372, 198), box(602, 180, 666, 206), box(936, 236, 966, 250)],
    spoiler: [70, 132], hood: [1060, 160],
  },
  "opel-astra-f-c16se": {
    paint: [[[14, 150], [40, 118], [90, 80], [150, 42], [230, 16], [360, 6], [540, 6], [700, 18], [760, 40], [920, 155], [1090, 172], [1200, 200], [1248, 224], [1262, 276], [1190, 282], [1185, 370], [975, 382], [370, 384], [128, 360], [20, 345], [10, 305], [8, 250]]],
    windows: [[[124, 122], [200, 68], [262, 34], [322, 26], [280, 124]], [[304, 128], [345, 20], [540, 18], [562, 142]], [[574, 20], [720, 36], [830, 110], [888, 156], [596, 146]]],
    keep: [box(22, 158, 82, 220), box(1234, 230, 1262, 268), box(816, 106, 866, 156), box(314, 180, 372, 210), box(618, 194, 676, 224), box(960, 219, 1000, 234), box(968, 254, 998, 269),
      [[6, 250], [172, 258], [150, 300], [8, 300]], [[336, 265], [600, 272], [600, 288], [345, 282]], [[602, 272], [946, 280], [946, 296], [604, 290]], [[948, 281], [1004, 281], [1000, 296], [950, 296]]],
    spoiler: [150, 70], hood: [1060, 176],
  },
  "toyota-corolla-e120-3zzfe": {
    paint: [[[4, 345], [28, 262], [88, 232], [170, 140], [260, 122], [520, 116], [690, 142], [870, 246], [1000, 268], [1120, 300], [1205, 380], [1208, 440], [1195, 470], [1085, 490], [875, 496], [300, 496], [80, 478], [10, 455]]],
    windows: [[[234, 250], [270, 180], [310, 154], [500, 148], [508, 260], [300, 252]], [[532, 148], [640, 154], [720, 184], [850, 262], [862, 278], [556, 264]], [[66, 236], [170, 148], [150, 185], [100, 240]]],
    keep: [[[26, 258], [58, 244], [90, 246], [72, 270], [58, 300], [54, 328], [26, 328]],
      [[1098, 320], [1140, 322], [1170, 348], [1186, 376], [1100, 376]], box(782, 228, 836, 270), box(248, 276, 314, 291), box(546, 289, 612, 304)],
    spoiler: [180, 140], hood: [1010, 278],
  },
};


type MaskProfile = "sedan" | "coupe" | "hatch" | "suv" | "wagon" | "mpv";

/** Body/window proportions for new sprites. These are individually classified starter masks,
 * not reused polygons: all coordinates are derived from each original PNG's own dimensions. */
const ADDITIONAL_MASK_PROFILES: Record<string, MaskProfile> = {
  "mercedes-sls-amg-m159": "coupe",
  "mercedes-amg-gt43-m256": "sedan",
  "audi-100-c4-23e-aar": "sedan",
  "bmw-e36-325i-m50b25": "sedan",
  "chevrolet-camaro-2ss-lt1": "coupe",
  "dacia-1310-14": "sedan",
  "mercedes-amg-g63-w463-m177": "suv",
  "volkswagen-golf-3-gti-16v-abf": "hatch",
  "honda-civic-ek4-vti-b16a2": "hatch",
  "lamborghini-huracan-lp610-4": "coupe",
  "mitsubishi-lancer-evo-viii-4g63": "sedan",
  "bmw-m5-f90-s63b44t4": "sedan",
  "renault-megane-3-16-k4m": "hatch",
  "ford-shelby-gt500-2013-trinity": "coupe",
  "nissan-skyline-r34-25gt-turbo-rb25det": "coupe",
  "skoda-octavia-1u-18t-agu": "sedan",
  "volkswagen-passat-b5-18t-aeb": "sedan",
  "audi-rs6-c7-40tfsi-v8": "wagon",
  "renault-scenic-3-16-k4m": "mpv",
  "subaru-impreza-wrx-gd-ej205": "sedan",
  "volkswagen-touareg-7l-32-v6": "suv",
  "lada-vaz-2106-16": "sedan",
  "mercedes-s500-w140-m119": "sedan",
};

const scaled = (width: number, height: number, x: number, y: number): Point =>
  [x * width * 2, y * height * 2];

/**
 * Fallback mask for additional cars. Existing seven cars keep their carefully hand-traced
 * masks above. New masks adapt to each PNG's aspect ratio and body class so every new model
 * supports repaint, glass tint, decals, spoiler and hood-intake styling from day one.
 */
export function getCarMask(vehicleId: string, width: number, height: number): CarMask | undefined {
  const traced = CAR_MASKS[vehicleId];
  if (traced) return traced;
  const profile = ADDITIONAL_MASK_PROFILES[vehicleId];
  if (!profile || width <= 0 || height <= 0) return undefined;

  const roof = profile === "suv" || profile === "mpv" ? 0.045
    : profile === "coupe" ? 0.075 : 0.105;
  const shoulder = profile === "suv" || profile === "mpv" ? 0.43 : 0.47;
  const lower = profile === "suv" || profile === "mpv" ? 0.88 : 0.86;
  const rearShoulder = profile === "coupe" ? 0.17 : 0.13;
  const frontShoulder = profile === "coupe" ? 0.83 : 0.84;

  const paint: Point[] = [
    scaled(width, height, 0.008, shoulder + 0.17),
    scaled(width, height, 0.035, shoulder - 0.01),
    scaled(width, height, rearShoulder, shoulder - 0.06),
    scaled(width, height, 0.29, roof + 0.22),
    scaled(width, height, 0.36, roof),
    scaled(width, height, profile === "coupe" ? 0.61 : 0.64, roof),
    scaled(width, height, 0.73, shoulder - 0.09),
    scaled(width, height, frontShoulder, shoulder - 0.015),
    scaled(width, height, 0.98, shoulder + 0.12),
    scaled(width, height, 0.995, lower - 0.10),
    scaled(width, height, 0.96, lower),
    scaled(width, height, 0.77, lower + 0.015),
    scaled(width, height, 0.22, lower + 0.015),
    scaled(width, height, 0.045, lower - 0.02),
  ];

  const windows: Point[][] = profile === "coupe"
    ? [[
      scaled(width, height, 0.285, shoulder - 0.08),
      scaled(width, height, 0.355, roof + 0.06),
      scaled(width, height, 0.60, roof + 0.055),
      scaled(width, height, 0.755, shoulder - 0.075),
      scaled(width, height, 0.72, shoulder + 0.015),
      scaled(width, height, 0.30, shoulder + 0.005),
    ]]
    : [
      [
        scaled(width, height, 0.255, shoulder - 0.075),
        scaled(width, height, 0.335, roof + 0.065),
        scaled(width, height, 0.485, roof + 0.06),
        scaled(width, height, 0.49, shoulder + 0.015),
        scaled(width, height, 0.27, shoulder + 0.015),
      ],
      [
        scaled(width, height, 0.515, roof + 0.06),
        scaled(width, height, 0.655, roof + 0.07),
        scaled(width, height, 0.765, shoulder - 0.055),
        scaled(width, height, 0.75, shoulder + 0.02),
        scaled(width, height, 0.515, shoulder + 0.015),
      ],
    ];

  const box = (x1: number, y1: number, x2: number, y2: number): Point[] => [
    scaled(width, height, x1, y1), scaled(width, height, x2, y1),
    scaled(width, height, x2, y2), scaled(width, height, x1, y2),
  ];
  const keep: Point[][] = [
    box(0.006, shoulder + 0.12, 0.045, shoulder + 0.27),
    box(0.955, shoulder + 0.12, 0.995, shoulder + 0.25),
    box(0.48, shoulder + 0.10, 0.515, shoulder + 0.14),
    box(0.70, shoulder + 0.10, 0.735, shoulder + 0.14),
  ];

  return {
    paint: [paint],
    windows,
    keep,
    spoiler: [width * 0.105, height * (shoulder - 0.075)],
    hood: [width * 0.89, height * (shoulder + 0.12)],
  };
}
