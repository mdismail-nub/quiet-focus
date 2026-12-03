import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { act } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SplashLaunchGate } from "@/components/SplashLaunchGate";
import { FocusProvider } from "@/lib/focus-store";
import { computeAnalytics, computeGamificationSummary } from "@/lib/gamification";
import { routeTree } from "@/routeTree.gen";

const ROUTES = [
  "/",
  "/deep-focus",
  "/progress",
  "/leaderboard",
  "/social",
  "/settings",
  "/notifications",
  "/widgets",
];

function clearDocumentShell() {
  for (const attr of [...document.documentElement.attributes]) {
    document.documentElement.removeAttribute(attr.name);
  }
  for (const attr of [...document.body.attributes]) {
    document.body.removeAttribute(attr.name);
  }
  document.head.innerHTML = "";
  document.body.innerHTML = "";
}

async function hydrateRouteAndCollectWarnings(
  path: string,
  mutateDomBeforeHydration?: () => void,
): Promise<string[]> {
  const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
  const recoverableErrors: unknown[] = [];

  const ssrQueryClient = new QueryClient();
  const ssrRouter = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    context: { queryClient: ssrQueryClient },
    isServer: true,
  });
  await ssrRouter.load();

  const ssrHtml = renderToString(
    <QueryClientProvider client={ssrQueryClient}>
      <RouterProvider router={ssrRouter} />
    </QueryClientProvider>,
  );

  const parser = new DOMParser();
  const parsed = parser.parseFromString(ssrHtml, "text/html");
  clearDocumentShell();
  for (const attr of [...parsed.documentElement.attributes]) {
    document.documentElement.setAttribute(attr.name, attr.value);
  }
  for (const attr of [...parsed.body.attributes]) {
    document.body.setAttribute(attr.name, attr.value);
  }
  document.head.innerHTML = parsed.head.innerHTML;
  document.body.innerHTML = parsed.body.innerHTML;

  mutateDomBeforeHydration?.();

  const clientQueryClient = new QueryClient();
  const clientRouter = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    context: { queryClient: clientQueryClient },
    isServer: false,
  });
  (clientRouter as unknown as { ssr: boolean }).ssr = true;
  await clientRouter.load();

  let root: ReturnType<typeof hydrateRoot> | undefined;
  await act(async () => {
    root = hydrateRoot(
      document,
      <QueryClientProvider client={clientQueryClient}>
        <RouterProvider router={clientRouter} />
      </QueryClientProvider>,
      {
        onRecoverableError: (err) => {
          recoverableErrors.push(err);
        },
      },
    );
  });

  await act(async () => {
    root?.unmount();
  });

  return [
    ...recoverableErrors.map((e) => String(e)),
    ...errorSpy.mock.calls.map((args) => args.map(String).join(" ")),
    ...warnSpy.mock.calls.map((args) => args.map(String).join(" ")),
  ].filter((msg) => /hydrat|mismatch|did not match|text content/i.test(msg));
}

describe("SSR and hydration determinism", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    clearDocumentShell();
  });

  for (const path of ROUTES) {
    it(`hydrates route ${path} without hydration mismatches`, async () => {
      const hydrationErrors = await hydrateRouteAndCollectWarnings(path);
      expect(hydrationErrors).toEqual([]);
    });
  }

  it("tolerates extension-injected attributes on html and body during hydration", async () => {
    const hydrationErrors = await hydrateRouteAndCollectWarnings("/", () => {
      document.documentElement.setAttribute("data-ext-installed", "true");
      document.body.setAttribute("data-ext-injected", "1");
    });
    expect(hydrationErrors).toEqual([]);
  });

  it("hydrates SplashLaunchGate cleanly without mismatches", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const recoverableErrors: unknown[] = [];

    const tree = (
      <FocusProvider>
        <SplashLaunchGate>
          <main>Child content</main>
        </SplashLaunchGate>
      </FocusProvider>
    );

    const container = document.createElement("div");
    container.innerHTML = renderToString(tree);
    document.body.appendChild(container);

    let root: ReturnType<typeof hydrateRoot> | undefined;
    await act(async () => {
      root = hydrateRoot(container, tree, {
        onRecoverableError: (err) => recoverableErrors.push(err),
      });
    });
    await act(async () => {
      root?.unmount();
    });

    const hydrationErrors = [
      ...recoverableErrors.map((e) => String(e)),
      ...errorSpy.mock.calls.map((args) => args.map(String).join(" ")),
    ].filter((msg) => /hydrat|mismatch|did not match|text content/i.test(msg));

    expect(hydrationErrors).toEqual([]);
  });

  it("keeps pre-hydration gamification and analytics day keys deterministic at noon UTC epoch", () => {
    const g = computeGamificationSummary([], 60, {}, [], 43_200_000);
    const a = computeAnalytics([], 43_200_000);

    expect(g.challenges.every((c) => c.dayKey === "1970-01-01")).toBe(true);
    expect(a.todayMinutes).toBe(0);
    expect(a.series.daily).toHaveLength(7);
  });
});
