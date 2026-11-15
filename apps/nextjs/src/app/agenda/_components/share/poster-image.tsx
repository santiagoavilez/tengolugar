const GREEN = "#1F5640";
const CREAM = "#F4F1EA";
const INK = "#1B1B1B";

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

/**
 * The printable A4 poster, drawn by `next/og`: inline styles only, and every
 * element with more than one child must be a flex container.
 */
export function PosterImage(props: {
  name: string;
  /** JPG or PNG: the renderer decodes nothing else. */
  photoUrl: string | null;
  qrDataUrl: string;
  /** Host and slug as a client would type it. */
  link: string;
}) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "space-between",
        padding: 90,
        backgroundColor: GREEN,
        color: "#FFFFFF",
        textAlign: "center",
        fontFamily: "Plus Jakarta Sans",
        fontWeight: 500,
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
        }}
      >
        {props.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- drawn by next/og, not the browser
          <img
            src={props.photoUrl}
            alt={`Foto de ${props.name}`}
            width={240}
            height={240}
            style={{ borderRadius: 120, border: `8px solid ${CREAM}` }}
          />
        ) : (
          <div
            style={{
              width: 240,
              height: 240,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 120,
              backgroundColor: CREAM,
              color: GREEN,
              fontSize: 96,
              fontWeight: 800,
            }}
          >
            {initials(props.name)}
          </div>
        )}
        <div
          style={{
            marginTop: 36,
            fontSize: 84,
            fontWeight: 800,
            lineHeight: 1.1,
          }}
        >
          {props.name}
        </div>
        <div style={{ marginTop: 20, fontSize: 52, color: CREAM }}>
          Sacá tu turno online
        </div>
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          padding: 56,
          borderRadius: 48,
          backgroundColor: "#FFFFFF",
          color: INK,
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- drawn by next/og, not the browser */}
        <img src={props.qrDataUrl} alt="Código QR" width={720} height={720} />
        <div style={{ marginTop: 36, fontSize: 38 }}>
          Escaneá el código con la cámara de tu celular
        </div>
      </div>

      <div style={{ fontSize: 46, fontWeight: 800 }}>{props.link}</div>
    </div>
  );
}
