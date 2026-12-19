export function PlaceholderPage({ title }) {
  return (
    <section className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
      <p className="text-sm font-medium text-indigo-600">NexOps workspace</p>
      <h1 className="mt-2 text-2xl font-semibold text-slate-900">{title}</h1>
      <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-slate-500">
        This area is part of the approved implementation plan and will be built
        in its corresponding milestone.
      </p>
    </section>
  )
}
