export type WidgetStyle = "cotton_candy" | "peachy" | "minty" | "midnight";

export interface WidgetStyleSpec {
  id: WidgetStyle;
  name: string;
  description: string;
  gradientCss: string;
  cardBg: string;
  accentColor: string;
  textColor: string;
  mutedColor: string;
  chipBg: string;
  chipText: string;
  isDark: boolean;
}

export const WIDGET_STYLES: WidgetStyleSpec[] = [
  {
    id: "cotton_candy",
    name: "Cotton Candy",
    description: "Soft sky blue to blush cloud tint",
    gradientCss: "linear-gradient(135deg, #E8F4FF 0%, #FDF2F6 55%, #FFF8F3 100%)",
    cardBg: "#EFF6FF",
    accentColor: "#FF8A3D",
    textColor: "#18181B",
    mutedColor: "#64748B",
    chipBg: "rgba(255, 255, 255, 0.86)",
    chipText: "#18181B",
    isDark: false,
  },
  {
    id: "peachy",
    name: "Peachy",
    description: "Warm cream and tangerine sunrise",
    gradientCss: "linear-gradient(135deg, #FFF5EC 0%, #FFE4D1 60%, #FFD6E0 100%)",
    cardBg: "#FFF1E6",
    accentColor: "#FF8A3D",
    textColor: "#231915",
    mutedColor: "#7C5E52",
    chipBg: "rgba(255, 255, 255, 0.85)",
    chipText: "#231915",
    isDark: false,
  },
  {
    id: "minty",
    name: "Minty",
    description: "Fresh morning sage and calm cream",
    gradientCss: "linear-gradient(135deg, #EAF9F2 0%, #F2FBF7 55%, #E6F4FE 100%)",
    cardBg: "#ECFDF5",
    accentColor: "#1F9D76",
    textColor: "#14261F",
    mutedColor: "#4E7062",
    chipBg: "rgba(255, 255, 255, 0.88)",
    chipText: "#14261F",
    isDark: false,
  },
  {
    id: "midnight",
    name: "Midnight",
    description: "Deep slate navy with warm ember glow",
    gradientCss: "linear-gradient(135deg, #131B2E 0%, #1B243C 55%, #231F35 100%)",
    cardBg: "#141C2F",
    accentColor: "#FF8A3D",
    textColor: "#F8FAFC",
    mutedColor: "#94A3B8",
    chipBg: "rgba(255, 255, 255, 0.12)",
    chipText: "#F8FAFC",
    isDark: true,
  },
];

export function getWidgetStyleSpec(style: WidgetStyle | string | undefined): WidgetStyleSpec {
  return WIDGET_STYLES.find((s) => s.id === style) ?? WIDGET_STYLES[0]!;
}

export function sanitizeWidgetStyle(value: unknown): WidgetStyle {
  if (value === "cotton_candy" || value === "peachy" || value === "minty" || value === "midnight") {
    return value;
  }
  return "cotton_candy";
}

export function getTimeBasedGreeting(date: Date = new Date()): string {
  const hour = date.getHours();
  if (hour < 5) return "Quiet late hours";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  if (hour < 21) return "Good evening";
  return "Calm night";
}

export const COMPLETION_MESSAGES = [
  "Beautiful work! You stayed focused.",
  "One more step toward your goals.",
  "Your future self will thank you.",
  "Great work. You made time for what matters.",
] as const;

export function pickCompletionMessage(seed = 0): string {
  const idx = Math.abs(Math.floor(seed)) % COMPLETION_MESSAGES.length;
  return COMPLETION_MESSAGES[idx] ?? COMPLETION_MESSAGES[0];
}
