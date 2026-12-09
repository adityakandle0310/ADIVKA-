"use client";

import { useEffect, useState, type FormEvent } from "react";
import { apiFetch } from "@/lib/api";
import { useIdentity } from "@/lib/identity";

interface Ticket { id: string; subject: string; message: string; status: string; createdAt: string }

export default function SupportPage() {
  const { identity } = useIdentity();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  async function load() { try { setTickets(await apiFetch<Ticket[]>("/support/tickets/mine")); setError(""); } catch (reason) { setError(reason instanceof Error ? reason.message : "Support requests could not be loaded."); } }
  useEffect(() => {
    let active = true;
    apiFetch<Ticket[]>("/support/tickets/mine").then((rows) => { if (active) { setTickets(rows); setError(""); } })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Support requests could not be loaded."); });
    return () => { active = false; };
  }, [identity?.id]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setNotice(""); setError("");
    try { await apiFetch("/support/tickets", { method: "POST", body: JSON.stringify({ subject, message }) }); setSubject(""); setMessage(""); setNotice("Your support request was recorded."); await load(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not send your request."); }
  }
  return <section className="page-wrap page-narrow"><div className="page-heading"><span className="eyebrow">We are here to help</span><h1>Support</h1><p>Send a message to the ADIVKA team and follow its status here.</p></div>{notice && <p className="success-note" role="status">{notice}</p>}{error && <p className="form-error" role="alert">{error}</p>}<form className="form-card" onSubmit={submit}><div className="form-grid"><div className="form-field full"><label htmlFor="subject">Subject</label><input id="subject" minLength={4} maxLength={120} required value={subject} onChange={(event) => setSubject(event.target.value)} /></div><div className="form-field full"><label htmlFor="message">How can we help?</label><textarea id="message" minLength={10} maxLength={5000} required value={message} onChange={(event) => setMessage(event.target.value)} /></div></div><div className="form-actions"><button className="button button-primary" type="submit">Send support request</button></div></form><div className="section-heading"><div><span className="eyebrow">Your requests</span><h2>Recent support</h2></div></div>{tickets.length ? <div className="list-stack">{tickets.map((ticket) => <article className="list-row" key={ticket.id}><div><h3>{ticket.subject}</h3><p>{ticket.message}</p></div><span className="status-pill">{ticket.status.toLowerCase().replaceAll("_", " ")}</span></article>)}</div> : <div className="empty-state"><p>No support requests yet.</p></div>}</section>;
}
