import { Suspense } from "react";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/authorization";
import { getRoleLandingPath } from "@/lib/auth/roles";
import { LoginForm } from "./login-form";

function LoginFallback() {
  return (
    <main className="grid min-h-dvh place-items-center bg-background p-6">
      <p className="text-sm font-medium text-slate-600">Loading secure sign-in…</p>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginFallback />}>
      <LoginPageContent />
    </Suspense>
  );
}

async function LoginPageContent() {
  const user = await getCurrentUser();
  if (user) {
    redirect(getRoleLandingPath(user.role));
  }

  return (
    <main className="min-h-dvh bg-background px-4 py-5 text-foreground sm:px-6 sm:py-8">
      <div className="mx-auto grid min-h-[calc(100dvh-2.5rem)] max-w-6xl overflow-hidden rounded-[1.75rem] bg-white shadow-[0_28px_90px_-42px_rgba(15,48,38,0.42)] sm:min-h-[calc(100dvh-4rem)] lg:grid-cols-[1.04fr_0.96fr]">
        <section className="relative flex min-h-64 flex-col justify-between overflow-hidden bg-brand-primary px-7 py-7 text-white sm:px-10 sm:py-9 lg:min-h-[680px] lg:px-12 lg:py-11">
          <div
            aria-hidden="true"
            className="absolute -right-24 -top-28 size-80 rounded-full border border-white/10"
          />
          <div
            aria-hidden="true"
            className="absolute -right-10 -top-14 size-52 rounded-full border border-white/10"
          />
          <Link
            className="relative inline-flex w-fit items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
            href="/"
          >
            <span className="grid size-10 place-items-center rounded-xl bg-accent text-lg font-black text-brand-primary">
              F
            </span>
            <span className="text-xl font-semibold tracking-tight">Fundora</span>
          </Link>

          <div className="relative max-w-lg py-7 lg:py-12">
            <p className="mb-4 text-xs font-bold uppercase tracking-[0.2em] text-[#c4e6a6]">
              Funding with clarity
            </p>
            <h1 className="max-w-md text-3xl font-semibold leading-tight tracking-tight sm:text-4xl lg:text-[2.75rem]">
              Good work deserves a fair review.
            </h1>
            <p className="mt-5 max-w-md text-sm leading-6 text-emerald-50/75 sm:text-base sm:leading-7">
              A thoughtful, transparent workspace for the people moving
              community funding forward.
            </p>

            <div className="mt-8 hidden max-w-sm rounded-2xl border border-white/10 bg-white/[0.07] p-5 backdrop-blur-sm lg:block">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-white/85">
                  A considered process
                </span>
                <span className="rounded-full bg-[#c4e6a6]/15 px-2.5 py-1 text-[11px] font-semibold text-[#d8f3c1]">
                  Built for trust
                </span>
              </div>
              <div className="mt-5 flex items-center gap-3">
                <span className="grid size-9 place-items-center rounded-full bg-[#c4e6a6]/15 text-sm font-semibold text-[#d8f3c1]">
                  01
                </span>
                <span className="h-px flex-1 bg-white/20" />
                <span className="grid size-9 place-items-center rounded-full bg-white/10 text-sm font-semibold text-white/70">
                  02
                </span>
                <span className="h-px flex-1 bg-white/20" />
                <span className="grid size-9 place-items-center rounded-full bg-white/10 text-sm font-semibold text-white/70">
                  03
                </span>
              </div>
              <div className="mt-3 flex justify-between text-[11px] text-white/55">
                <span>Apply</span>
                <span>Review</span>
                <span>Decide</span>
              </div>
            </div>
          </div>

          <p className="relative text-xs text-white/55">
            A secure workspace for Fundora program teams and reviewers.
          </p>
        </section>

        <section className="flex items-center justify-center px-6 py-10 sm:px-12 lg:px-14">
          <div className="w-full max-w-md">
            <div className="mb-8 inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-emerald-600" />
              Secure account access
            </div>
            <h2 className="text-3xl font-semibold tracking-tight text-slate-950">
              Welcome back
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Sign in to continue to your Fundora workspace.
            </p>
            <LoginForm />
            <div className="mt-8 border-t border-slate-200 pt-5 text-center text-xs text-slate-500">
              Need access? Contact your program administrator.
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
