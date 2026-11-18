// /reserva/{token} is a bearer link (view, cancel, reschedule): it must never reach analytics.
export function redactUrl(url: string): string {
  const parsed = new URL(url);
  const path = parsed.pathname.replace(/^\/reserva\/[^/]+/, "/reserva/[token]");
  return `${parsed.origin}${path}`;
}
