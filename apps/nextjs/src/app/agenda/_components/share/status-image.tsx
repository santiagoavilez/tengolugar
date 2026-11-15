import { initials } from "~/lib/initials";

const GREEN = "#1F5640";
const CREAM = "#F4F1EA";

/**
 * The image for WhatsApp statuses and Instagram stories, drawn by `next/og`:
 * inline styles only, and every element with more than one child must be a
 * flex container. No QR code: whoever sees a status is already on the phone
 * they would scan it with, so the link is what they need to read.
 */
export function StatusImage(props: {
  name: string;
  /** JPG or PNG: the renderer decodes nothing else. */
  photoUrl: string | null;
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
        justifyContent: "center",
        // The apps draw their own controls over the top and bottom of a story.
        padding: "280px 80px",
        backgroundColor: GREEN,
        color: "#FFFFFF",
        textAlign: "center",
        fontFamily: "Plus Jakarta Sans",
        fontWeight: 500,
      }}
    >
      {props.photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- drawn by next/og, not the browser
        <img
          src={props.photoUrl}
          alt={`Foto de ${props.name}`}
          width={400}
          height={400}
          style={{ borderRadius: 200, border: `10px solid ${CREAM}` }}
        />
      ) : (
        <div
          style={{
            width: 400,
            height: 400,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 200,
            backgroundColor: CREAM,
            color: GREEN,
            fontSize: 160,
            fontWeight: 800,
          }}
        >
          {initials(props.name)}
        </div>
      )}
      <div
        style={{
          marginTop: 64,
          fontSize: 96,
          fontWeight: 800,
          lineHeight: 1.1,
        }}
      >
        {props.name}
      </div>
      <div style={{ marginTop: 40, fontSize: 64, color: CREAM }}>
        Sacá tu turno online
      </div>
      <div style={{ marginTop: 16, fontSize: 44, color: CREAM }}>
        Elegí día y horario en un minuto
      </div>
      <div
        style={{
          marginTop: 96,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          padding: "44px 56px",
          borderRadius: 48,
          backgroundColor: "#FFFFFF",
          color: GREEN,
        }}
      >
        <div style={{ fontSize: 40 }}>Reservá en</div>
        <div style={{ marginTop: 8, fontSize: 56, fontWeight: 800 }}>
          {props.link}
        </div>
      </div>
    </div>
  );
}
