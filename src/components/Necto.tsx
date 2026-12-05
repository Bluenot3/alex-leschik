import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Check, ChevronDown, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import zenMark from "@/assets/zz-logo.png";
import { NECTO_MARKS } from "@/lib/necto/marks";
import {
  NECTO_COPY, NECTO_PROVIDERS, NECTO_VERSION, buildNectoPrompt, getNectoLaunch, getNectoProvider, trackNecto,
  type NectoProvider, type NectoProviderId,
} from "@/lib/necto/registry";
import "@/necto.css";

type NectoProps = {
  /** "auto" follows the site theme; "light" and "dark" force one. */
  theme?: "auto" | "light" | "dark";
  className?: string;
};

type Status = { kind: "idle" | "ok" | "failed"; note: string };

/** Starts the copy inside the click, so browsers that require a direct gesture allow it. */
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

function Mark({ id }: { id: NectoProviderId }) {
  if (id === "arsenal") return <img src={zenMark} alt="" className="necto__zen" loading="lazy" decoding="async" />;
  if (id === "universal") return <Copy size={19} strokeWidth={1.6} aria-hidden="true" />;
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" aria-hidden="true">
      {NECTO_MARKS[id]?.map((d) => <path key={d.slice(0, 24)} d={d} />)}
    </svg>
  );
}

const actionLabel = (p: NectoProvider) =>
  p.id === "universal" ? "Copy the NECTO prompt for any AI assistant" : `Send the NECTO prompt to ${p.label} by ${p.maker}`;

