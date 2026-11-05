import type { Page } from "@playwright/test";
import { clerk, setupClerkTestingToken } from "@clerk/testing/playwright";

import { BASE_URL, E2E_USER_EMAIL } from "../test-config";

/**
 * Signs the page in as the e2e Clerk user. `clerk.signIn` needs Clerk loaded,
 * so we first open a public page. `waitUntil: "commit"`: streaming routes never
 * fire `domcontentloaded`, so `goto` would hang for the whole timeout.
 */
export const signInAsE2EUser = async (page: Page): Promise<void> => {
  await setupClerkTestingToken({ page });
  await page.goto(`${BASE_URL}/`, { waitUntil: "commit" });
  await clerk.signIn({ page, emailAddress: E2E_USER_EMAIL });
};
