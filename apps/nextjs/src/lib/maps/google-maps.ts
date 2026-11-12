declare global {
  interface Window {
    __barberMapsReady?: () => void;
  }
}

let pending: Promise<typeof google.maps> | undefined;
let loadingKey: string | undefined;

function readyMaps() {
  const candidate = (
    window as Window & { google?: { maps?: typeof google.maps } }
  ).google?.maps;
  return typeof candidate?.importLibrary === "function" ? candidate : undefined;
}

/** One script per browser session; consumers own their map instances. */
export function loadGoogleMaps(apiKey: string): Promise<typeof google.maps> {
  if (!apiKey.trim())
    return Promise.reject(new Error("Missing Google Maps key"));
  if (loadingKey && loadingKey !== apiKey) {
    return Promise.reject(
      new Error("Google Maps is already configured with another key"),
    );
  }
  if (pending) return pending;
  const existing = readyMaps();
  if (existing) return Promise.resolve(existing);
  loadingKey = apiKey;
  pending = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.dataset.barberMaps = "true";
    const params = new URLSearchParams({
      key: apiKey,
      v: "weekly",
      loading: "async",
      callback: "__barberMapsReady",
      language: "es",
    });
    script.src = `https://maps.googleapis.com/maps/api/js?${params}`;
    script.async = true;
    const clear = () => {
      window.clearTimeout(timer);
      script.onerror = null;
      delete window.__barberMapsReady;
    };
    const fail = () => {
      clear();
      script.remove();
      reject(new Error("Google Maps could not load"));
    };
    const timer = window.setTimeout(fail, 15000);
    window.__barberMapsReady = () => {
      const maps = readyMaps();
      if (!maps) return fail();
      clear();
      resolve(maps);
    };
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return pending;
}
