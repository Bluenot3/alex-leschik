import { describe, expect, it } from "vitest";
import { AGENT_PROVIDERS, IDEAS_MAX, buildAgentPrompt, parseConnectParams } from "@/lib/agentHandshake";

describe("agent handshake", () => {
  it("asks the agent for the top three collaboration ideas and a /connect link", () => {
    const prompt = buildAgentPrompt("https://example.com");
    expect(prompt).toContain("top three ways");
    expect(prompt).toContain("https://example.com/connect?name=");
    expect(prompt).toContain("nothing is submitted until I confirm");
    expect(prompt).toContain("https://arsenal.world");
  });

  it("offers OpenAI, Claude, Google Gemini and Meta", () => {
    expect(AGENT_PROVIDERS.map((p) => p.id)).toEqual(["openai", "claude", "gemini", "meta"]);
  });

  it("reads the agent's link and subscribes to ZEN Weekly unless weekly=0", () => {
    const draft = parseConnectParams("?name=Ada%20Lovelace&email=ada%40x.io&ideas=1.%20Pilot&weekly=1");
    expect(draft).toMatchObject({ name: "Ada Lovelace", email: "ada@x.io", ideas: "1. Pilot", weekly: true });
    expect(parseConnectParams("?weekly=0").weekly).toBe(false);
  });

  it("drops unfilled placeholders and caps the ideas length", () => {
    const draft = parseConnectParams(`?name=NAME&ideas=${"a".repeat(IDEAS_MAX + 500)}`);
    expect(draft.name).toBe("");
    expect(draft.ideas.length).toBe(IDEAS_MAX);
  });
});
