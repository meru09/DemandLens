"use client";

import { useState } from "react";
import Link from "next/link";
import { BrandIcon, DemandLensLogo } from "@/components/BrandMark";
import { fetchApiJson } from "@/lib/api";

type ForgotPasswordResponse = {
  message: string;
  dev_reset_url?: string | null;
};

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<ForgotPasswordResponse | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setResult(null);
    setLoading(true);

    try {
      const response = await fetchApiJson<ForgotPasswordResponse>(
        "/auth/forgot-password",
        {
          method: "POST",
          body: JSON.stringify({ email: email.trim() }),
        }
      );
      setResult(response);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to process your request. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative min-h-screen flex flex-col bg-canvas text-on-canvas font-body antialiased">
      <header className="sticky top-0 z-40 bg-surface-deep/90 backdrop-blur-md border-b border-outline/20">
        <div className="max-w-[1200px] mx-auto px-lg lg:px-2xl h-16 flex items-center justify-between gap-8">
          <Link
            href="/"
            className="flex items-center text-on-surface rounded-sm whitespace-nowrap shrink-0"
          >
            <DemandLensLogo size={24} />
          </Link>
          <Link
            href="/login"
            className="inline-flex items-center justify-center px-4 py-2 rounded bg-surface-elevated text-on-surface border border-outline/25 hover:border-chart-forecast/40 transition-colors whitespace-nowrap shrink-0"
          >
            <span className="font-label text-label-md">Sign in</span>
          </Link>
        </div>
      </header>

      <main className="relative flex-1 flex items-center bg-surface-deep dl-hero-atmosphere">
        <div className="relative z-10 max-w-md w-full mx-auto px-lg py-2xl">
          <div className="dl-surface-accent rounded-lg p-xl">
            <div className="flex flex-col gap-xs pb-md border-b border-outline/20">
              <span className="font-eyebrow text-eyebrow uppercase text-chart-forecast">
                Account Recovery
              </span>
              <h1 className="font-headline text-headline-md text-on-surface-elevated">
                Reset your password
              </h1>
              <p className="font-body text-body-sm text-secondary-muted">
                Enter your registered email address to generate a 30-minute
                password reset link.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="mt-lg flex flex-col gap-md">
              <div className="flex flex-col gap-xs">
                <label
                  htmlFor="forgot-email"
                  className="font-label text-label-md text-on-surface"
                >
                  Email address
                </label>
                <input
                  id="forgot-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="w-full rounded bg-surface-deep border border-outline/25 px-md py-sm font-body text-body-md text-on-surface placeholder:text-secondary-muted focus:border-chart-forecast focus:outline-none"
                  placeholder="you@company.com"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded border border-error/40 bg-error/10 p-md font-body text-body-sm text-error"
                >
                  {error}
                </div>
              )}

              {result && (
                <div className="rounded border border-chart-forecast/35 bg-primary-tint/20 p-md flex flex-col gap-sm">
                  <p className="font-body text-body-sm text-on-surface">
                    {result.message}
                  </p>
                  {result.dev_reset_url && (
                    <div className="border-t border-outline/20 pt-sm flex flex-col gap-xs">
                      <span className="font-eyebrow text-eyebrow uppercase text-chart-forecast">
                        Development preview: open reset link
                      </span>
                      <Link
                        href={
                          result.dev_reset_url.startsWith("http")
                            ? new URL(result.dev_reset_url).pathname +
                              new URL(result.dev_reset_url).search
                            : result.dev_reset_url
                        }
                        className="font-metric text-metric-sm text-chart-forecast hover:underline break-all"
                      >
                        {result.dev_reset_url}
                      </Link>
                    </div>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="inline-flex w-full items-center justify-center gap-sm rounded bg-primary px-md py-2.5 font-label text-label-lg text-on-primary hover:bg-primary-hover disabled:opacity-60 cursor-pointer"
              >
                <span>{loading ? "Generating link…" : "Send reset link"}</span>
                {!loading && (
                  <BrandIcon
                    name="arrow_forward"
                    className="h-[16px] w-[16px]"
                  />
                )}
              </button>
            </form>

            <div className="mt-lg border-t border-outline/20 pt-md text-center font-body text-body-sm text-secondary-muted">
              Remembered your password?{" "}
              <Link
                href="/login"
                className="font-label text-label-md text-chart-forecast hover:underline"
              >
                Back to sign in
              </Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
