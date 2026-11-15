/**
 * The barber's photo as a data URI, or null when it cannot be loaded in time.
 * Fetched here instead of by the renderer: a Cloudinary failure or a deleted
 * photo then degrades to the initials card, instead of failing the image that
 * a crawler keeps from its first fetch.
 */
export async function fetchPhotoDataUri(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!response.ok) return null;
    const type = response.headers.get("content-type") ?? "image/jpeg";
    const bytes = Buffer.from(await response.arrayBuffer());
    return `data:${type};base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}
