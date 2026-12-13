"use client";

import { useEffect, useState, type FormEvent } from "react";
import { apiFetch } from "@/lib/api";
import { useIdentity } from "@/lib/identity";

interface SupportMessage {
  id: string;
  authorRole: string;
  body: string;
  createdAt: string;
  author: { displayName: string | null };
}
interface Ticket {
  id: string;
  subject: string;
  message: string;
  status: string;
  createdAt: string;
  messages: SupportMessage[];
}

export default function SupportPage() {
  const { identity } = useIdentity();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [replies, setReplies] = useState<Record<string, string>>({});
  async function load() {
    try {
      setTickets(await apiFetch<Ticket[]>("/support/tickets/mine"));
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Support requests could not be loaded.");
    }
  }
  useEffect(() => {
    let active = true;
    apiFetch<Ticket[]>("/support/tickets/mine")
      .then((rows) => {
        if (active) {
          setTickets(rows);
          setError("");
        }
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            reason instanceof Error ? reason.message : "Support requests could not be loaded.",
          );
      });
    return () => {
      active = false;
    };
  }, [identity?.id]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice("");
    setError("");
    try {
      await apiFetch("/support/tickets", {
        method: "POST",
        body: JSON.stringify({ subject, message }),
      });
      setSubject("");
      setMessage("");
      setNotice("Your support request was recorded.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not send your request.");
    }
  }
  async function reply(event: FormEvent<HTMLFormElement>, ticketId: string) {
    event.preventDefault();
    setNotice("");
    setError("");
    const content = replies[ticketId]?.trim() ?? "";
    if (content.length < 2) {
      setError("Add a message before replying.");
      return;
    }
    try {
      await apiFetch(`/support/tickets/${ticketId}/messages`, {
        method: "POST",
        body: JSON.stringify({ message: content }),
      });
      setReplies((current) => ({ ...current, [ticketId]: "" }));
      setNotice("Your reply was added to the conversation.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not send your reply.");
    }
  }
  return (
    <section className="page-wrap page-narrow">
      <div className="page-heading">
        <span className="eyebrow">We are here to help</span>
        <h1>Support</h1>
        <p>Send a message to the ADIVKA team and follow the conversation here.</p>
      </div>
      {notice && (
        <p className="success-note" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <form className="form-card" onSubmit={submit}>
        <div className="form-grid">
          <div className="form-field full">
            <label htmlFor="subject">Subject</label>
            <input
              id="subject"
              minLength={4}
              maxLength={120}
              required
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
            />
          </div>
          <div className="form-field full">
            <label htmlFor="message">How can we help?</label>
            <textarea
              id="message"
              minLength={10}
              maxLength={5000}
              required
              value={message}
              onChange={(event) => setMessage(event.target.value)}
            />
          </div>
        </div>
        <div className="form-actions">
          <button className="button button-primary" type="submit">
            Send support request
          </button>
        </div>
      </form>
      <div className="section-heading">
        <div>
          <span className="eyebrow">Your requests</span>
          <h2>Recent support</h2>
        </div>
      </div>
      {tickets.length ? (
        <div className="list-stack">
          {tickets.map((ticket) => (
            <article className="form-card" key={ticket.id}>
              <div className="section-heading" style={{ margin: "0 0 12px" }}>
                <h3>{ticket.subject}</h3>
                <span className="status-pill">
                  {ticket.status.toLowerCase().replaceAll("_", " ")}
                </span>
              </div>
              <div className="list-stack">
                {ticket.messages.map((entry) => (
                  <div className="list-row" key={entry.id}>
                    <div>
                      <strong>
                        {entry.authorRole === "GUEST" || entry.authorRole === "OWNER"
                          ? "You"
                          : "ADIVKA support"}
                      </strong>
                      <p>{entry.body}</p>
                      <span className="muted small">
                        {new Date(entry.createdAt).toLocaleString()}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              {ticket.status === "CLOSED" ? (
                <p className="inline-note">
                  This request is closed. Start a new support request if you still need help.
                </p>
              ) : (
                <form onSubmit={(event) => void reply(event, ticket.id)}>
                  <div className="form-field">
                    <label htmlFor={`reply-${ticket.id}`}>Reply to this conversation</label>
                    <textarea
                      id={`reply-${ticket.id}`}
                      minLength={2}
                      maxLength={5000}
                      required
                      value={replies[ticket.id] ?? ""}
                      onChange={(event) =>
                        setReplies((current) => ({ ...current, [ticket.id]: event.target.value }))
                      }
                    />
                  </div>
                  <div className="form-actions">
                    <button className="button button-outline button-small" type="submit">
                      Send reply
                    </button>
                  </div>
                </form>
              )}
            </article>
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <p>No support requests yet.</p>
        </div>
      )}
    </section>
  );
}
