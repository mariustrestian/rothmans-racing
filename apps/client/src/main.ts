import Phaser from "phaser";
import { MainMenuScene } from "./scenes/MainMenuScene";
import { VehicleLabScene } from "./scenes/VehicleLabScene";
import { GarageScene } from "./scenes/GarageScene";
import { PartsCatalogScene } from "./scenes/PartsCatalogScene";
import { EngineTuningScene } from "./scenes/EngineTuningScene";
import { ChassisTuningScene } from "./scenes/ChassisTuningScene";
import { TransmissionTuningScene } from "./scenes/TransmissionTuningScene";
import { VehicleDynamicsScene } from "./scenes/VehicleDynamicsScene";
import { ControlsScene } from "./scenes/ControlsScene";
import { AppearanceScene } from "./scenes/AppearanceScene";
import { RacingScene } from "./scenes/RacingScene";
import { StarterScene } from "./scenes/StarterScene";
import { ServiceScene } from "./scenes/ServiceScene";
import { OnlineScene } from "./scenes/OnlineScene";
import { BossScene } from "./scenes/BossScene";
import { RewardScene } from "./scenes/RewardScene";
import "./style.css";
import "./career.css";
import { installAudioUnlock } from "./audio/engineAudio";
import { forgetPetrolTunes } from "./state/engineSwap";
import { refreshLaunchRevs } from "./state/launchRevs";

installAudioUnlock();
forgetPetrolTunes();
refreshLaunchRevs();

const loadingElement = document.querySelector<HTMLDivElement>("#loading");
let startupWatchdog: number | undefined;

function showStartupError(reason: unknown): void {
  if (startupWatchdog !== undefined) window.clearTimeout(startupWatchdog);
  console.error("[Rothmans Racing] Startup error:", reason);
  if (!loadingElement) return;
  const details = reason instanceof Error ? reason.message : String(reason);
  loadingElement.textContent = `Не удалось запустить игру: ${details}`;
  loadingElement.classList.add("loading-error");
}

window.addEventListener("error", (event) => {
  if (loadingElement?.isConnected) showStartupError(event.error ?? event.message);
});
window.addEventListener("unhandledrejection", (event) => {
  if (loadingElement?.isConnected) showStartupError(event.reason);
});

startupWatchdog = window.setTimeout(() => {
  if (loadingElement?.isConnected) {
    showStartupError("инициализация заняла больше 12 секунд. Откройте консоль браузера (F12 → Console) и проверьте первую красную ошибку.");
  }
}, 12_000);

try {
  new Phaser.Game({
    type: Phaser.AUTO,
    parent: "game-root",
    backgroundColor: "#14161a",
    input: { windowEvents: false },
    scale: { mode: Phaser.Scale.RESIZE, width: 1280, height: 720 },
    render: { antialias: true, roundPixels: false },
    scene: [
      new MainMenuScene(() => {
        if (startupWatchdog !== undefined) window.clearTimeout(startupWatchdog);
        loadingElement?.remove();
      }),
      GarageScene,
      VehicleLabScene,
      PartsCatalogScene,
      EngineTuningScene,
      TransmissionTuningScene,
      ChassisTuningScene,
      VehicleDynamicsScene,
      ControlsScene,
      RacingScene,
      AppearanceScene,
      StarterScene,
      ServiceScene,
      OnlineScene,
      BossScene,
      RewardScene,
    ],
  });
} catch (error) {
  showStartupError(error);
}
