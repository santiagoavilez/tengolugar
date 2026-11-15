import { initials } from "~/lib/initials";

export const OG_SIZE = { width: 1200, height: 630 };

const GREEN = "#075A2D";
const CREAM = "#F4F1EA";
// The horizontal logo's aspect ratio is 843.3 : 211.2.
const LOGO = { width: 320, height: 80 };

/**
 * The link-preview card (WhatsApp, Instagram, Facebook), drawn by `next/og`:
 * inline styles only, and every element with more than one child must be a
 * flex container. With a barber it shows their photo and name; without one,
 * the brand's own card.
 */
export function OgCard(props: {
  /** Data URI of the white horizontal logo. */
  logo: string;
  barber?: {
    name: string;
    /** JPG or PNG: the renderer decodes nothing else. */
    photoUrl: string | null;
  };
}) {
  const logo = (
    // eslint-disable-next-line @next/next/no-img-element -- drawn by next/og, not the browser
    <img
      src={props.logo}
      alt="Tengo Lugar"
      width={LOGO.width}
      height={LOGO.height}
    />
  );
  const frame = {
    width: "100%",
    height: "100%",
    display: "flex",
    backgroundColor: GREEN,
    color: "#FFFFFF",
    fontFamily: "Plus Jakarta Sans",
    fontWeight: 500,
  } as const;

  if (!props.barber)
    return (
      <div
        style={{
          ...frame,
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 40,
          padding: 80,
          textAlign: "center",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- drawn by next/og, not the browser */}
        <img
          src={props.logo}
          alt="Tengo Lugar"
          width={LOGO.width * 2}
          height={LOGO.height * 2}
        />
        <div style={{ display: "flex", fontSize: 44 }}>
          La agenda de turnos para barberos independientes
        </div>
      </div>
    );

  const { name, photoUrl } = props.barber;
  return (
    <div
      style={{
        ...frame,
        flexDirection: "row",
        alignItems: "center",
        gap: 64,
        padding: "0 80px",
      }}
    >
      {photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- drawn by next/og, not the browser
        <img
          src={photoUrl}
          alt={`Foto de ${name}`}
          width={400}
          height={400}
          style={{ borderRadius: 32, border: `8px solid ${CREAM}` }}
        />
      ) : (
        <div
          style={{
            width: 400,
            height: 400,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 32,
            backgroundColor: CREAM,
            color: GREEN,
            fontSize: 160,
            fontWeight: 800,
          }}
        >
          {initials(name)}
        </div>
      )}
      <div
        style={{
          flex: 1,
          height: 400,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div
            style={{
              display: "flex",
              fontSize: 68,
              fontWeight: 800,
              lineHeight: 1.1,
            }}
          >
            {name.slice(0, 40)}
          </div>
          <div style={{ display: "flex", fontSize: 38 }}>
            Sacá tu turno online
          </div>
        </div>
        {logo}
      </div>
    </div>
  );
}
