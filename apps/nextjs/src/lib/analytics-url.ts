// /reserva/{token} is a bearer link (view, cancel, reschedule): it must never reach analytics.
export function redactUrl(url: string): string {
  const absolute = /^[a-z][a-z\d+.-]*:\/\//i.test(url);
  const parsed = new URL(url, "https://redact.invalid");
  const path = parsed.pathname.replace(/^\/reserva\/[^/]+/, "/reserva/[token]");
  return absolute ? `${parsed.origin}${path}` : path;
}
