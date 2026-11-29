/**
 * NECTO prompt registry — the single place to refine wording, destinations and
 * provider behaviour. The visual component reads from here and never hard-codes copy.
 * Bump NECTO_VERSION whenever a prompt changes.
 */

export const NECTO_VERSION = "1.0.0";

export const NECTO_COPY = {
  brand: "NECTO",
  headline: "Let your AI introduce us.",
  description:
    "Your AI knows your ambitions, capabilities and work. Discover three ways we could create value together.",
  instruction: "Select your preferred intelligence.",
  privacy: "Your context stays with your AI. You decide what to share with us.",
  attribution: "An innovation by ZEN AI Co.",
} as const;

export const NECTO_MISSION = `Act as my strategic opportunity scout and professional representative.

Identify the three strongest realistic, mutually beneficial opportunities for me to collaborate, conduct business, build products, earn revenue, establish strategic relationships or create meaningful impact with Alexander Leschik, ZEN AI Co. and Arsenal.

Research the following official websites when browsing is available:

https://alexleschik.com
https://zenai.world
https://arsenal.world

Use relevant professional context you already have permission to access about me, including my skills, businesses, projects, goals, interests, professional relationships, available resources and current challenges.

Do not make me repeat information you already know. If insufficient context exists, ask one concise question or proceed with clearly identified assumptions.

Evaluate opportunities across:

- Business automation and intelligent operations.
- AI agents, software, applications and infrastructure.
- Joint development, technical integrations and commercialization.
- Business contracts and consulting.
- Arsenal products, workflows and Business Spaces.
- Creator and Operator opportunities.
- AI Pioneer, Vanguard and institutional education.
- Research and open-source innovation.
- Strategic introductions, partnerships and distribution.
- Investment and funding opportunities.
- Media, speaking and professional collaboration.
- Any overlooked opportunity that genuinely benefits both parties.

Think creatively and commercially. Identify complementary capabilities, assets and resources that could produce something neither party could accomplish as effectively alone.

For each of the three opportunities, explain:

- The specific opportunity.
- Why it matches my actual circumstances.
- What I contribute.
- What ZEN, Arsenal or Alexander could contribute.
- The potential economic, professional or strategic benefit to both parties.
- The most realistic arrangement or business model.
- One concrete next step that can be initiated within seven days.
- Material assumptions and dependencies.

Rank the opportunities by reciprocal value, feasibility, evidence quality, commercial potential and speed to execution.

Do not invent opportunities, relationships, revenue projections or available capabilities. If there is no genuine fit, say so.

Prepare a personalized professional introduction of no more than 200 words for the strongest opportunity.

ZEN's published business contact is huxley@zenai.biz.

Show me the exact introduction and ask for my approval before transmitting any information.

If I approve and you have authorized email or browser tools, complete the introduction. Otherwise, provide a ready-to-send message and the official contact destination.

If Arsenal directly advances my goals, explain the practical use case and guide me to https://arsenal.world.

Do not create accounts, purchase services, accept agreements, disclose confidential information or share private conversations without separate authorization.

Your objective is to produce a genuine opportunity and help initiate it, not simply generate another report.`;

export type NectoProviderId =
  | "openai" | "claude" | "gemini" | "meta" | "grok" | "perplexity" | "arsenal" | "universal";

export type NectoProvider = {
  id: NectoProviderId;
  /** Assistant name shown under the mark */
  label: string;
  maker: string;
  /** Official destination. Absent for the universal copy option. */
  destination?: string;
  /** Present only when the assistant accepts a prompt in its link. */
  prefillUrl?: (prompt: string) => string;
  /** Provider-specific instructions placed before the shared mission. */
  module: string;
};

const q = (base: string) => (prompt: string) => `${base}${encodeURIComponent(prompt)}`;

