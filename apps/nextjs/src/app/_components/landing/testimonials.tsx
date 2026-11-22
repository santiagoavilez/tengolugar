export interface Testimonial {
  quote: string;
  /** Name and city, as the professional agreed to be shown. */
  author: string;
}

/** Real quotes from professionals who use it. Never fill it with invented ones. */
export function Testimonials(props: { items: readonly Testimonial[] }) {
  return (
    <section className="mx-auto max-w-5xl px-4 pb-14">
      <h2 className="text-2xl font-bold tracking-tight">
        Lo que dicen quienes lo usan
      </h2>
      <ul className="mt-6 grid gap-5 md:grid-cols-2">
        {props.items.map(({ quote, author }) => (
          <li key={author} className="rounded-sheet border p-6">
            <blockquote className="text-lg">“{quote}”</blockquote>
            <p className="mt-3 text-sm font-semibold text-muted-foreground">
              {author}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
