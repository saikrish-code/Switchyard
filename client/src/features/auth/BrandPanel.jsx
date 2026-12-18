// The side of the sign-in screen that says what the product is. Decorative, so it is hidden from
// assistive technology and below the lg breakpoint, where the form needs the whole width.

const ROLLOUTS = [
  { name: 'new-checkout', percent: 25, colour: 'bg-primary' },
  { name: 'homepage-hero', percent: 66, colour: 'bg-partial' },
  { name: 'legacy-search', percent: 100, colour: 'bg-on' },
];

export function BrandPanel() {
  return (
    <aside
      aria-hidden="true"
      className="relative hidden flex-col justify-between overflow-hidden border-r border-border bg-surface p-10 lg:flex"
    >
      <div className="pointer-events-none absolute -top-24 -left-24 size-96 rounded-full bg-primary/10 blur-3xl" />
      <span className="relative text-sm font-semibold tracking-tight text-text">Switchyard</span>
      <div className="relative flex flex-col gap-6">
        <h2 className="max-w-sm text-2xl font-semibold tracking-tight text-text">
          Ship behind a flag. Ramp it up. Take it back in one click.
        </h2>
        <ul className="flex max-w-sm flex-col gap-3">
          {ROLLOUTS.map(({ name, percent, colour }) => (
            <li key={name} className="flex flex-col gap-1.5">
              <span className="flex justify-between font-mono text-xs text-muted">
                {name}
                <span>{percent}%</span>
              </span>
              <span className="h-1.5 rounded-full bg-raised">
                <span
                  className={`block h-full rounded-full ${colour}`}
                  style={{ width: `${percent}%` }}
                />
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p className="relative text-xs text-muted">
        Self-hosted feature flags with an audit trail for every change.
      </p>
    </aside>
  );
}
