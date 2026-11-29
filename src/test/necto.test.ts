import { describe, expect, it } from "vitest";
import { NECTO_MISSION, NECTO_PROVIDERS, buildNectoPrompt, getNectoLaunch } from "@/lib/necto/registry";

describe("NECTO registry", () => {
  it("offers the seven named intelligences plus a universal copy option", () => {
    expect(NECTO_PROVIDERS.map((p) => p.id)).toEqual([
      "openai", "claude", "gemini", "meta", "grok", "perplexity", "arsenal", "universal",
    ]);
  });

  it("gives every provider its own optimization followed by the shared mission", () => {
    const prompts = NECTO_PROVIDERS.map((p) => buildNectoPrompt(p.id));
    NECTO_PROVIDERS.forEach((p, i) => {
      expect(prompts[i].startsWith(p.module)).toBe(true);
      expect(prompts[i].endsWith(NECTO_MISSION)).toBe(true);
    });
    expect(new Set(prompts).size).toBe(NECTO_PROVIDERS.length);
  });

  it("requires approval before anything is sent and names the published contact", () => {
    expect(NECTO_MISSION).toContain("ask for my approval before transmitting any information");
    expect(NECTO_MISSION).toContain("huxley@zenai.biz");
    expect(NECTO_MISSION).toContain("https://arsenal.world");
    expect(NECTO_MISSION).toContain("three strongest realistic, mutually beneficial opportunities");
  });

  it("only carries the prompt in the link for assistants that accept it", () => {
    const chatgpt = getNectoLaunch("openai");
    expect(chatgpt.mode).toBe("prefill");
    expect(chatgpt.url).toBe(`https://chatgpt.com/?q=${encodeURIComponent(buildNectoPrompt("openai"))}`);
    for (const id of ["gemini", "meta", "grok", "arsenal"] as const) {
      const launch = getNectoLaunch(id);
      expect(launch.mode).toBe("copy");
      expect(launch.url).not.toContain("?");
    }
    expect(getNectoLaunch("universal")).toEqual({ url: undefined, mode: "copy" });
  });
});
