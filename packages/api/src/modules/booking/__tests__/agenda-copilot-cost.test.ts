import { describe, expect, it } from "vitest";

import { copilotCostUsd } from "../agenda-copilot-cost";

// USD per million tokens.
const prices = { input: 0.1, cachedInput: 0.01, output: 0.5 };

describe("copilotCostUsd", () => {
  it("prices input and output tokens when nothing was cached", () => {
    const cost = copilotCostUsd(
      { promptTokens: 2_000, cachedPromptTokens: 0, completionTokens: 400 },
      prices,
    );
    // 2000 * 0.10 + 400 * 0.50 = 400 per million.
    expect(cost).toBeCloseTo(0.0004, 10);
  });

  it("charges cached tokens at the cached price, once, out of the prompt tokens", () => {
    const cost = copilotCostUsd(
      { promptTokens: 2_000, cachedPromptTokens: 1_500, completionTokens: 400 },
      prices,
    );
    // 500 * 0.10 + 1500 * 0.01 + 400 * 0.50 = 265 per million.
    expect(cost).toBeCloseTo(0.000265, 10);
  });

  it("counts missing counts as zero and never more cached than prompt tokens", () => {
    expect(
      copilotCostUsd(
        {
          promptTokens: null,
          cachedPromptTokens: null,
          completionTokens: null,
        },
        prices,
      ),
    ).toBe(0);
    expect(
      copilotCostUsd(
        { promptTokens: 100, cachedPromptTokens: 300, completionTokens: 0 },
        prices,
      ),
    ).toBeCloseTo(100 * 0.01 * 1e-6, 12);
  });
});
