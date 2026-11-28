import type { Ambient } from "./ambient";

export const AMBIENT_OPTIONS: { id: Ambient; label: string }[] = [
  { id: "off", label: "Off" },
  { id: "rain", label: "Rain" },
  { id: "forest", label: "Forest" },
  { id: "ocean", label: "Ocean" },
  { id: "fire", label: "Fireplace" },
  { id: "white", label: "White noise" },
];

export function clampAmbientVolume(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0.7;
  return Math.min(1, Math.max(0.05, Math.round(value * 100) / 100));
}

let liveVolumeUpdater: ((volume: number) => void) | null = null;

export function registerLiveAmbientVolumeUpdater(fn: ((volume: number) => void) | null): void {
  liveVolumeUpdater = fn;
}

export function updateLiveAmbientVolume(volume: number): void {
  liveVolumeUpdater?.(clampAmbientVolume(volume));
}
