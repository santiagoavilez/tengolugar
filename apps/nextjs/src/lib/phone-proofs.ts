interface SavedPhoneProof {
  slug: string;
  phone: string;
  token: string;
  expiresAt: number;
}

const KEY = "turno:phone-proofs";
const isProof = (value: unknown): value is SavedPhoneProof => {
  if (!value || typeof value !== "object") return false;
  const proof = value as Partial<SavedPhoneProof>;
  return (
    typeof proof.slug === "string" &&
    typeof proof.phone === "string" &&
    typeof proof.token === "string" &&
    proof.token.length >= 20 &&
    typeof proof.expiresAt === "number" &&
    Number.isFinite(proof.expiresAt)
  );
};
const read = (): SavedPhoneProof[] => {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(value) ? value.filter(isProof) : [];
  } catch {
    return [];
  }
};
const write = (proofs: SavedPhoneProof[]) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(proofs));
  } catch {
    // Storage can be unavailable: the in-memory proof still finishes this booking.
  }
};

export const savedPhoneProof = (
  slug: string,
  phone: string,
  now = new Date(),
) =>
  read().find(
    (p) => p.slug === slug && p.phone === phone && p.expiresAt > now.getTime(),
  )?.token;

export const forgetPhoneProof = (slug: string, phone: string) =>
  write(read().filter((p) => p.slug !== slug || p.phone !== phone));

export const savePhoneProof = (proof: SavedPhoneProof) =>
  write(
    [
      proof,
      ...read().filter((p) => p.slug !== proof.slug || p.phone !== proof.phone),
    ].slice(0, 20),
  );
