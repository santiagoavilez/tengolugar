import { expect, test } from "@playwright/test";

import { signInAsE2EUser } from "./helpers/auth";
import { resetUserData } from "./helpers/db";
import { requireE2EUserId } from "./test-config";

test("signed out, /agenda redirects to /sign-in", async ({ page }) => {
  await page.goto("/agenda", { waitUntil: "commit" });
  await expect(page).toHaveURL(/\/sign-in/);
});

test("signed in with no app data, /agenda shows the onboarding", async ({
  page,
}, testInfo) => {
  await resetUserData(requireE2EUserId());
  await signInAsE2EUser(page);
  await page.goto("/agenda", { waitUntil: "commit" });
  await expect(
    page.getByRole("heading", { name: "Creá tu cuenta" }),
  ).toBeVisible();
  await testInfo.attach("agenda-onboarding", {
    body: await page.screenshot(),
    contentType: "image/png",
  });
});
