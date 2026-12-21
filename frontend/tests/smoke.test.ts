import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const FRONTEND_ROOT = path.resolve(import.meta.dirname, "..");

test("auth token helpers persist and clear token in localStorage", async () => {
  const store = new Map<string, string>();
  (globalThis as Record<string, unknown>).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    },
  };

  const auth = await import("../src/lib/auth.ts");
  assert.equal(auth.getToken(), null);
  auth.saveToken("jwt-token-123");
  assert.equal(auth.getToken(), "jwt-token-123");
  auth.clearToken();
  assert.equal(auth.getToken(), null);
});

test("fetchApiJson throws meaningful error on network failure and passes AbortError", async () => {
  const api = await import("../src/lib/api.ts");

  globalThis.fetch = (async () => {
    throw new TypeError("Failed to fetch");
  }) as typeof fetch;

  await assert.rejects(
    () => api.fetchApiJson("/auth/login", { method: "POST" }),
    (err: unknown) => {
      assert.ok(err instanceof api.ApiError);
      assert.equal(err.status, 0);
      assert.match(err.message, /Unable to reach the DemandLens backend/);
      return true;
    }
  );

  globalThis.fetch = (async () => {
    throw new DOMException("Aborted", "AbortError");
  }) as typeof fetch;

  await assert.rejects(
    () => api.fetchApiJson("/businesses"),
    (err: unknown) => err instanceof DOMException && err.name === "AbortError"
  );
});

test("fetchAuthenticatedJson attaches Bearer header and parses API errors", async () => {
  const api = await import("../src/lib/api.ts");
  let capturedAuth = "";

  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    capturedAuth = headers.get("Authorization") ?? "";
    return new Response(JSON.stringify({ detail: "Invalid credentials" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  await assert.rejects(
    () => api.fetchAuthenticatedJson("/auth/me", "tok-abc"),
    (err: unknown) =>
      err instanceof api.ApiError &&
      err.status === 401 &&
      err.message === "Invalid credentials"
  );
  assert.equal(capturedAuth, "Bearer tok-abc");
});

test("critical DemandLens pages and components exist with expected endpoints", () => {
  const checks: Array<[string, RegExp]> = [
    ["src/app/login/page.tsx", /\/auth\/login/],
    ["src/app/login/page.tsx", /\/forgot-password/],
    ["src/app/forgot-password/page.tsx", /\/auth\/forgot-password/],
    ["src/app/reset-password/page.tsx", /\/auth\/reset-password/],
    ["src/app/register/page.tsx", /\/auth\/register/],
    ["src/components/BusinessSwitcher.tsx", /createBusiness/],
    ["src/app/(app)/datasets/page.tsx", /\/datasets/],
    ["src/app/(app)/forecasts/page.tsx", /fetchBusinessProductForecast/],
    ["src/app/(app)/insights/page.tsx", /fetchBusinessProductAiInsights/],
    ["src/app/(app)/settings/page.tsx", /\/members/],
    ["src/app/(app)/settings/page.tsx", /Danger Zone/],
    ["src/app/(app)/settings/page.tsx", /renameBusiness/],
    ["src/app/(app)/settings/page.tsx", /\/auth\/change-password/],
    ["src/app/(app)/settings/page.tsx", /Upload limits/],
    ["src/app/(app)/settings/page.tsx", /Pending requests/],
    ["src/app/register/page.tsx", /Join workspace \(Member\)/],
    ["src/components/AppShell.tsx", /Waiting for workspace approval/],
    ["src/lib/workspace-context.tsx", /deleteBusiness/],
  ];

  for (const [relPath, pattern] of checks) {
    const fullPath = path.join(FRONTEND_ROOT, relPath);
    assert.ok(fs.existsSync(fullPath), `Missing ${relPath}`);
    const content = fs.readFileSync(fullPath, "utf-8");
    assert.match(content, pattern, `Pattern ${pattern} not found in ${relPath}`);
  }
});

test("workspace dataset persistence preserves on same business, clears on switch, and falls back if deleted", async () => {
  const ctx = await import("../src/lib/workspace-selection.ts");
  const processed = [
    { dataset_id: 10, original_filename: "a.csv", status: "processed", uploaded_at: "2026-01-01" },
    { dataset_id: 20, original_filename: "b.csv", status: "processed", uploaded_at: "2026-01-02" },
  ];

  // 1. Refreshing with the same business does NOT clear stored dataset and preserves selection
  assert.equal(ctx.shouldClearSelectedDataset(1, 1), false);
  assert.equal(ctx.resolveSelectedDatasetId(processed, null, 20), 20);

  // 2. Switching to a different business clears the old dataset selection
  assert.equal(ctx.shouldClearSelectedDataset(1, 2), true);
  assert.equal(ctx.resolveSelectedDatasetId(processed, null, null), 10);

  // 3. Deleted or unavailable dataset falls back safely to first processed dataset (or null if empty)
  assert.equal(ctx.resolveSelectedDatasetId(processed, null, 999), 10);
  assert.equal(ctx.resolveSelectedDatasetId([], null, 20), null);
});
