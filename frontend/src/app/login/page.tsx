
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { fetchApiJson } from "@/lib/api";
import { saveToken } from "@/lib/auth";
import type { LoginResponse, RegisterResponse } from "@/types/api";

export default function LoginPage() {
  const router = useRouter();

  const [isRegistering, setIsRegistering] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      if (isRegistering) {
        const result = await fetchApiJson<RegisterResponse>("/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email,
            password,
            business_name: businessName,
          }),
        });

        saveToken(result.access_token);
      } else {
        const result = await fetchApiJson<LoginResponse>("/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });

        saveToken(result.access_token);
      }

      router.push("/");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#07130f] px-4 py-10 text-white">
      <div className="w-full max-w-md rounded-2xl border border-emerald-900/50 bg-[#0d1f18] p-8 shadow-2xl">
        <div className="mb-8">
          <p className="mb-3 text-sm font-semibold tracking-[0.25em] text-emerald-400">
            DEMANDLENS
          </p>
          <h1 className="text-3xl font-semibold">
            {isRegistering ? "Create your workspace" : "Welcome back"}
          </h1>
          <p className="mt-2 text-sm text-emerald-100/60">
            {isRegistering
              ? "Start understanding your business demand."
              : "Sign in to access your demand intelligence dashboard."}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="email" className="mb-2 block text-sm text-emerald-100/80">
              Email
            </label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="w-full rounded-lg border border-emerald-900 bg-[#07130f] px-4 py-3 outline-none focus:border-emerald-400"
              placeholder="you@example.com"
            />
          </div>

          <div>
            <label htmlFor="password" className="mb-2 block text-sm text-emerald-100/80">
              Password
            </label>
            <input
              id="password"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="w-full rounded-lg border border-emerald-900 bg-[#07130f] px-4 py-3 outline-none focus:border-emerald-400"
              placeholder="At least 8 characters"
            />
          </div>

          {isRegistering && (
            <div>
              <label htmlFor="businessName" className="mb-2 block text-sm text-emerald-100/80">
                Business name
              </label>
              <input
                id="businessName"
                type="text"
                required
                value={businessName}
                onChange={(event) => setBusinessName(event.target.value)}
                className="w-full rounded-lg border border-emerald-900 bg-[#07130f] px-4 py-3 outline-none focus:border-emerald-400"
                placeholder="My Business"
              />
            </div>
          )}

          {error && (
            <p className="rounded-lg border border-red-900/60 bg-red-950/30 p-3 text-sm text-red-300">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-emerald-500 px-4 py-3 font-semibold text-[#07130f] transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading
              ? "Please wait..."
              : isRegistering
                ? "Create account"
                : "Sign in"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-emerald-100/60">
          {isRegistering
            ? "Already have an account?"
            : "New to DemandLens?"}{" "}
          <button
            type="button"
            onClick={() => {
              setIsRegistering(!isRegistering);
              setError("");
            }}
            className="font-semibold text-emerald-400 hover:text-emerald-300"
          >
            {isRegistering ? "Sign in" : "Create an account"}
          </button>
        </p>
      </div>
    </main>
  );
}
