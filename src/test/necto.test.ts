import { describe, expect, it } from "vitest";
import { NECTO_MISSION, NECTO_PROVIDERS, buildNectoPrompt, getNectoLaunch } from "@/lib/necto/registry";

describe("NECTO registry", () => {
  it("offers the seven named intelligences plus a universal copy option", () => {
    expect(NECTO_PROVIDERS.map((p) => p.id)).toEqual([
      "openai", "claude", "gemini", "meta", "grok", "perplexity", "arsenal", "universal",
    ]);
  });

  it("hands the complete mission and selected provider guidance to each supported prefill destination", () => {
    const expected = {
      openai: ["https://chatgpt.com", "/"],
      claude: ["https://claude.ai", "/new"],
      perplexity: ["https://www.perplexity.ai", "/search"],
    } as const;
    for (const id of ["openai", "claude", "perplexity"] as const) {
      const launch = getNectoLaunch(id);
      expect(launch.mode).toBe("prefill");
      const url = new URL(launch.url ?? "https://invalid.example");
      expect([url.origin, url.pathname]).toEqual(expected[id]);
      expect(url.searchParams.get("q")).toBe(buildNectoPrompt(id));
      expect(url.searchParams.get("q")).toBe(`${NECTO_MISSION}\n\nPROVIDER-SPECIFIC GUIDANCE\n\n${NECTO_PROVIDERS.find((p) => p.id === id)?.module}`);
    }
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
