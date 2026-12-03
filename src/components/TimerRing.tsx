export function TimerRing({
  progress,
  size = 280,
  ringFill = "var(--color-card)",
  trackStroke = "var(--color-track)",
  children,
}: {
  progress: number;
  size?: number;
  ringFill?: string;
  trackStroke?: string;
  children: React.ReactNode;
}) {
  const r = 46;
  const c = 2 * Math.PI * r;
  return (
    <div
      className="relative mx-auto aspect-square"
      style={{ width: `min(${size}px, 76vw, 100%)`, maxWidth: "100%" }}
    >
      <svg viewBox="0 0 100 100" className="size-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill={ringFill} stroke={trackStroke} strokeWidth="1.6" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke="var(--color-primary)"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - progress)}
          style={{ transition: "stroke-dashoffset 300ms linear" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  );
}
