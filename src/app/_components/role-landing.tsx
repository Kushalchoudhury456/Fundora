import Link from "next/link";
import { LogoutButton } from "./logout-button";

type RoleLandingProps = {
  displayName: string;
  roleLabel: string;
};

export function RoleLanding({ displayName, roleLabel }: RoleLandingProps) {
  return (
    <main className="min-h-dvh bg-[#f3f5f2] px-4 py-6 text-slate-950 sm:px-8 sm:py-10">
      <div className="mx-auto max-w-5xl">
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm sm:px-7">
          <Link
            aria-label="Fundora home"
            className="inline-flex items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-700"
            href="/"
          >
            <span className="grid size-9 place-items-center rounded-xl bg-emerald-900 text-base font-black text-white">
              F
            </span>
            <span className="text-lg font-semibold tracking-tight">Fundora</span>
          </Link>
          <div className="flex items-center gap-4">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold text-slate-900">{displayName}</p>
              <p className="text-xs text-slate-500">{roleLabel}</p>
            </div>
            <LogoutButton />
          </div>
        </header>

        <section className="mt-8 overflow-hidden rounded-[1.75rem] bg-[#123b35] px-7 py-10 text-white shadow-lg sm:mt-12 sm:px-12 sm:py-14">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#c4e6a6]">
            {roleLabel} workspace
          </p>
          <h1 className="mt-4 max-w-2xl text-3xl font-semibold leading-tight tracking-tight sm:text-5xl">
            Welcome, {displayName}.
          </h1>
          <p className="mt-5 max-w-xl text-sm leading-6 text-emerald-50/80 sm:text-base sm:leading-7">
            Your account is securely signed in. Fundora&apos;s grant workflow
            tools will be available here as they are built.
          </p>
        </section>

        <p className="mt-6 px-1 text-sm text-slate-500">
          Signed in with the {roleLabel.toLowerCase()} role.
        </p>
      </div>
    </main>
  );
}