export default function Necto({ theme = "auto", className = "" }: NectoProps) {
  const [status, setStatus] = useState<Status>({ kind: "idle", note: "" });
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewId, setReviewId] = useState<NectoProviderId>("openai");
  const [lastId, setLastId] = useState<NectoProviderId | null>(null);
  const promptRef = useRef<HTMLPreElement>(null);
  const timer = useRef<number>();

  const reviewProvider = getNectoProvider(reviewId);
  const reviewPrompt = useMemo(() => buildNectoPrompt(reviewId), [reviewId]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const say = useCallback((kind: Status["kind"], note: string) => {
    setStatus({ kind, note });
    window.clearTimeout(timer.current);
    if (kind === "ok") timer.current = window.setTimeout(() => setStatus({ kind: "idle", note: "" }), 7000);
  }, []);

  /** Manual fallback: reveal the prompt and select it so one keystroke copies it. */
  const revealForManualCopy = useCallback((id: NectoProviderId) => {
    setReviewId(id);
    setReviewOpen(true);
    window.requestAnimationFrame(() => {
      const node = promptRef.current;
      if (!node) return;
      const range = document.createRange();
      range.selectNodeContents(node);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      node.focus({ preventScroll: true });
    });
  }, []);

  const launch = useCallback(
    async (provider: NectoProvider) => {
      const launchInfo = getNectoLaunch(provider.id);
      trackNecto("select", provider.id);
      setLastId(provider.id);
      setReviewId(provider.id);

      const copying = copyText(buildNectoPrompt(provider.id));
      if (launchInfo.url) window.open(launchInfo.url, "_blank", "noopener,noreferrer");
      const copied = await copying;

      if (launchInfo.mode === "prefill") {
        trackNecto("handoff", provider.id);
        say("ok", copied
          ? `Opening ${provider.label} with your prompt loaded. It is also copied, in case you need to paste it.`
          : `Opening ${provider.label} with your prompt loaded.`);
        return;
      }
      if (copied) {
        trackNecto("handoff", provider.id);
        say("ok", provider.id === "universal"
          ? "Prompt copied. Paste it into any assistant or agent."
          : `Prompt copied. Paste it into ${provider.label} and send.`);
        return;
      }
      trackNecto("copy_failed", provider.id);
      say("failed", "Your browser blocked the copy. The prompt is selected below — copy it by hand.");
      revealForManualCopy(provider.id);
    },
    [say, revealForManualCopy],
  );

  const copyReviewed = useCallback(async () => {
    const copied = await copyText(reviewPrompt);
    if (copied) {
      trackNecto("handoff", reviewId);
      say("ok", "Prompt copied.");
    } else {
      trackNecto("copy_failed", reviewId);
      say("failed", "Your browser blocked the copy. The prompt is selected below — copy it by hand.");
      revealForManualCopy(reviewId);
    }
  }, [reviewPrompt, reviewId, say, revealForManualCopy]);

  const toggleReview = useCallback(() => {
    setReviewOpen((open) => {
      if (!open) trackNecto("review", reviewId);
      return !open;
    });
  }, [reviewId]);

  const reviewMode = getNectoLaunch(reviewId).mode;

  return (
    <section
      className={`necto ${className}`.trim()}
      data-theme={theme}
      data-necto-version={NECTO_VERSION}
      aria-labelledby="necto-headline"
    >
      <div className="necto__bar">
        <span className="necto__glint" aria-hidden="true" />

        <div className="necto__identity">
          <p className="necto__brand">
            <span className="necto__wordmark">{NECTO_COPY.brand}</span>
            <span className="necto__etymology">nectō · to join, bind, connect</span>
          </p>
          <h2 id="necto-headline" className="necto__headline">{NECTO_COPY.headline}</h2>
          <p className="necto__description">{NECTO_COPY.description}</p>
        </div>

        <div className="necto__dock">
          <p className="necto__instruction" id="necto-instruction">{NECTO_COPY.instruction}</p>
          <ul className="necto__marks" aria-labelledby="necto-instruction">
            {NECTO_PROVIDERS.map((p) => (
              <li key={p.id}>
                <Button variant="ghost"
                  type="button"
                  className="necto__mark"
                  data-provider={p.id}
                  data-active={lastId === p.id || undefined}
                  aria-label={actionLabel(p)}
                  title={p.id === "universal" ? "Copy for any AI" : `${p.label} · ${p.maker}`}
                  onClick={() => launch(p)}
                >
                  <span className="necto__tile">
                    <span className="necto__facet" aria-hidden="true" />
                    <span className="necto__emblem"><Mark id={p.id} /></span>
                    <span className="necto__handoff" aria-hidden="true">
                      {p.id === "universal" ? <Copy size={9} /> : <ArrowUpRight size={9} />}
                    </span>
                  </span>
                  <span className="necto__name">{p.label}</span>
                </Button>
              </li>
            ))}
          </ul>
          <span className="necto__rail" aria-hidden="true"><i /></span>
          <p className="necto__status" role="status" aria-live="polite" data-state={status.kind}>
            {status.kind === "ok" && <Check size={12} aria-hidden="true" />}
            {status.note || NECTO_COPY.privacy}
          </p>
        </div>

        <div className="necto__foot">
          <Button variant="ghost"
            type="button"
            className="necto__review-toggle"
            aria-expanded={reviewOpen}
            aria-controls="necto-review"
            onClick={toggleReview}
          >
            Review the prompt
            <ChevronDown size={13} aria-hidden="true" />
          </Button>
          <span className="necto__attribution">{NECTO_COPY.attribution}</span>
        </div>

        {reviewOpen && (
          <div className="necto__review" id="necto-review">
            <div className="necto__tabs" role="group" aria-label="Choose which prompt to review">
              {NECTO_PROVIDERS.map((p) => (
                <Button variant="ghost"
                  key={p.id}
                  type="button"
                  className="necto__tab"
                  aria-pressed={reviewId === p.id}
                  onClick={() => setReviewId(p.id)}
                >
                  {p.label}
                </Button>
              ))}
            </div>
            <pre
              ref={promptRef}
              className="necto__prompt"
              tabIndex={0}
              aria-label={`Prompt for ${reviewProvider.label}`}
            >{reviewPrompt}</pre>
            <div className="necto__review-actions">
              <span className="necto__review-note">
                {reviewMode === "prefill"
                  ? `${reviewProvider.label} opens with this prompt loaded.`
                  : reviewProvider.id === "universal"
                    ? "Copies to your clipboard for any assistant."
                    : `${reviewProvider.label} opens with this prompt copied, ready to paste.`}
              </span>
              <Button variant="ghost" type="button" className="necto__btn" onClick={copyReviewed}>
                <Copy size={13} aria-hidden="true" /> Copy
              </Button>
              {reviewProvider.id !== "universal" && (
                <Button variant="ghost" type="button" className="necto__btn necto__btn--primary" onClick={() => launch(reviewProvider)}>
                  Open {reviewProvider.label} <ArrowUpRight size={13} aria-hidden="true" />
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
