"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { BrandIcon, DemandLensLogo } from "@/components/BrandMark";
import { fetchApiJson } from "@/lib/api";

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");

    if (!token.trim()) {
      setError("Reset token is missing. Request a new password reset link.");
      return;
    }
    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetchApiJson<{ message: string }>(
        "/auth/reset-password",
        {
          method: "POST",
          body: JSON.stringify({
            token: token.trim(),
            new_password: newPassword,
          }),
        }
      );
      setSuccess(res.message);
      setTimeout(() => {
        router.push("/login");
      }, 1200);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to reset password. The link may be invalid or expired."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="dl-surface-accent rounded-lg p-xl">
      <div className="flex flex-col gap-xs pb-md border-b border-outline/20">
        <span className="font-eyebrow text-eyebrow uppercase text-chart-forecast">
          Set New Password
        </span>
        <h1 className="font-headline text-headline-md text-on-surface-elevated">
          Choose a new password
        </h1>
        <p className="font-body text-body-sm text-secondary-muted">
          Enter your new password below (at least 8 characters).
        </p>
      </div>

      <form onSubmit={handleSubmit} className="mt-lg flex flex-col gap-md">
        <div className="flex flex-col gap-xs">
          <label
            htmlFor="new-password"
            className="font-label text-label-md text-on-surface"
          >
            New password
          </label>
          <input
            id="new-password"
            type="password"
            required
            minLength={8}
            maxLength={128}
            autoComplete="new-password"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            className="w-full rounded bg-surface-deep border border-outline/25 px-md py-sm font-body text-body-md text-on-surface placeholder:text-secondary-muted focus:border-chart-forecast focus:outline-none"
            placeholder="At least 8 characters"
          />
        </div>

        <div className="flex flex-col gap-xs">
          <label
            htmlFor="confirm-password"
            className="font-label text-label-md text-on-surface"
          >
            Confirm new password
          </label>
          <input
            id="confirm-password"
            type="password"
            required
            minLength={8}
            maxLength={128}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            className="w-full rounded bg-surface-deep border border-outline/25 px-md py-sm font-body text-body-md text-on-surface placeholder:text-secondary-muted focus:border-chart-forecast focus:outline-none"
            placeholder="Repeat your new password"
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

        {success && (
          <div className="rounded border border-chart-forecast/35 bg-primary-tint/20 p-md font-body text-body-sm text-chart-forecast">
            {success} Redirecting to Sign In…
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="inline-flex w-full items-center justify-center gap-sm rounded bg-primary px-md py-2.5 font-label text-label-lg text-on-primary hover:bg-primary-hover disabled:opacity-60 cursor-pointer"
        >
          <span>{loading ? "Resetting password…" : "Reset password"}</span>
          {!loading && (
            <BrandIcon name="arrow_forward" className="h-[16px] w-[16px]" />
          )}
        </button>
      </form>

      <div className="mt-lg border-t border-outline/20 pt-md text-center font-body text-body-sm text-secondary-muted">
        Need a new link?{" "}
        <Link
          href="/forgot-password"
          className="font-label text-label-md text-chart-forecast hover:underline"
        >
          Request password reset
        </Link>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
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
          <Suspense
            fallback={
              <div className="dl-surface rounded-lg p-xl font-body text-body-sm text-secondary-muted">
                Loading reset form…
              </div>
            }
          >
            <ResetPasswordForm />
          </Suspense>
        </div>
      </main>
    </div>
  );
}