export const NECTO_PROVIDERS: NectoProvider[] = [
  {
    id: "openai", label: "ChatGPT", maker: "OpenAI",
    destination: "https://chatgpt.com/", prefillUrl: q("https://chatgpt.com/?q="),
    module: `Use your available memory, relevant prior conversations, custom instructions, project context and explicitly authorized connected sources to understand my professional trajectory and current objectives.

Prioritize actionable opportunities that complement work I have already started. Identify underutilized skills, assets and projects that could benefit from ZEN's capabilities.

Where available, use browsing and authorized action tools to advance the approved introduction.`,
  },
  {
    id: "claude", label: "Claude", maker: "Anthropic",
    destination: "https://claude.ai/new", prefillUrl: q("https://claude.ai/new?q="),
    module: `Use relevant memory, prior conversation search and authorized project context when available.

Perform a rigorous complementary-capability analysis. Pay particular attention to technical architecture, research, software development, intellectual property, operational efficiencies and commercially viable joint projects.

Identify overlooked opportunities and evaluate the strongest counterargument to each proposed collaboration.

Produce a precise, well-scoped introduction rather than generic networking language.`,
  },
  {
    id: "gemini", label: "Gemini", maker: "Google",
    destination: "https://gemini.google.com/app",
    module: `Use available personalization, authorized Google Workspace context and research capabilities where enabled.

Evaluate how my ongoing projects, professional responsibilities, business activities and existing technology systems could align with ZEN.

Pay particular attention to practical integrations, organizational efficiencies, institutional partnerships and opportunities with measurable outcomes.

Use authorized communication tools only after I approve the exact message.`,
  },
  {
    id: "meta", label: "Muse", maker: "Meta",
    destination: "https://www.meta.ai/",
    module: `Act as my personal opportunity-discovery and networking agent.

Use relevant authorized personal and professional context, my stated goals and available research tools to identify relationships or projects worth pursuing.

Identify the strongest opportunity, prepare the introduction and, upon my explicit approval, use available browser or communication capabilities to complete the connection.

Do not contact additional people or access unrelated personal information.`,
  },
  {
    id: "grok", label: "Grok", maker: "xAI",
    destination: "https://grok.com/",
    module: `Use available research, public professional information, current industry developments and relevant X content to identify emerging commercial and technological opportunities.

Prioritize underrecognized market gaps, joint product launches, distribution opportunities, developer collaborations and strategic introductions.

Ground recommendations in verifiable evidence and separate real opportunities from speculation or hype.`,
  },
  {
    id: "perplexity", label: "Perplexity", maker: "Perplexity",
    destination: "https://www.perplexity.ai/", prefillUrl: q("https://www.perplexity.ai/search?q="),
    module: `Conduct evidence-driven opportunity research using the official ZEN, Arsenal and Alexander Leschik websites and relevant external sources.

Compare my available professional context with verified capabilities, market demand and relevant industry developments.

Include credible source links and prioritize opportunities supported by concrete evidence.

Avoid unsupported claims and prepare an actionable introduction for the strongest opportunity.`,
  },
  {
    id: "arsenal", label: "Arsenal", maker: "ZEN",
    destination: "https://arsenal.world",
    module: `Identify how my existing objectives could be transformed into deployable AI systems, automations, products, services or commercial opportunities using Arsenal.

Consider existing Agents, Skills, Business Spaces, Flows, Z-Engine, Marketplace and Operator pathways where currently available.

Recommend the smallest useful implementation capable of delivering demonstrable value.

Prepare a concrete execution brief and a potential collaboration with ZEN. Do not initiate metered work, create paid resources or publish anything without authorization.`,
  },
  {
    id: "universal", label: "Any AI", maker: "Copy",
    module: `Use whatever research, reasoning, authorized context and action capabilities are available to you.

If memory or browsing is unavailable, transparently proceed with the information provided or request minimal missing context.

Never pretend to possess capabilities or information you cannot access.`,
  },
];

export function getNectoProvider(id: NectoProviderId): NectoProvider {
  return NECTO_PROVIDERS.find((p) => p.id === id) ?? NECTO_PROVIDERS[NECTO_PROVIDERS.length - 1];
}

/** Provider optimization first, then the shared mission. */
export function buildNectoPrompt(id: NectoProviderId): string {
  return `${getNectoProvider(id).module}\n\n${NECTO_MISSION}`;
}

/** Where a selection sends the visitor, and whether the prompt travels in the link. */
export function getNectoLaunch(id: NectoProviderId): { url?: string; mode: "prefill" | "copy" } {
  const p = getNectoProvider(id);
  if (p.prefillUrl) return { url: p.prefillUrl(buildNectoPrompt(id)), mode: "prefill" };
  return { url: p.destination, mode: "copy" };
}

export type NectoEvent = "select" | "handoff" | "copy_failed" | "review";

/** Anonymous signal only: which assistant, which step. Never any prompt or conversation content. */
export function trackNecto(event: NectoEvent, provider: NectoProviderId): void {
  if (typeof window === "undefined") return;
  const detail = { event: `necto_${event}`, provider, version: NECTO_VERSION };
  try {
    window.dispatchEvent(new CustomEvent("necto", { detail }));
    const layer = (window as unknown as { dataLayer?: unknown[] }).dataLayer;
    if (Array.isArray(layer)) layer.push(detail);
  } catch {
    /* analytics must never break the hand-off */
  }
}
