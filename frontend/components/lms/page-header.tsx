interface PageHeaderProps {
  title: string;
  description?: string;
  action?: React.ReactNode;
}

/** Shared page title block — dashboard, settings, library, verify, etc. */
export function PageHeader({ title, description, action }: PageHeaderProps) {
  return (
    <section className="mb-stack-lg flex flex-col gap-stack-sm md:flex-row md:items-end md:justify-between">
      <div>
        <h2 className="font-text-3xl text-text-3xl font-bold text-on-surface">{title}</h2>
        {description ? (
          <p className="mt-1 font-text-sm text-text-sm text-on-surface-variant">{description}</p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </section>
  );
}
