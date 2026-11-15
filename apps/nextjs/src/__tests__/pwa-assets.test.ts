import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const publicDir = path.resolve(__dirname, "../../public");

interface ManifestIcon {
  src: string;
  sizes: string;
  purpose?: string;
}
interface Manifest {
  name: string;
  short_name: string;
  start_url: string;
  display: string;
  icons: ManifestIcon[];
}

const manifest = JSON.parse(
  readFileSync(path.join(publicDir, "manifest.json"), "utf8"),
) as Manifest;

describe("PWA manifest", () => {
  it("is installable: standalone display and the agenda as start_url", () => {
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBe("/agenda");
    expect(manifest.name).toBe("Tengo Lugar");
  });

  it("declares 192 and 512 icons plus a maskable one", () => {
    const sizes = manifest.icons.map((icon) => icon.sizes);
    expect(sizes).toContain("192x192");
    expect(sizes).toContain("512x512");
    expect(manifest.icons.some((icon) => icon.purpose === "maskable")).toBe(
      true,
    );
  });

  it("points every icon to a file that exists in /public", () => {
    for (const icon of manifest.icons) {
      expect(existsSync(path.join(publicDir, icon.src))).toBe(true);
    }
  });

  it("ships a service worker that falls back to /offline", () => {
    const sw = readFileSync(path.join(publicDir, "sw.js"), "utf8");
    expect(sw).toContain('"/offline"');
  });
});
