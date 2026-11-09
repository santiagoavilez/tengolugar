/**
 * The client's bookings, remembered in THIS browser only (there are no client
 * accounts): the barber's page lists them under "Tus turnos". The token is the
 * booking's credential, so anyone using this browser can open them, which is
 * the same as having the link in the browser history.
 */
export interface SavedBooking {
  token: string;
  slug: string;
}

const KEY = "turno:my-bookings";
const MAX = 20;

const isSaved = (v: unknown): v is SavedBooking =>
  typeof v === "object" &&
  v !== null &&
  typeof (v as SavedBooking).token === "string" &&
  typeof (v as SavedBooking).slug === "string";

// Storage can be missing, full or hold anything (private mode, another app
// version): never let it break the page.
const read = (): SavedBooking[] => {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(value) ? value.filter(isSaved) : [];
  } catch {
    return [];
  }
};

const write = (list: SavedBooking[]) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Not remembering is fine: the booking still has its link.
  }
};

export const savedBookings = (slug: string) =>
  read().filter((b) => b.slug === slug);

export const saveBooking = (booking: SavedBooking) =>
  write(
    [booking, ...read().filter((b) => b.token !== booking.token)].slice(0, MAX),
  );

export const forgetBooking = (token: string) =>
  write(read().filter((b) => b.token !== token));
