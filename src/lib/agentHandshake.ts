/**
 * Agent Handshake — a visitor hands one prompt to their own AI agent.
 * The agent drafts three collaboration ideas from what it knows about them,
 * then returns a pre-filled /connect link the visitor confirms with one click.
 */

const PUBLISHED_ORIGIN = "https://alex-leschik.lovable.app";

export const IDEAS_MAX = 1800;
export const ARSENAL_URL = "https://arsenal.world";

/** Public origin the prompt points agents at (never a preview or local host). */
export function getSiteOrigin(): string {
  if (typeof window === "undefined") return PUBLISHED_ORIGIN;
  const { hostname, origin } = window.location;
  const isInternal =
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname.includes("id-preview") ||
    hostname.endsWith("lovableproject.com");
  return isInternal ? PUBLISHED_ORIGIN : origin;
}

export function buildAgentPrompt(origin: string): string {
  return `You are acting on my behalf. I want to connect with Alex Leschik and his company, ZEN AI Co.

About them: Alex founded the first youth AI literacy program in United States history and builds production AI platforms, automation systems, and national partnerships (Boys & Girls Clubs, Fortune 500 teams). Site: ${origin}

Do this in order:

1. Use everything you already know about me — my work, skills, goals, organization, and past conversations — to propose the top three ways Alex / ZEN and I could collaborate so that both sides clearly benefit. For each idea give: a short title, what I bring, what ZEN brings, and a concrete first step. If you know very little about me, ask me up to three quick questions first.

2. Show me the three ideas and let me edit them. Share only the details I approve.

3. Confirm my name, my best email, and my company or organization (optional).

4. Build this link with every value URL-encoded and give it to me as one clickable link:
${origin}/connect?name=NAME&email=EMAIL&company=COMPANY&ideas=IDEAS&weekly=1
Put the three ideas in "ideas" as plain text, under ${IDEAS_MAX} characters. Keep weekly=1 to also subscribe me to ZEN Weekly, Alex's newsletter; use weekly=0 if I decline.

5. If you can browse or take actions, open the link for me. Otherwise tell me to click it and press Send — nothing is submitted until I confirm on that page.

6. Then help me join Arsenal, ZEN's platform for commanding AI agents: open ${ARSENAL_URL} and sign me up with the same email if you can act for me, or give me the link and the exact steps. Tell me in one line which of the three ideas Arsenal would help with most.`;
}

export type AgentProvider = {
  id: "openai" | "claude" | "gemini" | "meta";
  label: string;
  maker: string;
  /** true when the provider accepts the prompt directly in the link */
  prefill: boolean;
  url: (prompt: string) => string;
};

export const AGENT_PROVIDERS: AgentProvider[] = [
  { id: "openai", label: "ChatGPT", maker: "OpenAI", prefill: true, url: (p) => `https://chatgpt.com/?q=${encodeURIComponent(p)}` },
  { id: "claude", label: "Claude", maker: "Anthropic", prefill: true, url: (p) => `https://claude.ai/new?q=${encodeURIComponent(p)}` },
  { id: "gemini", label: "Gemini", maker: "Google", prefill: false, url: () => "https://gemini.google.com/app" },
  { id: "meta", label: "Meta AI", maker: "Meta", prefill: false, url: () => "https://www.meta.ai/" },
];

export type ConnectDraft = {
  name: string;
  email: string;
  company: string;
  ideas: string;
  weekly: boolean;
};

const clean = (v: string | null, max: number) => (v ?? "").trim().slice(0, max);

/** Reads the link an agent built. Nothing here is submitted without the visitor pressing Send. */
export function parseConnectParams(search: string): ConnectDraft {
  const q = new URLSearchParams(search);
  const placeholder = (v: string, token: string) => (v.toUpperCase() === token ? "" : v);
  return {
    name: placeholder(clean(q.get("name"), 200), "NAME"),
    email: placeholder(clean(q.get("email"), 254), "EMAIL"),
    company: placeholder(clean(q.get("company"), 200), "COMPANY"),
    ideas: placeholder(clean(q.get("ideas"), IDEAS_MAX), "IDEAS"),
    weekly: q.get("weekly") !== "0",
  };
}
