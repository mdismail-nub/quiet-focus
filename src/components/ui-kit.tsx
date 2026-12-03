import { Link } from "@tanstack/react-router";
import {
  Settings as Gear,
  Timer,
  BarChart3,
  Trophy,
  Users,
  ChevronLeft,
  Maximize2,
  Shield,
  Cloud,
  CloudOff,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  X,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { cn, getAuthErrorPresentation } from "@/lib/utils";
import { PWAInstallHeaderButton } from "@/components/PWAControls";
import { AVATAR_OPTIONS, type AvatarId, type SyncStatus } from "@/lib/gamification";

export function LogoMark({
  className = "size-6",
  contrastOverBg,
}: {
  className?: string;
  contrastOverBg?: boolean | undefined;
}) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <circle
        cx="12"
        cy="12"
        r="10"
        fill="none"
        stroke={contrastOverBg ? "rgba(255,255,255,0.45)" : "#CFCFCF"}
        strokeOpacity={contrastOverBg ? 1 : 0.85}
        strokeWidth="2.8"
      />
      <path
        d="M12 2a10 10 0 0 1 10 10"
        fill="none"
        stroke="var(--color-primary)"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Logo({ contrastOverBg }: { contrastOverBg?: boolean | undefined }) {
  return (
    <span className={cn("flex items-center gap-2", contrastOverBg && "text-white drop-shadow-xs")}>
      <LogoMark contrastOverBg={contrastOverBg} />
      <span className="text-[15px] font-semibold tracking-tight">Focus</span>
    </span>
  );
}

export function DesktopNav({ contrastOverBg }: { contrastOverBg?: boolean | undefined }) {
  const item = cn(
    "press flex min-h-9 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors",
    contrastOverBg
      ? "text-white/80 hover:bg-white/10 hover:text-white"
      : "text-muted-foreground hover:text-foreground",
  );
  const activeClass = contrastOverBg
    ? "!bg-white/20 !text-white !font-semibold"
    : "!bg-secondary !text-foreground !font-semibold";
  return (
    <nav
      aria-label="Desktop navigation"
      className={cn(
        "hidden items-center gap-1 rounded-full border p-1 backdrop-blur-md lg:flex",
        contrastOverBg ? "border-white/20 bg-black/30" : "border-border bg-card/90 shadow-xs",
      )}
    >
      <Link
        to="/"
        className={item}
        activeProps={{ className: activeClass }}
        activeOptions={{ exact: true }}
      >
        <Timer className="size-3.5" strokeWidth={1.85} />
        Focus
      </Link>
      <Link to="/deep-focus" className={item} activeProps={{ className: activeClass }}>
        <Shield className="size-3.5" strokeWidth={1.85} />
        Deep Focus
      </Link>
      <Link to="/progress" className={item} activeProps={{ className: activeClass }}>
        <BarChart3 className="size-3.5" strokeWidth={1.85} />
        Progress
      </Link>
      <Link to="/leaderboard" className={item} activeProps={{ className: activeClass }}>
        <Trophy className="size-3.5" strokeWidth={1.85} />
        Ranks
      </Link>
      <Link to="/social" className={item} activeProps={{ className: activeClass }}>
        <Users className="size-3.5" strokeWidth={1.85} />
        Social
      </Link>
    </nav>
  );
}

export function Header({
  back,
  onImmersive,
  contrastOverBg,
}: {
  back?: boolean;
  onImmersive?: () => void;
  contrastOverBg?: boolean;
}) {
  return (
    <header className="flex min-w-0 items-center justify-between gap-2 py-4 sm:gap-3">
      {back ? (
        <Link
          to="/"
          className={cn(
            "press -ml-2 flex min-h-11 shrink-0 items-center gap-1 rounded-full px-2 text-sm",
            contrastOverBg ? "text-white/80 hover:text-white" : "text-muted-foreground",
          )}
        >
          <ChevronLeft className="size-5" />
          Back
        </Link>
      ) : (
        <div className="shrink-0">
          <Logo contrastOverBg={contrastOverBg} />
        </div>
      )}
      {!back && <DesktopNav contrastOverBg={contrastOverBg} />}
      {!back && (
        <div className="-mr-2 flex shrink-0 items-center gap-0.5 sm:gap-1">
          <PWAInstallHeaderButton />
          {onImmersive && (
            <button
              type="button"
              onClick={onImmersive}
              aria-label="Enter landscape focus mode"
              title="Immersive landscape mode"
              className={cn(
                "press flex min-h-11 min-w-11 items-center justify-center rounded-full transition-colors",
                contrastOverBg
                  ? "text-white/80 hover:bg-white/10 hover:text-white"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Maximize2 className="size-[18px]" strokeWidth={1.75} />
            </button>
          )}
          <Link
            to="/settings"
            aria-label="Settings"
            className={cn(
              "press flex min-h-11 min-w-11 items-center justify-center rounded-full transition-colors",
              contrastOverBg
                ? "text-white/80 hover:bg-white/10 hover:text-white"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Gear className="size-5" strokeWidth={1.75} />
          </Link>
        </div>
      )}
    </header>
  );
}

export function PillButton({
  variant = "primary",
  size = "default",
  className,
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "ghost" | "outline" | "danger";
  size?: "default" | "sm";
}) {
  return (
    <button
      {...p}
      className={cn(
        "press inline-flex w-full items-center justify-center gap-2 rounded-full font-semibold transition-colors disabled:opacity-40",
        size === "sm" ? "min-h-11 px-4 py-2 text-sm" : "min-h-14 px-5 py-3 text-[15px]",
        variant === "primary" && "bg-ink text-ink-foreground",
        variant === "outline" &&
          "border border-border bg-card text-foreground hover:bg-secondary/60",
        variant === "ghost" && "min-h-11 py-2 text-muted-foreground hover:text-foreground",
        variant === "danger" && "bg-coral text-primary-foreground",
        className,
      )}
    />
  );
}

export function Card({
  className,
  children,
  ...props
}: HTMLAttributes<HTMLDivElement> & { className?: string; children: ReactNode }) {
  return (
    <div {...props} className={cn("rounded-[22px] border border-border bg-card p-5", className)}>
      {children}
    </div>
  );
}

export function BottomNav() {
  const item =
    "press flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground";
  const activeClass = "!bg-secondary !text-foreground font-semibold";
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center pt-2 pr-[max(0.75rem,env(safe-area-inset-right,0px),var(--safe-area-inset-right,0px))] pb-[calc(0.75rem+max(env(safe-area-inset-bottom),var(--safe-area-inset-bottom,0px)))] pl-[max(0.75rem,env(safe-area-inset-left,0px),var(--safe-area-inset-left,0px))] lg:hidden">
      <nav
        aria-label="Primary navigation"
        className="pointer-events-auto flex w-full max-w-sm items-center gap-1 rounded-full border border-border bg-card/95 p-1.5 shadow-[0_8px_28px_-8px_rgba(0,0,0,0.14)] backdrop-blur-md"
      >
        <Link
          to="/"
          className={item}
          activeProps={{ className: activeClass }}
          activeOptions={{ exact: true }}
        >
          <Timer className="size-[18px] shrink-0" strokeWidth={1.75} />
          <span className="truncate">Focus</span>
        </Link>
        <Link to="/progress" className={item} activeProps={{ className: activeClass }}>
          <BarChart3 className="size-[18px] shrink-0" strokeWidth={1.75} />
          <span className="truncate">Progress</span>
        </Link>
        <Link to="/leaderboard" className={item} activeProps={{ className: activeClass }}>
          <Trophy className="size-[18px] shrink-0" strokeWidth={1.75} />
          <span className="truncate">Ranks</span>
        </Link>
        <Link to="/social" className={item} activeProps={{ className: activeClass }}>
          <Users className="size-[18px] shrink-0" strokeWidth={1.75} />
          <span className="truncate">Social</span>
        </Link>
      </nav>
    </div>
  );
}

export function Sheet({
  open,
  onClose,
  ariaLabel,
  children,
}: {
  open: boolean;
  onClose: () => void;
  ariaLabel?: string;
  children: ReactNode;
}) {
  const pointerDownOnBackdropRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;
  const content = (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/35 backdrop-blur-[2px] sm:items-center"
      onPointerDown={(e) => {
        pointerDownOnBackdropRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (pointerDownOnBackdropRef.current && e.target === e.currentTarget) {
          onClose();
        }
        pointerDownOnBackdropRef.current = false;
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        className="screen-in max-h-[88dvh] w-full overflow-y-auto rounded-t-[28px] bg-card pt-6 pr-[max(1.5rem,env(safe-area-inset-right,0px),var(--safe-area-inset-right,0px))] pb-[calc(2rem+max(env(safe-area-inset-bottom),var(--safe-area-inset-bottom,0px)))] pl-[max(1.5rem,env(safe-area-inset-left,0px),var(--safe-area-inset-left,0px))] text-foreground shadow-xl sm:mx-4 sm:max-w-md sm:rounded-[28px] sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
  return typeof document !== "undefined" ? createPortal(content, document.body) : content;
}

export function AvatarBadge({
  username,
  avatarId,
  size = "md",
}: {
  username: string;
  avatarId: AvatarId;
  size?: "sm" | "md" | "lg";
}) {
  const palette = AVATAR_OPTIONS.find((a) => a.id === avatarId) ?? AVATAR_OPTIONS[0]!;
  const initial = (username.trim()[0] ?? "F").toUpperCase();
  const dims =
    size === "sm" ? "size-8 text-xs" : size === "lg" ? "size-14 text-lg" : "size-10 text-sm";

  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full font-semibold select-none",
        dims,
      )}
      style={{ backgroundColor: palette.bg, color: palette.fg }}
    >
      {initial}
    </span>
  );
}

export function SyncStatusChip({
  status,
  pendingCount,
}: {
  status: SyncStatus;
  pendingCount: number;
}) {
  const config: Record<SyncStatus, { label: string; icon: ReactNode; tone: string }> = {
    offline: {
      label: pendingCount > 0 ? `Offline · ${pendingCount} queued` : "Offline",
      icon: <CloudOff className="size-3.5 text-primary" strokeWidth={2} />,
      tone: "border-primary/30 bg-primary-soft text-foreground",
    },
    waiting: {
      label: `Waiting to sync (${pendingCount})`,
      icon: <Cloud className="size-3.5 text-primary" strokeWidth={2} />,
      tone: "border-border bg-secondary text-foreground",
    },
    syncing: {
      label: "Synchronizing…",
      icon: <RefreshCw className="size-3.5 animate-spin text-primary" strokeWidth={2} />,
      tone: "border-primary/30 bg-primary-soft text-foreground",
    },
    synced: {
      label: "Sync completed",
      icon: <CheckCircle2 className="size-3.5 text-primary" strokeWidth={2} />,
      tone: "border-border bg-card text-muted-foreground",
    },
    failed: {
      label: "Synchronization failed",
      icon: <AlertCircle className="size-3.5 text-coral" strokeWidth={2} />,
      tone: "border-coral/30 bg-coral/10 text-foreground",
    },
  };

  const c = config[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
        c.tone,
      )}
    >
      {c.icon}
      <span>{c.label}</span>
    </span>
  );
}

export function GoogleMark({ className = "size-4 shrink-0" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

export function AuthErrorAlert({
  error,
  errorCode,
  busy,
  popupBlocked,
  onRetry,
  onRedirect,
  onDismiss,
  className,
}: {
  error: string | null;
  errorCode?: string | null | undefined;
  busy?: boolean | undefined;
  popupBlocked?: boolean | undefined;
  onRetry?: (() => void) | undefined;
  onRedirect?: (() => void) | undefined;
  onDismiss?: (() => void) | undefined;
  className?: string | undefined;
}) {
  const [showDetails, setShowDetails] = useState(false);
  const [hostname, setHostname] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setHostname(window.location.hostname || null);
    }
  }, []);

  if (!error) return null;

  const info = getAuthErrorPresentation(errorCode ?? null, error);

  return (
    <div
      role="alert"
      className={cn(
        "rounded-2xl border border-coral/30 bg-coral/8 p-3.5 text-left text-xs text-foreground",
        className,
      )}
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 size-4 shrink-0 text-coral" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[13px] font-semibold leading-snug text-foreground">{info.title}</p>
            {onDismiss && (
              <button
                type="button"
                onClick={onDismiss}
                aria-label="Dismiss sign-in error"
                className="press -mt-0.5 -mr-1 flex size-6 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
          <p className="mt-1 leading-relaxed text-muted-foreground break-words">{info.message}</p>

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {onRetry && (
              <button
                type="button"
                disabled={busy}
                onClick={onRetry}
                className="press inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-secondary disabled:opacity-45"
              >
                <RefreshCw className={cn("size-3", busy && "animate-spin")} />
                {busy ? "Retrying..." : "Try again"}
              </button>
            )}
            {popupBlocked && onRedirect && (
              <button
                type="button"
                disabled={busy}
                onClick={onRedirect}
                className="press inline-flex min-h-9 items-center rounded-full border border-border bg-secondary px-3 text-xs font-medium text-foreground hover:bg-secondary/80 disabled:opacity-45"
              >
                Use redirect sign-in
              </button>
            )}
            {info.isDomainError && (
              <button
                type="button"
                aria-expanded={showDetails}
                onClick={() => setShowDetails((prev) => !prev)}
                className="press inline-flex min-h-9 items-center gap-1 rounded-full px-2 text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                <span>Domain details</span>
                <ChevronDown
                  className={cn("size-3.5 transition-transform", showDetails && "rotate-180")}
                />
              </button>
            )}
          </div>

          {info.isDomainError && showDetails && (
            <div className="mt-2.5 space-y-1.5 rounded-xl border border-border bg-card/85 p-2.5 text-[11px] text-muted-foreground">
              {hostname && (
                <p className="flex flex-wrap items-center gap-1.5">
                  <span>Current host:</span>
                  <code className="max-w-full break-all rounded-md bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-foreground">
                    {hostname}
                  </code>
                </p>
              )}
              {info.consolePath && (
                <p className="leading-relaxed">
                  Add this host under{" "}
                  <span className="font-medium text-foreground">{info.consolePath}</span>.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
