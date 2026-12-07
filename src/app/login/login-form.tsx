"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  isLoginPassword,
  normalizeLoginEmail,
} from "@/lib/auth/login-input";

const EMAIL_ERROR = "Enter a valid email address.";
const PASSWORD_ERROR = "Enter a password.";

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [emailError, setEmailError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setStatus("");

    const normalizedEmail = normalizeLoginEmail(email);
    const validPassword = isLoginPassword(password);
    setEmailError(normalizedEmail ? "" : EMAIL_ERROR);
    setPasswordError(validPassword ? "" : PASSWORD_ERROR);
    if (!normalizedEmail || !validPassword) {
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalizedEmail, password }),
      });

      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setError(
          response.status === 401
            ? "The email or password you entered is incorrect."
            : response.status === 400
              ? "Check your email and password, then try again."
              : "We couldn't sign you in right now. Please try again.",
        );
        return;
      }

      if (
        typeof payload !== "object" ||
        payload === null ||
        !("redirectTo" in payload) ||
        (payload.redirectTo !== "/program-officer" &&
          payload.redirectTo !== "/reviewer")
      ) {
        setError("We couldn't complete sign-in. Please try again.");
        return;
      }

      setStatus("Signed in. Redirecting to your workspace…");
      setEmail("");
      setPassword("");
      router.replace(payload.redirectTo);
      router.refresh();
    } catch {
      setError("We couldn't connect. Check your connection and try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form className="mt-8 space-y-5" noValidate onSubmit={handleSubmit}>
      <div>
        <label
          className="mb-2 block text-sm font-semibold text-slate-800"
          htmlFor="email"
        >
          Work email
        </label>
        <input
          autoComplete="username"
          autoCapitalize="none"
          className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3.5 text-base text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-emerald-700 focus:ring-4 focus:ring-emerald-700/10"
          id="email"
          inputMode="email"
          name="email"
          onChange={(event) => {
            setEmail(event.currentTarget.value);
            setEmailError("");
          }}
          aria-describedby={emailError ? "email-error" : undefined}
          aria-invalid={Boolean(emailError)}
          placeholder="you@organization.org"
          required
          spellCheck={false}
          type="email"
          value={email}
        />
        {emailError ? (
          <p className="mt-2 text-sm text-rose-700" id="email-error">
            {emailError}
          </p>
        ) : null}
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between gap-4">
          <label className="block text-sm font-semibold text-slate-800" htmlFor="password">
            Password
          </label>
        </div>
        <div className="relative">
          <input
            autoComplete="current-password"
            className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3.5 pr-20 text-base text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-emerald-700 focus:ring-4 focus:ring-emerald-700/10"
            id="password"
            name="password"
            onChange={(event) => {
              setPassword(event.currentTarget.value);
              setPasswordError("");
            }}
            aria-describedby={passwordError ? "password-error" : undefined}
            aria-invalid={Boolean(passwordError)}
            placeholder="Enter your password"
            required
            type={showPassword ? "text" : "password"}
            value={password}
          />
          <button
            aria-label={showPassword ? "Hide password" : "Show password"}
            aria-pressed={showPassword}
            className="absolute inset-y-0 right-3 my-auto rounded-lg px-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
            onClick={() => setShowPassword((visible) => !visible)}
            type="button"
          >
            {showPassword ? "Hide" : "Show"}
          </button>
        </div>
        {passwordError ? (
          <p className="mt-2 text-sm text-rose-700" id="password-error">
            {passwordError}
          </p>
        ) : null}
      </div>

      {error ? (
        <p
          aria-live="assertive"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800"
          role="alert"
        >
          {error}
        </p>
      ) : null}
      {status ? (
        <p
          aria-live="polite"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"
          role="status"
        >
          {status}
        </p>
      ) : null}

      <button
        aria-busy={isSubmitting}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-900 px-5 py-3.5 text-base font-semibold text-white shadow-sm transition hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:cursor-wait disabled:opacity-70"
        disabled={isSubmitting}
        type="submit"
      >
        {isSubmitting ? (
          <>
            <span
              aria-hidden="true"
              className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
            />
            Signing in…
          </>
        ) : (
          "Sign in securely"
        )}
      </button>

      <p className="text-center text-xs leading-5 text-slate-500">
        Your account access is managed by your Fundora program administrator.
      </p>
    </form>
  );
}
