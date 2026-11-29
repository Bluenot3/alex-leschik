import { describe, expect, it } from "vitest";
import { IDEAS_MAX, parseConnectParams } from "@/lib/agentHandshake";

describe("agent handshake", () => {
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
