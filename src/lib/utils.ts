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

export interface AuthErrorPresentation {
  title: string;
  message: string;
  code: string | null;
  isDomainError: boolean;
  isPopupError: boolean;
  consolePath?: string;
  troubleshootingSteps?: string[];
}

export function getAuthErrorPresentation(
  errorCode: string | null,
  errorMessage: string | null,
): AuthErrorPresentation {
  const code = errorCode?.trim() || null;
  const raw = errorMessage?.trim() || "Could not complete Google Sign-In. Please try again.";
  const isDomainError =
    code === "auth/unauthorized-domain" || /not authorized/i.test(raw);
  const isPopupError =
    code === "auth/popup-blocked" ||
    code === "auth/popup-closed-by-user" ||
    code === "auth/user-cancelled" ||
    code === "auth/operation-not-supported-in-this-environment" ||
    /popup|window\.closed|redirect sign-in/i.test(raw);

  if (isDomainError) {
    return {
      title: "Sign-in unavailable on this domain",
      message:
        "Google Sign-In requires this domain to be added to Firebase Authentication's authorized domains.",
      code: code ?? "auth/unauthorized-domain",
      isDomainError: true,
      isPopupError: false,
      consolePath: "Firebase Console → Authentication → Settings → Authorized domains",
      troubleshootingSteps: [
        "Open Firebase Console → Authentication → Settings → Authorized domains.",
        "Add this site's hostname to the authorized domains list and save.",
        "Wait briefly for changes to propagate, then retry Google Sign-In.",
      ],
    };
  }

  if (isPopupError) {
    return {
      title: code === "auth/popup-blocked" ? "Sign-in popup blocked" : "Sign-in interrupted",
      message: raw,
      code,
      isDomainError: false,
      isPopupError: true,
    };
  }

  if (code === "auth/network-request-failed" || /network/i.test(raw)) {
    return {
      title: "Network issue",
      message: "Check your internet connection and try signing in again.",
      code: code ?? "auth/network-request-failed",
      isDomainError: false,
      isPopupError: false,
    };
  }

  if (code === "auth/too-many-requests") {
    return {
      title: "Too many attempts",
      message: "Please wait a short moment before trying Google Sign-In again.",
      code,
      isDomainError: false,
      isPopupError: false,
    };
  }

  return {
    title: "Sign-in couldn't be completed",
    message: raw,
    code,
    isDomainError: false,
    isPopupError: false,
  };
}
