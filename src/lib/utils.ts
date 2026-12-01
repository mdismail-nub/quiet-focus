import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** "1 app" / "0 apps" / "2 apps" — never "1 apps". */
export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** "0-day streak" / "1-day streak" — clearer than "0d streak". */
export function formatStreakDays(days: number): string {
  return `${days}-day streak`;
}
