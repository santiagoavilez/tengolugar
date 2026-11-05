/** "Paso n de total" plus one bar segment per step. */
export function StepProgress(props: { current: number; total: number }) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-muted-foreground">
        Paso {props.current} de {props.total}
      </p>
      <div
        role="progressbar"
        aria-label="Progreso"
        aria-valuemin={1}
        aria-valuemax={props.total}
        aria-valuenow={props.current}
        className="flex gap-1.5"
      >
        {Array.from({ length: props.total }, (_, i) => (
          <span
            key={i}
            className={
              i < props.current
                ? "h-1.5 flex-1 rounded-full bg-primary"
                : "h-1.5 flex-1 rounded-full bg-muted"
            }
          />
        ))}
      </div>
    </div>
  );
}
