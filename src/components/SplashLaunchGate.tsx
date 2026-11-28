import { useEffect, useState, type ReactNode } from "react";
import { useFocus } from "@/lib/focus-store";
import { hideNativeSplashScreen, isCapacitorNative } from "@/lib/capacitor-native";
import { LogoMark } from "@/components/ui-kit";
import { cn } from "@/lib/utils";

export function SplashLaunchGate({ children }: { children: ReactNode }) {
  const f = useFocus();
  const skipDelay = typeof import.meta !== "undefined" && import.meta.env?.MODE === "test";

  const [minDelayDone, setMinDelayDone] = useState(skipDelay);
  const [exiting, setExiting] = useState(false);
  const [dismissed, setDismissed] = useState(skipDelay);

  useEffect(() => {
    if (skipDelay) return;
    if (isCapacitorNative()) {
      void hideNativeSplashScreen();
    }
    const t = window.setTimeout(() => setMinDelayDone(true), 520);
    return () => window.clearTimeout(t);
  }, [skipDelay]);

  useEffect(() => {
    if (skipDelay || !f.ready || !minDelayDone || dismissed) return;
    setExiting(true);
    const t = window.setTimeout(() => setDismissed(true), 240);
    return () => window.clearTimeout(t);
  }, [skipDelay, f.ready, minDelayDone, dismissed]);

  return (
    <>
      {children}
      {!dismissed && (
        <div
          aria-label="Launching Focus"
          className={cn(
            "fixed inset-0 z-50 flex flex-col items-center justify-center bg-background px-6 text-center transition-opacity duration-300",
            exiting ? "pointer-events-none opacity-0" : "opacity-100",
          )}
        >
          <div className="flex flex-col items-center">
            <div className="flex size-24 items-center justify-center rounded-[30px] border border-black/5 bg-[#F2F2F2] shadow-sm dark:border-white/10 dark:bg-card">
              <LogoMark className="size-13" />
            </div>
            <span className="mt-5 text-xl font-bold tracking-tight text-foreground">Focus</span>
            <p className="mt-1.5 text-sm text-muted-foreground">Make time for what matters.</p>
          </div>
        </div>
      )}
    </>
  );
}
