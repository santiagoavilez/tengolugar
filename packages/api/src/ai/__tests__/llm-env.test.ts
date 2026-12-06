import { describe, expect, it } from "vitest";

import { getLlmConfig, llmEnv } from "../llm-env";

describe("LLM config", () => {
  it("rejects a missing key without falling back to the OpenAI SDK environment", () => {
    expect(() => llmEnv.parse({ OPENAI_API_KEY: "legacy-key" })).toThrow(
      "LLM_API_KEY",
    );
  });

  it("uses only the LLM configuration and supplies the defaults", () => {
    const env = llmEnv.parse({
      LLM_API_KEY: " configured-key ",
      OPENAI_API_KEY: "legacy-key",
      OPENAI_BASE_URL: "https://ignored.example/v1",
    });
    expect(getLlmConfig(env)).toEqual({
      apiKey: "configured-key",
      baseURL: "https://api.openai.com/v1",
      model: "gpt-6-luna",
      reasoningEffort: "none",
    });
  });

  it("rejects configurations with an invalid URL or reasoning effort", () => {
    const env = llmEnv.safeParse({
      LLM_API_KEY: "configured-key",
      LLM_BASE_URL: "ftp://llm.example.test/v1",
      LLM_REASONING_EFFORT: "minimal",
    });
    expect(env.error?.issues.map(({ path }) => path)).toEqual([
      ["LLM_BASE_URL"],
      ["LLM_REASONING_EFFORT"],
    ]);
  });

  it("treats blank settings as not set", () => {
    const env = llmEnv.parse({
      LLM_API_KEY: "configured-key",
      LLM_BASE_URL: "",
      LLM_MODEL: "",
      LLM_REASONING_EFFORT: "",
    });
    expect(getLlmConfig(env)).toMatchObject({
      baseURL: "https://api.openai.com/v1",
      model: "gpt-6-luna",
      reasoningEffort: "none",
    });
    expect(() => llmEnv.parse({ LLM_API_KEY: "" })).toThrow("LLM_API_KEY");
  });
});
