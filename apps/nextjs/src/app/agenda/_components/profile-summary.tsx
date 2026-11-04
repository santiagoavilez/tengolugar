import { Card, CardContent, CardHeader, CardTitle } from "@acme/ui/card";

export function ProfileSummary(props: {
  name: string;
  slug: string;
  timezone: string;
  linkHost: string;
  locationName: string | null;
  locationAddress: string | null;
}) {
  const location =
    [props.locationName, props.locationAddress].filter(Boolean).join(", ") ||
    "Sin local cargado";

  return (
    <Card>
      <CardHeader>
        <CardTitle>{props.name}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <Row
          label="Tu link público"
          value={`${props.linkHost}/${props.slug}`}
        />
        <Row label="Local" value={location} />
        <Row label="Zona horaria" value={props.timezone} />
      </CardContent>
    </Card>
  );
}

function Row(props: { label: string; value: string }) {
  return (
    <div>
      <p className="text-muted-foreground">{props.label}</p>
      <p className="font-medium">{props.value}</p>
    </div>
  );
}
