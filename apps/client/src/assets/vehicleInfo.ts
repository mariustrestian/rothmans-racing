/** Presentation data for the four catalogue cars. */
export const VEHICLE_INFO: Record<string, { short: string; engine: string; factory: string; color: string; lengthM: number }> = {
  "dacia-duster-i-k9k": { short: "Dacia Duster", engine: "1.5 dCi K9K, турбодизель", factory: "90 л.с., 200 Н·м", color: "Тёмно-золотистый", lengthM: 4.32 },
  "mercedes-w202-c180-m111": { short: "Mercedes C 180", engine: "1.8 M111, атмосферный бензиновый", factory: "122 л.с., 170 Н·м", color: "Чёрный", lengthM: 4.49 },
  "bmw-e39-520i-m54b22": { short: "BMW 520i", engine: "2.2 M54B22, атмосферный бензиновый", factory: "170 л.с., 210 Н·м", color: "Серебристый", lengthM: 4.78 },
  "toyota-corolla-e120-3zzfe": { short: "Toyota Corolla", engine: "1.6 3ZZ-FE, атмосферный бензиновый", factory: "110 л.с., 150 Н·м", color: "Серебристый", lengthM: 4.18 },
};

export function describeDriveline(drivetrain: string, transmissionType: string | undefined, gears: number): string {
  const drive = drivetrain === "fwd" ? "передний привод" : drivetrain === "rwd" ? "задний привод" : "полный привод";
  return `${gears}-ступенчатая ${transmissionType === "automatic" ? "АКПП" : "МКПП"}, ${drive}`;
}
