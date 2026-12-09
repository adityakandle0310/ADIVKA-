"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useIdentity } from "@/lib/identity";

interface PendingProperty { id: string; title: string; city: string; state: string; address: string; description: string; createdAt: string; ownerProfile: { businessName: string | null; user: { id: string; displayName: string | null } }; roomTypes: Array<{ id: string; name: string; basePriceMinor: string }> }
interface PendingOwner { id: string; businessName: string | null; verificationStatus: string; user: { id: string; displayName: string | null }; verificationRecords: Array<{ reviewNote: string | null; createdAt: string }> }
interface AdminTicket { id: string; subject: string; message: string; status: string; createdAt: string; user: { displayName: string | null } }

export default function AdminPage() {
  const { identity } = useIdentity();
  const [properties, setProperties] = useState<PendingProperty[]>([]);
  const [owners, setOwners] = useState<PendingOwner[]>([]);
  const [tickets, setTickets] = useState<AdminTicket[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);

  async function refresh() {
    if (!identity) return;
    setLoading(true); setError("");
    const tasks: Promise<void>[] = [];
    if (identity.role === "ADMIN") {
      tasks.push(apiFetch<PendingProperty[]>("/admin/properties/pending").then(setProperties));
      tasks.push(apiFetch<PendingOwner[]>("/admin/owners/pending").then(setOwners));
    }
    if (identity.role === "ADMIN" || identity.role === "SUPPORT") tasks.push(apiFetch<AdminTicket[]>("/admin/support/tickets").then(setTickets));
    try { await Promise.all(tasks); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Admin workspace could not be loaded."); }
    finally { setLoading(false); }
  }
  useEffect(() => {
    if (!identity) return;
    let active = true;
    const tasks: Promise<void>[] = [];
    if (identity.role === "ADMIN") {
      tasks.push(apiFetch<PendingProperty[]>("/admin/properties/pending").then((rows) => { if (active) setProperties(rows); }));
      tasks.push(apiFetch<PendingOwner[]>("/admin/owners/pending").then((rows) => { if (active) setOwners(rows); }));
    }
    if (identity.role === "ADMIN" || identity.role === "SUPPORT") tasks.push(apiFetch<AdminTicket[]>("/admin/support/tickets").then((rows) => { if (active) setTickets(rows); }));
    Promise.all(tasks).then(() => { if (active) { setError(""); setLoading(false); } })
      .catch((reason: unknown) => { if (active) { setError(reason instanceof Error ? reason.message : "Admin workspace could not be loaded."); setLoading(false); } });
    return () => { active = false; };
  }, [identity]);

  async function reviewProperty(id: string, decision: "approve" | "reject") {
    const note = decision === "approve" ? "Listing reviewed and approved." : window.prompt("Add a clear reason for the owner:")?.trim();
    if (!note || note.length < 3) return;
    setNotice("");
    try { await apiFetch(`/admin/properties/${id}/${decision}`, { method: "POST", body: JSON.stringify({ note }) }); setNotice(`Property ${decision}d.`); await refresh(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Review could not be recorded."); }
  }
  async function reviewOwner(id: string, decision: "APPROVED" | "REJECTED" | "NEEDS_INFORMATION") {
    const note = decision === "APPROVED" ? "Owner verification reviewed." : window.prompt("Add a clear review note:")?.trim();
    if (!note || note.length < 3) return;
    try { await apiFetch(`/admin/owners/${id}/review`, { method: "POST", body: JSON.stringify({ decision, note }) }); setNotice(`Owner application marked ${decision.toLowerCase().replaceAll("_", " ")}.`); await refresh(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Owner review could not be recorded."); }
  }
  async function updateTicket(id: string, status: string) {
    try { await apiFetch(`/admin/support/tickets/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }); setNotice("Support ticket status updated."); await refresh(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Ticket could not be updated."); }
  }

  if (!identity || !["ADMIN", "SUPPORT"].includes(identity.role)) return <section className="page-wrap"><div className="error-state"><h2>Operations access required</h2><p>The API restricts administrative routes to administrator and support roles. Selecting a role in this local demo still relies on the role stored for that account by the database.</p></div></section>;
  return <section className="page-wrap"><div className="page-heading"><span className="eyebrow">Protected operations</span><h1>ADIVKA operations</h1><p>Review queues and support requests are loaded from server-side records and scoped by API authorization.</p></div>
    {notice && <p className="success-note" role="status">{notice}</p>}{error && <div className="error-state"><p>{error}</p><button className="button button-outline" onClick={() => void refresh()}>Retry</button></div>}{loading && <p className="muted small">Refreshing operations…</p>}
    {identity.role === "ADMIN" && <><div className="section-heading"><div><span className="eyebrow">Owner verification</span><h2>Owner applications</h2></div><span className="result-count">{owners.length} awaiting review</span></div>{owners.length ? <div className="list-stack">{owners.map((owner) => <article className="list-row" key={owner.id}><div><span className="status-pill pending">{owner.verificationStatus.toLowerCase().replaceAll("_", " ")}</span><h3 style={{ marginTop: 7 }}>{owner.businessName || "Owner application"}</h3><p>Submitted by {owner.user.displayName || "Local account"} · owner ID {owner.id.slice(0, 8)}…</p>{owner.verificationRecords[0]?.reviewNote && <p>Previous note: {owner.verificationRecords[0].reviewNote}</p>}</div><div className="form-actions"><button className="button button-primary button-small" onClick={() => void reviewOwner(owner.id, "APPROVED")}>Approve</button><button className="button button-outline button-small" onClick={() => void reviewOwner(owner.id, "NEEDS_INFORMATION")}>Request details</button><button className="button button-outline button-small" onClick={() => void reviewOwner(owner.id, "REJECTED")}>Reject</button></div></article>)}</div> : <div className="empty-state"><p>No owner applications are waiting for review.</p></div>}
      <div className="section-heading"><div><span className="eyebrow">Property review</span><h2>Listings awaiting approval</h2></div><span className="result-count">{properties.length} pending</span></div>{properties.length ? <div className="list-stack">{properties.map((property) => <article className="form-card" key={property.id}><span className="status-pill pending">pending review</span><h3 style={{ font: "24px Georgia,serif", margin: "8px 0 2px" }}>{property.title}</h3><p className="muted small">{property.address}, {property.city}, {property.state} · owner {property.ownerProfile.businessName ?? property.ownerProfile.user.displayName ?? "—"}</p><p>{property.description}</p><div className="badge-row">{property.roomTypes.map((room) => <span className="amenity-chip" key={room.id}>{room.name}</span>)}</div><div className="form-actions"><button className="button button-primary button-small" onClick={() => void reviewProperty(property.id, "approve")}>Approve listing</button><button className="button button-outline button-small" onClick={() => void reviewProperty(property.id, "reject")}>Reject with reason</button></div></article>)}</div> : <div className="empty-state"><p>No property listings are awaiting review.</p></div>}</>}
    <div className="section-heading"><div><span className="eyebrow">Customer care</span><h2>Support queue</h2></div><span className="result-count">{tickets.length} tickets</span></div>{tickets.length ? <div className="list-stack">{tickets.map((ticket) => <article className="list-row" key={ticket.id}><div><span className="status-pill">{ticket.status.toLowerCase().replaceAll("_", " ")}</span><h3 style={{ marginTop: 7 }}>{ticket.subject}</h3><p>{ticket.message}</p><p>From {ticket.user.displayName || "Local account"} · {new Date(ticket.createdAt).toLocaleDateString()}</p></div><select aria-label={`Update status for ${ticket.subject}`} value={ticket.status} onChange={(event) => void updateTicket(ticket.id, event.target.value)}>{["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"].map((status) => <option key={status} value={status}>{status.toLowerCase().replaceAll("_", " ")}</option>)}</select></article>)}</div> : <div className="empty-state"><p>No support requests are in the queue.</p></div>}
    <p className="inline-note">User management, commission configuration, refunds, audit activity, and payout operations remain unavailable until their required marketplace policies and workflows are approved.</p>
  </section>;
}
