"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BrandIcon, DemandLensLogo } from "@/components/BrandMark";
import { fetchApiJson } from "@/lib/api";
import { saveToken } from "@/lib/auth";
import type { LoginResponse } from "@/types/api";

export default function LoginPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const result = await fetchApiJson<LoginResponse>("/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });

      saveToken(result.access_token);
      router.push("/dashboard");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to sign in. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative min-h-screen flex flex-col bg-canvas text-on-canvas font-body antialiased">
      {/* Top Navigation */}
      <header className="sticky top-0 z-40 bg-[#0f171d]/80 backdrop-blur-md border-b border-white/[0.06]">
        <div className="max-w-[1200px] mx-auto px-lg lg:px-2xl h-16 flex items-center justify-between gap-8">
          <Link
            href="/"
            className="flex items-center text-on-surface rounded-sm whitespace-nowrap shrink-0"
          >
            <DemandLensLogo size={24} />
          </Link>

          <nav
            aria-label="Auth navigation"
            className="hidden sm:flex items-center gap-xl"
          >
            <Link
              href="/"
              className="font-label text-label-md text-secondary-muted hover:text-on-surface hover:underline underline-offset-4 transition-colors duration-state-change ease-state-change whitespace-nowrap"
            >
              Overview
            </Link>
          </nav>

          <Link
            href="/register"
            className="inline-flex items-center justify-center px-4 py-2 rounded bg-primary text-on-primary hover:bg-primary-hover transition-all duration-200 hover:brightness-110 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="font-label text-label-md">Create workspace</span>
          </Link>
        </div>
      </header>

      {/* Main Auth Split Container */}
      <main className="relative flex-1 flex items-center bg-surface-deep dl-hero-atmosphere">
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none opacity-15"
          preserveAspectRatio="none"
          viewBox="0 0 1200 640"
          fill="none"
          aria-hidden="true"
        >
          <line x1="0" y1="160" x2="1200" y2="160" stroke="#334B4F" strokeWidth="1" />
          <line x1="0" y1="320" x2="1200" y2="320" stroke="#334B4F" strokeWidth="1" />
          <line x1="0" y1="480" x2="1200" y2="480" stroke="#334B4F" strokeWidth="1" />
          <line x1="400" y1="0" x2="400" y2="640" stroke="#334B4F" strokeWidth="1" />
          <line x1="800" y1="0" x2="800" y2="640" stroke="#334B4F" strokeWidth="1" />
        </svg>

        <div className="relative z-10 max-w-[1200px] w-full mx-auto px-lg lg:px-2xl py-2xl">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2xl items-center">
            {/* Editorial Context Panel */}
            <div className="hidden lg:flex lg:col-span-6 flex-col gap-lg">
              <span className="font-eyebrow text-eyebrow uppercase text-chart-forecast">
                DemandLens Workspace
              </span>
              <h1 className="font-headline text-display-lg-mobile xl:text-[44px] tracking-[-0.02em] leading-[1.08] text-on-surface text-balance">
                Return to your SKU forecasts and demand ledger.
              </h1>
              <p className="font-body text-body-lg text-secondary-muted max-w-lg text-pretty">
                Every workspace keeps business datasets, column mappings, and forecast evaluation results scoped to your business.
              </p>

              <div className="mt-sm grid grid-cols-3 divide-x divide-white/[0.08] rounded-md bg-canvas/75 border border-white/[0.08]">
                <div className="px-md py-md flex flex-col gap-xs">
                  <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                    Forecast lead
                  </span>
                  <span className="font-metric text-metric-md text-chart-forecast">
                    1–3 Weeks
                  </span>
                </div>
                <div className="px-md py-md flex flex-col gap-xs">
                  <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                    Benchmarks
                  </span>
                  <span className="font-metric text-metric-md text-on-surface">
                    MAE / RMSE
                  </span>
                </div>
                <div className="px-md py-md flex flex-col gap-xs">
                  <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                    Isolation
                  </span>
                  <span className="font-metric text-metric-md text-on-surface">
                    Per Business
                  </span>
                </div>
              </div>
            </div>

            {/* Sign In Card */}
            <div className="lg:col-span-6 flex justify-center lg:justify-end relative">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-6 rounded-2xl bg-[radial-gradient(ellipse_at_center,rgba(45,212,191,0.12),transparent_70%)] blur-2xl"
              />
              <div className="relative w-full max-w-md dl-surface-accent rounded-lg p-7 sm:p-8 border border-white/[0.08] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)] animate-fade-up">
                <div className="flex flex-col gap-xs">
                  <span className="font-eyebrow text-eyebrow uppercase text-chart-forecast">
                    Business Authentication
                  </span>
                  <h2 className="font-headline text-headline-lg-mobile sm:text-headline-lg tracking-[-0.02em] leading-[1.08] text-on-surface-elevated">
                    Welcome back
                  </h2>
                  <p className="font-body text-body-md text-secondary-muted">
                    Sign in to access your business datasets, SKU demand curves, and three-week forecasts.
                  </p>
                </div>

                <form onSubmit={handleSubmit} className="mt-lg flex flex-col gap-md">
                  <div className="flex flex-col gap-xs">
                    <label
                      htmlFor="email"
                      className="font-label text-label-md text-on-surface"
                    >
                      Email address
                    </label>
                    <input
                      id="email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      className="w-full rounded bg-surface-deep border border-white/[0.1] px-md py-sm font-body text-body-md text-on-surface placeholder:text-secondary-muted focus:border-teal-400/60 focus:ring-1 focus:ring-teal-400/30 focus:outline-none transition-colors"
                      placeholder="you@company.com"
                    />
                  </div>

                  <div className="flex flex-col gap-xs">
                    <div className="flex items-center justify-between gap-sm">
                      <label
                        htmlFor="password"
                        className="font-label text-label-md text-on-surface"
                      >
                        Password
                      </label>
                      <Link
                        href="/forgot-password"
                        className="font-label text-label-sm text-chart-forecast hover:underline"
                      >
                        Forgot password?
                      </Link>
                    </div>
                    <div className="relative">
                      <input
                        id="password"
                        type={showPassword ? "text" : "password"}
                        required
                        minLength={8}
                        autoComplete="current-password"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        className="w-full rounded bg-surface-deep border border-white/[0.1] pl-md pr-16 py-sm font-body text-body-md text-on-surface placeholder:text-secondary-muted focus:border-teal-400/60 focus:ring-1 focus:ring-teal-400/30 focus:outline-none transition-colors"
                        placeholder="Enter your password"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        className="absolute inset-y-0 right-0 px-md font-label text-label-md text-secondary-muted hover:text-on-surface-elevated transition-colors cursor-pointer"
                      >
                        {showPassword ? "Hide" : "Show"}
                      </button>
                    </div>
                  </div>

                  {error && (
                    <div
                      role="alert"
                      className="rounded border border-error/40 bg-error/10 p-md font-body text-body-sm text-error"
                    >
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="mt-xs inline-flex w-full items-center justify-center gap-sm rounded bg-primary px-md py-2.5 font-label text-label-lg text-on-primary hover:bg-primary-hover transition-all duration-200 hover:brightness-110 hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0 disabled:hover:brightness-100 cursor-pointer"
                  >
                    <span>{loading ? "Signing in…" : "Sign in"}</span>
                    {!loading && (
                      <BrandIcon name="arrow_forward" className="h-[16px] w-[16px]" />
                    )}
                  </button>
                </form>

                <div className="mt-lg border-t border-outline/20 pt-md flex flex-col gap-sm text-center font-body text-body-sm text-secondary-muted">
                  <p>
                    New to DemandLens?{" "}
                    <Link
                      href="/register"
                      className="font-label text-label-md text-chart-forecast hover:underline"
                    >
                      Create a business workspace
                    </Link>
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
