type RoleLandingProps = {
  displayName: string;
  roleLabel: string;
};

export function RoleLanding({ displayName, roleLabel }: RoleLandingProps) {
  return (
    <div className="space-y-7">
      <section>
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-brand-primary">
          {roleLabel} workspace
        </p>
        <h2 className="mt-2 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          Welcome back, {displayName}
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted sm:text-base">
          Your Fundora workspace is ready. Grant program tools will appear here
          as they become available.
        </p>
      </section>

      <section
        aria-labelledby="workspace-status-title"
        className="surface-card flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:p-8"
      >
        <span
          aria-hidden="true"
          className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent-soft text-brand-primary"
        >
          <svg
            className="size-6"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.7"
            viewBox="0 0 24 24"
          >
            <path d="M4 7.5h16M6.5 4h11A2.5 2.5 0 0 1 20 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-11A2.5 2.5 0 0 1 6.5 4Z" />
            <path d="M8 12h8M8 15.5h5" />
          </svg>
        </span>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">
            Your overview
          </p>
          <h3
            className="mt-1 text-lg font-semibold tracking-tight text-foreground"
            id="workspace-status-title"
          >
            Your workspace is set up
          </h3>
          <p className="mt-1 text-sm leading-6 text-muted">
            We&apos;re building the grant-management tools for this workspace.
            No application or review data is shown here yet.
          </p>
        </div>
        <span className="inline-flex w-fit shrink-0 items-center rounded-full bg-accent-soft px-3 py-1.5 text-xs font-semibold text-brand-primary sm:ml-auto">
          Coming soon
        </span>
      </section>
    </div>
  );
}
