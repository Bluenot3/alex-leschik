import { useCallback, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Check, Copy } from "lucide-react";
import { AGENT_PROVIDERS, buildAgentPrompt, getSiteOrigin, type AgentProvider } from "@/lib/agentHandshake";
import "@/agent-handshake.css";

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const el = document.createElement("textarea");
      el.value = text;
      el.setAttribute("readonly", "");
      el.style.position = "fixed";
      el.style.opacity = "0";
      document.body.appendChild(el);
      el.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(el);
      return ok;
    } catch {
      return false;
    }
  }
}

const STEPS = [
  { k: "01", t: "Send the prompt", d: "One click hands it to your own AI." },
  { k: "02", t: "It finds the fit", d: "Three ways we could work together, built from what it knows about you." },
  { k: "03", t: "You approve", d: "Review the introduction and press Send. Nothing leaves without you." },
];

export default function AgentHandshake() {
  const prompt = useMemo(() => buildAgentPrompt(getSiteOrigin()), []);
  const [status, setStatus] = useState<{ kind: "idle" | "copied" | "failed"; note: string }>({ kind: "idle", note: "" });
  const timer = useRef<number>();

  const flash = useCallback((kind: "copied" | "failed", note: string) => {
    setStatus({ kind, note });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setStatus({ kind: "idle", note: "" }), 5200);
  }, []);

  const handleCopy = useCallback(async () => {
    const ok = await copyText(prompt);
    flash(ok ? "copied" : "failed", ok ? "Prompt copied. Paste it into any AI agent." : "Copy was blocked — select the prompt text and copy it manually.");
  }, [prompt, flash]);

  const handleSend = useCallback(
    async (provider: AgentProvider) => {
      // Open first so the browser treats it as a direct click, then copy as the fallback.
      window.open(provider.url(prompt), "_blank", "noopener,noreferrer");
      const ok = await copyText(prompt);
      if (provider.prefill) {
        flash("copied", `Opened ${provider.label} with the prompt${ok ? " — it is also on your clipboard" : ""}.`);
      } else {
        flash(ok ? "copied" : "failed", ok ? `Prompt copied. Paste it into ${provider.label} and send.` : `Copy the prompt below and paste it into ${provider.label}.`);
      }
    },
    [prompt, flash],
  );

  return (
    <section className="agent-handshake" aria-labelledby="agent-handshake-title">
      <div className="agent-handshake__frame">
        <div className="agent-handshake__panel">
          <div className="agent-handshake__intro">
            <span className="agent-handshake__tag">Agent introduction</span>
            <h2 id="agent-handshake-title" className="agent-handshake__title">
              Let your AI make the introduction
            </h2>
            <p className="agent-handshake__lead">
              Skip the contact form. Send one prompt to the AI you already use and it will work out the three best
              ways you, Alex, and ZEN could build something together — then set up the introduction for you to approve
              and get you into Arsenal.
            </p>

            <div className="agent-handshake__route" aria-hidden="true">
              <span className="agent-handshake__node">You</span>
              <span className="agent-handshake__wire"><i /></span>
              <span className="agent-handshake__node agent-handshake__node--mid">Your agent</span>
              <span className="agent-handshake__wire agent-handshake__wire--b"><i /></span>
              <span className="agent-handshake__node agent-handshake__node--end">ZEN</span>
            </div>

            <ol className="agent-handshake__steps">
              {STEPS.map((s) => (
                <li key={s.k}>
                  <span>{s.k}</span>
                  <div>
                    <strong>{s.t}</strong>
                    <p>{s.d}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div className="agent-handshake__console">
            <div className="agent-handshake__console-bar">
              <span className="agent-handshake__console-name">introduction.prompt</span>
              <button type="button" className="agent-handshake__copy" onClick={handleCopy} data-state={status.kind}>
                {status.kind === "copied" ? <Check size={13} /> : <Copy size={13} />}
                {status.kind === "copied" ? "Copied" : "Copy prompt"}
              </button>
            </div>
            <pre className="agent-handshake__prompt" tabIndex={0} aria-label="Introduction prompt">{prompt}</pre>

            <div className="agent-handshake__send">
              <span className="agent-handshake__send-label">Send to</span>
              <div className="agent-handshake__providers">
                {AGENT_PROVIDERS.map((p) => (
                  <button key={p.id} type="button" className="agent-handshake__provider" onClick={() => handleSend(p)}>
                    <span>
                      <strong>{p.label}</strong>
                      <em>{p.maker}</em>
                    </span>
                    <ArrowUpRight size={14} />
                  </button>
                ))}
              </div>
              <p className="agent-handshake__status" role="status" aria-live="polite" data-state={status.kind}>
                {status.note || "ChatGPT and Claude open with the prompt filled in. Gemini and Meta AI open with it copied, ready to paste."}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
