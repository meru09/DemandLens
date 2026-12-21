"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BrandIcon, DemandLensLogo } from "@/components/BrandMark";
import { fetchApiJson } from "@/lib/api";
import { saveToken } from "@/lib/auth";
import type { RegisterResponse } from "@/types/api";

export default function RegisterPage() {
  const router = useRouter();

  const [role, setRole] = useState<"OWNER" | "MEMBER">("OWNER");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [businessName, setBusinessName] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const isMember = role === "MEMBER";

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const result = await fetchApiJson<RegisterResponse>("/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
          business_name: businessName.trim(),
          role,
        }),
      });

      saveToken(result.access_token);
      router.push("/dashboard");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to create your workspace. Please try again."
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
            href="/login"
            className="inline-flex items-center justify-center px-4 py-2 rounded bg-surface-elevated text-on-surface border border-white/[0.08] hover:border-teal-400/40 transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="font-label text-label-md">Sign in</span>
          </Link>
        </div>
      </header>

      {/* Main Registration Split Container */}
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
            {/* Editorial Onboarding Context */}
            <div className="hidden lg:flex lg:col-span-6 flex-col gap-lg">
              <span className="font-eyebrow text-eyebrow uppercase text-chart-forecast">
                Isolated Retail Intelligence
              </span>
              <h1 className="font-headline text-display-lg-mobile xl:text-[44px] tracking-[-0.02em] leading-[1.08] text-on-surface text-balance">
                Start forecasting in three calm steps.
              </h1>
              <p className="font-body text-body-lg text-secondary-muted max-w-lg text-pretty">
                Initialize a business-scoped workspace for your sales history, map required columns, and benchmark recursive 3-week projections against naive baselines.
              </p>

              <ol className="mt-sm divide-y divide-outline/20 border-y border-outline/20">
                <li className="py-md flex items-baseline gap-md">
                  <span className="font-metric text-metric-sm text-chart-forecast">
                    01
                  </span>
                  <span className="font-body text-body-md text-on-surface">
                    Upload a CSV or Excel transaction file up to 50 MB
                  </span>
                </li>
                <li className="py-md flex items-baseline gap-md">
                  <span className="font-metric text-metric-sm text-chart-forecast">
                    02
                  </span>
                  <span className="font-body text-body-md text-on-surface">
                    Map date, SKU, and quantity with automatic weekly cleaning
                  </span>
                </li>
                <li className="py-md flex items-baseline gap-md">
                  <span className="font-metric text-metric-sm text-chart-forecast">
                    03
                  </span>
                  <span className="font-body text-body-md text-on-surface">
                    Inspect SKU horizons, MAE/RMSE holdouts, and AI executive briefs
                  </span>
                </li>
              </ol>
            </div>

            {/* Registration Card */}
            <div className="lg:col-span-6 flex justify-center lg:justify-end relative">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-6 rounded-2xl bg-[radial-gradient(ellipse_at_center,rgba(45,212,191,0.12),transparent_70%)] blur-2xl"
              />
              <div className="relative w-full max-w-md dl-surface-accent rounded-lg p-6 sm:p-7 border border-white/[0.08] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)] animate-fade-up">
                <div className="flex flex-col gap-xs">
                  <span className="font-eyebrow text-eyebrow uppercase text-chart-forecast">
                    {isMember ? "Team Membership" : "New Business Setup"}
                  </span>
                  <h2 className="font-headline text-headline-lg-mobile sm:text-headline-lg tracking-[-0.02em] leading-[1.08] text-on-surface-elevated">
                    {isMember ? "Join a workspace" : "Create your workspace"}
                  </h2>
                  <p className="font-body text-body-md text-secondary-muted">
                    {isMember
                      ? "Request access to an existing business workspace. The owner will approve your membership in Settings."
                      : "Register an owner account and initialize an isolated retail intelligence workspace for your business."}
                  </p>
                </div>

                <div
                  role="group"
                  aria-label="Registration role"
                  className="mt-5 grid grid-cols-2 rounded-md bg-surface-deep/90 border border-white/[0.08] p-1 gap-1"
                >
                  <button
                    type="button"
                    aria-label="Create workspace (Owner)"
                    aria-pressed={!isMember}
                    onClick={() => {
                      setRole("OWNER");
                      setError("");
                    }}
                    className={`flex flex-col items-center justify-center rounded px-3 py-2 transition-all duration-200 cursor-pointer ${
                      !isMember
                        ? "bg-primary text-on-primary shadow-sm"
                        : "text-secondary-muted hover:text-on-surface"
                    }`}
                  >
                    <span className="font-label text-label-sm leading-tight">
                      Create workspace
                    </span>
                    <span
                      className={`mt-0.5 font-eyebrow text-[10px] tracking-wider uppercase leading-none ${
                        !isMember ? "text-on-primary/80" : "text-secondary-muted/75"
                      }`}
                    >
                      OWNER
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label="Join workspace (Member)"
                    aria-pressed={isMember}
                    onClick={() => {
                      setRole("MEMBER");
                      setError("");
                    }}
                    className={`flex flex-col items-center justify-center rounded px-3 py-2 transition-all duration-200 cursor-pointer ${
                      isMember
                        ? "bg-primary text-on-primary shadow-sm"
                        : "text-secondary-muted hover:text-on-surface"
                    }`}
                  >
                    <span className="font-label text-label-sm leading-tight">
                      Join workspace
                    </span>
                    <span
                      className={`mt-0.5 font-eyebrow text-[10px] tracking-wider uppercase leading-none ${
                        isMember ? "text-on-primary/80" : "text-secondary-muted/75"
                      }`}
                    >
                      MEMBER
                    </span>
                  </button>
                </div>

                <form onSubmit={handleSubmit} className="mt-5 flex flex-col space-y-4">
                  <div className="flex flex-col gap-xs">
                    <label
                      htmlFor="businessName"
                      className="font-label text-label-md text-on-surface"
                    >
                      {isMember ? "Existing business name" : "Business name"}
                    </label>
                    <input
                      id="businessName"
                      type="text"
                      required
                      minLength={2}
                      maxLength={150}
                      value={businessName}
                      onChange={(event) => setBusinessName(event.target.value)}
                      className="w-full rounded bg-surface-deep border border-white/[0.1] px-md py-sm font-body text-body-md text-on-surface placeholder:text-secondary-muted focus:border-teal-400/60 focus:ring-1 focus:ring-teal-400/30 focus:outline-none transition-colors"
                      placeholder="North Coast Supply Co."
                    />
                  </div>

                  <div className="flex flex-col gap-xs">
                    <label
                      htmlFor="email"
                      className="font-label text-label-md text-on-surface"
                    >
                      Work email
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
                    <label
                      htmlFor="password"
                      className="font-label text-label-md text-on-surface"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="password"
                        type={showPassword ? "text" : "password"}
                        required
                        minLength={8}
                        maxLength={128}
                        autoComplete="new-password"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        className="w-full rounded bg-surface-deep border border-white/[0.1] pl-md pr-16 py-sm font-body text-body-md text-on-surface placeholder:text-secondary-muted focus:border-teal-400/60 focus:ring-1 focus:ring-teal-400/30 focus:outline-none transition-colors"
                        placeholder="At least 8 characters"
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
                    <span>
                      {loading
                        ? isMember
                          ? "Sending request…"
                          : "Creating workspace…"
                        : isMember
                          ? "Request to join"
                          : "Create workspace"}
                    </span>
                    {!loading && (
                      <BrandIcon name="arrow_forward" className="h-[16px] w-[16px]" />
                    )}
                  </button>
                </form>

                <div className="mt-5 border-t border-white/[0.08] pt-4 flex flex-col gap-xs text-center font-body text-body-sm text-secondary-muted">
                  <p>
                    Already have an account?{" "}
                    <Link
                      href="/login"
                      className="font-label text-label-md text-chart-forecast hover:underline"
                    >
                      Sign in
                    </Link>
                  </p>
                  <p>
                    <Link
                      href="/forgot-password"
                      className="font-label text-label-sm text-secondary-muted hover:text-chart-forecast hover:underline"
                    >
                      Forgot your password?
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
