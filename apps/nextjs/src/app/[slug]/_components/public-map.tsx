"use client";

import { useEffect, useRef, useState } from "react";

import { loadGoogleMaps } from "~/lib/maps/google-maps";

async function prepareMap(apiKey: string, address: string) {
  const api = await loadGoogleMaps(apiKey);
  const [maps, markers, geocoding] = await Promise.all([
    api.importLibrary("maps"),
    api.importLibrary("marker"),
    api.importLibrary("geocoding"),
  ]);
  const { results } = await new geocoding.Geocoder().geocode({ address });
  const position = results[0]?.geometry.location;
  if (!position) throw new Error("Address not found");
  return {
    api,
    Map: maps.Map,
    Marker: markers.AdvancedMarkerElement,
    position,
  };
}

export function PublicMap(props: {
  address: string;
  title: string;
  apiKey: string;
  mapId: string;
}) {
  const element = useRef<HTMLDivElement>(null);
  const request = useRef<{
    address: string;
    key: string;
    promise: ReturnType<typeof prepareMap>;
  } | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );

  useEffect(() => {
    const host = element.current;
    if (!host) return;
    let active = true;
    let dispose: (() => void) | undefined;
    setStatus("loading");
    // StrictMode replays effects; share only this component's in-flight lookup.
    if (
      request.current?.address !== props.address ||
      request.current.key !== props.apiKey
    ) {
      request.current = {
        address: props.address,
        key: props.apiKey,
        promise: prepareMap(props.apiKey, props.address),
      };
    }
    void request.current.promise
      .then(({ api, Map, Marker, position }) => {
        if (!active) return;
        const map = new Map(host, {
          center: position,
          zoom: 16,
          mapId: props.mapId,
          clickableIcons: false,
          mapTypeControl: false,
          streetViewControl: false,
        });
        const marker = new Marker({ map, position, title: props.title });
        dispose = () => {
          marker.map = null;
          api.event.clearInstanceListeners(map);
          host.replaceChildren();
        };
        setStatus("ready");
      })
      .catch(() => {
        if (active) setStatus("error");
      });
    return () => {
      active = false;
      dispose?.();
    };
  }, [props.address, props.apiKey, props.mapId, props.title]);

  return (
    <div
      role="region"
      aria-label={`Mapa de ${props.title}`}
      className="relative h-48 w-full overflow-hidden rounded-2xl bg-secondary"
    >
      <div ref={element} className="h-full w-full" />
      {status !== "ready" && (
        <p
          role="status"
          className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm text-muted-foreground"
        >
          {status === "loading"
            ? "Cargando mapa…"
            : "No se pudo cargar el mapa. Usá «Cómo llegar» para ver la ubicación."}
        </p>
      )}
    </div>
  );
}
