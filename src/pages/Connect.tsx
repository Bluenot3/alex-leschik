import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { CheckCircle, Loader2, Send } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ARSENAL_URL, IDEAS_MAX, parseConnectParams } from "@/lib/agentHandshake";
import "@/agent-handshake.css";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Landing page for links built by a visitor's AI agent. Nothing is sent until they press Send. */
export default function Connect() {
  const { search } = useLocation();
  const initial = useMemo(() => parseConnectParams(search), [search]);
  const [name, setName] = useState(initial.name);
  const [email, setEmail] = useState(initial.email);
  const [company, setCompany] = useState(initial.company);
  const [ideas, setIdeas] = useState(initial.ideas);
  const [weekly, setWeekly] = useState(initial.weekly);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const fromAgent = Boolean(initial.ideas);

  useEffect(() => {
    document.title = "Connect with Alex Leschik · ZEN AI Co.";
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const n = name.trim();
    const m = email.trim();
    if (!n || !EMAIL_RE.test(m)) {
      setError("Please add your name and a valid email.");
      return;
    }
    if (!ideas.trim()) {
      setError("Add a line or two about how we could work together.");
      return;
    }
    setSubmitting(true);
    const message = `[Agent introduction]\n${ideas.trim()}`;

    const [{ error: dbError }, { error: fnError }] = await Promise.all([
      supabase.from("leads").insert({
        name: n, email: m, company: company.trim() || null, project_type: "Partnership",
        message, source: "agent-handshake", status: "new",
      }),
      supabase.functions.invoke("notion-intake", {
        body: { kind: "lead", name: n, email: m, company: company.trim(), project_type: "Partnership", message, source: "other" },
      }),
    ]);

    if (dbError && fnError) {
      setSubmitting(false);
      setError("That didn't go through. Please try again in a moment.");
      return;
    }

    if (weekly) {
      await Promise.all([
        supabase.from("newsletter_signups").insert({ email: m }),
        supabase.functions.invoke("notion-intake", { body: { kind: "newsletter", email: m } }),
      ]);
    }
    setSubmitting(false);
    setDone(true);
  };

  return (
    <main className="connect-page">
      <div className="connect-card">
        <span className="agent-handshake__tag">Agent introduction</span>
        {done ? (
          <div className="connect-card__done">
            <h1>Introduction sent</h1>
            <CheckCircle size={28} />
            <p>
              Alex and the ZEN team have your ideas and will reply within 24–48 hours.
              {weekly ? " You're also on the ZEN Weekly list." : ""}
            </p>
            <a className="connect-form__submit connect-card__arsenal" href={ARSENAL_URL} target="_blank" rel="noopener noreferrer">
              Next: join Arsenal
            </a>
          </div>
        ) : (
          <>
            <h1>Review and send</h1>
            <p>
              {fromAgent
                ? "Your agent drafted this introduction. Edit anything you like — it only goes to Alex and ZEN when you press Send."
                : "Tell Alex and ZEN how you'd like to work together. It only goes out when you press Send."}
            </p>
            <form className="connect-form" onSubmit={handleSubmit} noValidate>
              <div className="connect-form__row">
                <label>
                  Name
                  <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} autoComplete="name" required />
                </label>
                <label>
                  Email
                  <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} autoComplete="email" required />
                </label>
              </div>
              <label>
                Company or organization (optional)
                <input type="text" value={company} onChange={(e) => setCompany(e.target.value)} maxLength={200} autoComplete="organization" />
              </label>
              <label>
                Ways we could collaborate
                <textarea value={ideas} onChange={(e) => setIdeas(e.target.value)} maxLength={IDEAS_MAX} required />
              </label>
              <label className="connect-form__check">
                <input type="checkbox" checked={weekly} onChange={(e) => setWeekly(e.target.checked)} />
                Also subscribe me to ZEN Weekly
              </label>
              {error && <p className="connect-form__error" role="alert">{error}</p>}
              <button type="submit" className="connect-form__submit" disabled={submitting}>
                {submitting ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                {submitting ? "Sending" : "Send introduction"}
              </button>
            </form>
          </>
        )}
        <Link to="/" className="connect-card__back">Back to alexleschik.com</Link>
      </div>
    </main>
  );
}
