import { useId } from "react";
import { cn } from "@/lib/utils";

export type CloudExpression = "sleeping" | "happy" | "focused" | "excited" | "celebrating";

const SIZE_CLASSES: Record<"xs" | "sm" | "md" | "lg" | "xl", string> = {
  xs: "size-8",
  sm: "size-12",
  md: "size-16",
  lg: "size-24",
  xl: "size-32",
};

const EXPRESSION_LABELS: Record<CloudExpression, string> = {
  sleeping: "Focus cloud mascot resting peacefully",
  happy: "Focus cloud mascot smiling warmly",
  focused: "Focus cloud mascot concentrating calmly",
  excited: "Focus cloud mascot excited to start",
  celebrating: "Focus cloud mascot celebrating a completed session",
};

export function CloudMascot({
  expression = "happy",
  size = "md",
  animated = true,
  className,
  label,
}: {
  expression?: CloudExpression;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  animated?: boolean;
  className?: string;
  label?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const gradId = `cloud-grad-${uid}`;
  const glowId = `cloud-glow-${uid}`;

  return (
    <span
      role="img"
      aria-label={label ?? EXPRESSION_LABELS[expression]}
      data-expression={expression}
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center select-none",
        SIZE_CLASSES[size],
        animated && expression === "excited" && "cloud-bounce",
        animated && expression !== "excited" && "cloud-float",
        className,
      )}
    >
      <svg viewBox="0 0 120 100" className="size-full overflow-visible drop-shadow-sm">
        <defs>
          <linearGradient id={gradId} x1="12%" y1="10%" x2="88%" y2="92%">
            <stop offset="0%" stopColor="#9ED8FF" />
            <stop offset="48%" stopColor="#D7DCFF" />
            <stop offset="100%" stopColor="#FFC0D3" />
          </linearGradient>
          <radialGradient id={glowId} cx="50%" cy="55%" r="50%">
            <stop offset="0%" stopColor="#FF8A3D" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#FF8A3D" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Soft ambient halo */}
        <ellipse cx="60" cy="60" rx="50" ry="34" fill={`url(#${glowId})`} />

        {/* Celebration sparkles */}
        {expression === "celebrating" && (
          <g>
            <circle cx="18" cy="24" r="3" fill="#FF8A3D" />
            <circle cx="102" cy="22" r="2.8" fill="#F2688A" />
            <path
              d="M96 36l2.5-5 2.5 5 5 2.5-5 2.5-2.5 5-2.5-5-5-2.5z"
              fill="#FF8A3D"
              opacity="0.9"
            />
            <path
              d="M22 39l1.8-3.6 1.8 3.6 3.6 1.8-3.6 1.8-1.8 3.6-1.8-3.6-3.6-1.8z"
              fill="#7CC4FA"
            />
          </g>
        )}

        {/* Excited stars */}
        {expression === "excited" && (
          <g>
            <path d="M97 22l2-4 2 4 4 2-4 2-2 4-2-4-4-2z" fill="#FF8A3D" />
            <circle cx="21" cy="26" r="2.4" fill="#F2688A" />
          </g>
        )}

        {/* Sleeping Zzz */}
        {expression === "sleeping" && (
          <g
            fill="none"
            stroke="#64748B"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.85"
          >
            <path d="M88 24h7l-7 7h7" />
            <path d="M98 15h5l-5 5h5" strokeWidth="2" />
          </g>
        )}

        {/* Cloud silhouette */}
        <path
          d="M32 78h56c11.5 0 20-8.2 20-18.8 0-9.6-7-17.4-16.4-18.6C89.4 26.8 77.6 17 63 17c-13.2 0-24.2 8.2-27.8 20C23.5 38.1 14 47.4 14 59c0 10.7 8 19 18 19z"
          fill={`url(#${gradId})`}
          stroke="rgba(255,255,255,0.85)"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />

        {/* Soft highlight puff */}
        <path
          d="M42 33c3.5-5.8 10.2-9.5 18-9.5 6.8 0 12.8 2.8 16.4 7.3"
          fill="none"
          stroke="rgba(255,255,255,0.65)"
          strokeWidth="3.2"
          strokeLinecap="round"
        />

        {/* Subtle rosy cheeks */}
        <ellipse cx="40" cy="59" rx="5.5" ry="3.2" fill="#F2688A" opacity="0.42" />
        <ellipse cx="80" cy="59" rx="5.5" ry="3.2" fill="#F2688A" opacity="0.42" />

        {/* Eyes & Mouth by expression */}
        {expression === "sleeping" && (
          <g fill="none" stroke="#18181B" strokeWidth="2.6" strokeLinecap="round">
            <path d="M42 52c2.4 3 6.2 3 8.6 0" />
            <path d="M69.4 52c2.4 3 6.2 3 8.6 0" />
            <path d="M56.5 61.5c2.2 1.8 4.8 1.8 7 0" strokeWidth="2.3" />
          </g>
        )}

        {expression === "happy" && (
          <g>
            <circle cx="46.5" cy="51" r="3.6" fill="#18181B" />
            <circle cx="73.5" cy="51" r="3.6" fill="#18181B" />
            <circle cx="45.3" cy="49.7" r="1.2" fill="#FFFFFF" />
            <circle cx="72.3" cy="49.7" r="1.2" fill="#FFFFFF" />
            <path
              d="M54 59.5c3.3 3.6 8.7 3.6 12 0"
              fill="none"
              stroke="#18181B"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
          </g>
        )}

        {expression === "focused" && (
          <g>
            {/* Determined subtle brows */}
            <path
              d="M42 44.5l8 2"
              fill="none"
              stroke="#18181B"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <path
              d="M78 44.5l-8 2"
              fill="none"
              stroke="#18181B"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <circle cx="46.5" cy="51.5" r="3.4" fill="#18181B" />
            <circle cx="73.5" cy="51.5" r="3.4" fill="#18181B" />
            <circle cx="45.5" cy="50.3" r="1.1" fill="#FFFFFF" />
            <circle cx="72.5" cy="50.3" r="1.1" fill="#FFFFFF" />
            <path
              d="M56 61h8"
              fill="none"
              stroke="#18181B"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </g>
        )}

        {expression === "excited" && (
          <g>
            <circle cx="46.5" cy="50" r="4.2" fill="#18181B" />
            <circle cx="73.5" cy="50" r="4.2" fill="#18181B" />
            <circle cx="45" cy="48.4" r="1.5" fill="#FFFFFF" />
            <circle cx="72" cy="48.4" r="1.5" fill="#FFFFFF" />
            <circle cx="48" cy="51.5" r="0.8" fill="#FFFFFF" />
            <circle cx="75" cy="51.5" r="0.8" fill="#FFFFFF" />
            <path
              d="M53.5 58.5c0 4.8 13 4.8 13 0z"
              fill="#F2688A"
              stroke="#18181B"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
          </g>
        )}

        {expression === "celebrating" && (
          <g>
            <path
              d="M42 52c2.2-3.8 6.4-3.8 8.6 0"
              fill="none"
              stroke="#18181B"
              strokeWidth="2.7"
              strokeLinecap="round"
            />
            <path
              d="M69.4 52c2.2-3.8 6.4-3.8 8.6 0"
              fill="none"
              stroke="#18181B"
              strokeWidth="2.7"
              strokeLinecap="round"
            />
            <path
              d="M53 58.5c0 5.5 14 5.5 14 0z"
              fill="#F2688A"
              stroke="#18181B"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
          </g>
        )}
      </svg>
    </span>
  );
}
