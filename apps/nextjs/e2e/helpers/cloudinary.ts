import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const PHOTO = path.join(__dirname, "..", "fixtures", "barber.png");

/** Cloudinary is never reached: uploads echo the signed public_id, images are a local fixture. */
export const stubCloudinary = async (page: Page) => {
  await page.route("https://api.cloudinary.com/**", async (route) => {
    const body = route.request().postData() ?? "";
    const publicId = /name="public_id"\r\n\r\n([^\r\n]+)/.exec(body)?.[1];
    if (!publicId) return route.fulfill({ status: 400, body: "no public_id" });
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ public_id: publicId }),
    });
  });
  await page.route("https://res.cloudinary.com/**", (route) =>
    route.fulfill({ path: PHOTO, contentType: "image/png" }),
  );
};
