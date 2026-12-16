"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { apiFetch, formatINR } from "@/lib/api";
import { useIdentity } from "@/lib/identity";

interface PendingProperty {
  id: string;
  title: string;
  city: string;
  state: string;
  address: string;
  description: string;
  createdAt: string;
  ownerProfile: { businessName: string | null; user: { id: string; displayName: string | null } };
  roomTypes: Array<{ id: string; name: string; basePriceMinor: string }>;
}
interface PendingOwner {
  id: string;
  businessName: string | null;
  verificationStatus: string;
  user: { id: string; displayName: string | null };
  verificationRecords: Array<{ reviewNote: string | null; createdAt: string }>;
}
interface SupportMessage {
  id: string;
  authorRole: string;
  body: string;
  createdAt: string;
  author: { displayName: string | null };
}
interface AdminTicket {
  id: string;
  subject: string;
  message: string;
  status: string;
  createdAt: string;
  user: { displayName: string | null };
  messages: SupportMessage[];
}
interface CommissionRule {
  id: string;
  name: string;
  version: number;
  rateBasisPoints: number;
  basis: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  isActive: boolean;
  _count: { snapshots: number };
}
interface AdminPaymentReview {
  id: string;
  provider: string;
  providerOrderId: string | null;
  providerPaymentId: string | null;
  amountMinor: string;
  currency: string;
  status: string;
  capturedAt: string | null;
  createdAt: string;
  updatedAt: string;
  booking: {
    id: string;
    reference: string;
    status: string;
    checkIn: string;
    checkOut: string;
    totalMinor: string;
    currency: string;
    guest: { id: string; displayName: string | null };
    property: { title: string };
  };
}
interface AdminRefund {
  id: string;
  providerRefundId: string | null;
  amountMinor: string;
  currency: string;
  status: string;
  reason: string | null;
  createdAt: string;
  updatedAt: string;
}
interface AdminPaymentDetail extends AdminPaymentReview {
  booking: AdminPaymentReview["booking"] & {
    hold: { status: string; expiresAt: string } | null;
    statusHistory: Array<{
      fromStatus: string;
      toStatus: string;
      reason: string | null;
      createdAt: string;
    }>;
  };
  refunds: AdminRefund[];
  auditHistory: Array<{
    id: string;
    action: string;
    actorId: string | null;
    metadata: unknown;
    createdAt: string;
  }>;
}

export default function AdminPage() {
  const { identity } = useIdentity();
  const [properties, setProperties] = useState<PendingProperty[]>([]);
  const [owners, setOwners] = useState<PendingOwner[]>([]);
  const [tickets, setTickets] = useState<AdminTicket[]>([]);
  const [ticketReplies, setTicketReplies] = useState<Record<string, string>>({});
  const [commissionRules, setCommissionRules] = useState<CommissionRule[]>([]);
  const [paymentReviews, setPaymentReviews] = useState<AdminPaymentReview[]>([]);
  const [paymentReviewPage, setPaymentReviewPage] = useState(1);
  const [paymentReviewTotalPages, setPaymentReviewTotalPages] = useState(1);
  const [paymentSearch, setPaymentSearch] = useState("");
  const [paymentSearchInput, setPaymentSearchInput] = useState("");
  const [paymentDetail, setPaymentDetail] = useState<AdminPaymentDetail | null>(null);
  const [paymentReviewReason, setPaymentReviewReason] = useState("");
  const [refundAmount, setRefundAmount] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [paymentActionId, setPaymentActionId] = useState("");
  const refundRequestKey = useRef<string | null>(null);
  const commissionRequestKey = useRef<string | null>(null);
  const [commissionSaving, setCommissionSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);

  async function loadPaymentReviews(page: number, search: string) {
    const params = new URLSearchParams({ page: String(page), pageSize: "10" });
    if (search.trim()) params.set("search", search.trim());
    const result = await apiFetch<{
      items: AdminPaymentReview[];
      page: number;
      totalPages: number;
    }>(`/admin/payments/review?${params.toString()}`);
    setPaymentReviews(result.items);
    setPaymentReviewPage(result.page);
    setPaymentReviewTotalPages(Math.max(1, result.totalPages));
  }

  async function refresh() {
    if (!identity) return;
    setLoading(true);
    setError("");
    const tasks: Promise<void>[] = [];
    if (identity.role === "ADMIN") {
      tasks.push(apiFetch<PendingProperty[]>("/admin/properties/pending").then(setProperties));
      tasks.push(apiFetch<PendingOwner[]>("/admin/owners/pending").then(setOwners));
      tasks.push(apiFetch<CommissionRule[]>("/admin/commissions/rules").then(setCommissionRules));
      tasks.push(loadPaymentReviews(paymentReviewPage, paymentSearch));
    }
    if (identity.role === "ADMIN" || identity.role === "SUPPORT")
      tasks.push(apiFetch<AdminTicket[]>("/admin/support/tickets").then(setTickets));
    try {
      await Promise.all(tasks);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Admin workspace could not be loaded.");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    if (!identity) return;
    let active = true;
    const tasks: Promise<void>[] = [];
    if (identity.role === "ADMIN") {
      tasks.push(
        apiFetch<PendingProperty[]>("/admin/properties/pending").then((rows) => {
          if (active) setProperties(rows);
        }),
      );
      tasks.push(
        apiFetch<PendingOwner[]>("/admin/owners/pending").then((rows) => {
          if (active) setOwners(rows);
        }),
      );
      tasks.push(
        apiFetch<CommissionRule[]>("/admin/commissions/rules").then((rows) => {
          if (active) setCommissionRules(rows);
        }),
      );
      tasks.push(
        apiFetch<{ items: AdminPaymentReview[]; page: number; totalPages: number }>(
          "/admin/payments/review?page=1&pageSize=10",
        ).then((result) => {
          if (!active) return;
          setPaymentReviews(result.items);
          setPaymentReviewPage(result.page);
          setPaymentReviewTotalPages(Math.max(1, result.totalPages));
        }),
      );
    }
    if (identity.role === "ADMIN" || identity.role === "SUPPORT")
      tasks.push(
        apiFetch<AdminTicket[]>("/admin/support/tickets").then((rows) => {
          if (active) setTickets(rows);
        }),
      );
    Promise.all(tasks)
      .then(() => {
        if (active) {
          setError("");
          setLoading(false);
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(
            reason instanceof Error ? reason.message : "Admin workspace could not be loaded.",
          );
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [identity]);

  async function reviewProperty(id: string, decision: "approve" | "reject") {
    const note =
      decision === "approve"
        ? "Listing reviewed and approved."
        : window.prompt("Add a clear reason for the owner:")?.trim();
    if (!note || note.length < 3) return;
    setNotice("");
    try {
      await apiFetch(`/admin/properties/${id}/${decision}`, {
        method: "POST",
        body: JSON.stringify({ note }),
      });
      setNotice(`Property ${decision}d.`);
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Review could not be recorded.");
    }
  }
  async function reviewOwner(id: string, decision: "APPROVED" | "REJECTED" | "NEEDS_INFORMATION") {
    const note =
      decision === "APPROVED"
        ? "Owner verification reviewed."
        : window.prompt("Add a clear review note:")?.trim();
    if (!note || note.length < 3) return;
    try {
      await apiFetch(`/admin/owners/${id}/review`, {
        method: "POST",
        body: JSON.stringify({ decision, note }),
      });
      setNotice(`Owner application marked ${decision.toLowerCase().replaceAll("_", " ")}.`);
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Owner review could not be recorded.");
    }
  }
  async function updateTicket(id: string, status: string) {
    try {
      await apiFetch(`/admin/support/tickets/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setNotice("Support ticket status updated.");
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Ticket could not be updated.");
    }
  }
  async function replyToTicket(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    setError("");
    setNotice("");
    const message = ticketReplies[id]?.trim() ?? "";
    if (message.length < 2) {
      setError("Add a message before replying.");
      return;
    }
    try {
      await apiFetch(`/admin/support/tickets/${id}/messages`, {
        method: "POST",
        body: JSON.stringify({ message }),
      });
      setTicketReplies((current) => ({ ...current, [id]: "" }));
      setNotice("Support reply recorded and audited.");
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Support reply could not be sent.");
    }
  }
  async function createCommissionRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setCommissionSaving(true);
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const rateBasisPoints = Math.round(Number(form.get("ratePercent")) * 100);
    const effectiveFrom = new Date(String(form.get("effectiveFrom")));
    const effectiveToValue = String(form.get("effectiveTo") ?? "");
    const effectiveTo = effectiveToValue ? new Date(effectiveToValue) : null;
    if (
      !Number.isFinite(rateBasisPoints) ||
      rateBasisPoints < 0 ||
      rateBasisPoints > 10_000 ||
      Number(form.get("ratePercent")) * 100 !== rateBasisPoints
    ) {
      setError("Enter a commission rate from 0% to 100%, in increments of 0.01%.");
      setCommissionSaving(false);
      return;
    }
    if (
      !Number.isFinite(effectiveFrom.getTime()) ||
      (effectiveTo && (!Number.isFinite(effectiveTo.getTime()) || effectiveTo <= effectiveFrom))
    ) {
      setError("Enter a valid effective period. The end must follow the start.");
      setCommissionSaving(false);
      return;
    }
    try {
      await apiFetch<CommissionRule>("/admin/commissions/rules", {
        method: "POST",
        headers: {
          "Idempotency-Key":
            commissionRequestKey.current ?? (commissionRequestKey.current = crypto.randomUUID()),
        },
        body: JSON.stringify({
          name: String(form.get("name")),
          rateBasisPoints,
          basis: "ROOM_SUBTOTAL",
          effectiveFrom: effectiveFrom.toISOString(),
          effectiveTo: effectiveTo?.toISOString() ?? null,
          reason: String(form.get("reason")),
        }),
      });
      formElement.reset();
      commissionRequestKey.current = null;
      setNotice("Commission rule version created and audited.");
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Commission rule could not be saved.");
    } finally {
      setCommissionSaving(false);
    }
  }
  async function deactivateCommissionRule(rule: CommissionRule) {
    const reason = window.prompt("Why should this commission rule be deactivated?")?.trim();
    if (!reason || reason.length < 5) return;
    try {
      await apiFetch(`/admin/commissions/rules/${rule.id}/deactivate`, {
        method: "PATCH",
        body: JSON.stringify({ reason }),
      });
      setNotice("Commission rule deactivated and audited.");
      await refresh();
    } catch (errorReason) {
      setError(
        errorReason instanceof Error
          ? errorReason.message
          : "Commission rule could not be deactivated.",
      );
    }
  }
  async function inspectPayment(paymentId: string) {
    setError("");
    try {
      setPaymentDetail(await apiFetch<AdminPaymentDetail>(`/admin/payments/${paymentId}`));
      setPaymentReviewReason("");
      setRefundAmount("");
      setRefundReason("");
      refundRequestKey.current = null;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Payment details could not be loaded.");
    }
  }
  async function reconcilePaymentReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!paymentDetail) return;
    const reason = paymentReviewReason.trim();
    if (reason.length < 5) {
      setError("Add a review reason of at least five characters.");
      return;
    }
    setPaymentActionId(paymentDetail.id);
    setError("");
    try {
      const result = await apiFetch<{
        decision: string;
        bookingStatus: string;
        paymentStatus: string;
      }>(`/admin/payments/${paymentDetail.id}/review`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      });
      setNotice(`Provider check completed: ${result.decision.replaceAll("_", " ")}.`);
      setPaymentReviewReason("");
      await inspectPayment(paymentDetail.id);
      await loadPaymentReviews(paymentReviewPage, paymentSearch);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Payment review failed.");
    } finally {
      setPaymentActionId("");
    }
  }
  async function initiateRefund(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!paymentDetail) return;
    const reason = refundReason.trim();
    if (reason.length < 5) {
      setError("Add a refund reason of at least five characters.");
      return;
    }
    let amountMinor: number | undefined;
    if (refundAmount.trim()) {
      if (!/^\d+(?:\.\d{1,2})?$/.test(refundAmount.trim())) {
        setError("Enter a positive refund amount with up to two decimal places.");
        return;
      }
      const amount = Number(refundAmount);
      amountMinor = Math.round(amount * 100);
      if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
        setError("Enter a valid positive refund amount.");
        return;
      }
    }
    setPaymentActionId(paymentDetail.id);
    setError("");
    const key = refundRequestKey.current ?? (refundRequestKey.current = crypto.randomUUID());
    try {
      const result = await apiFetch<{ status?: string; reconciliation?: string }>(
        `/admin/payments/${paymentDetail.id}/refunds`,
        {
          method: "POST",
          headers: { "Idempotency-Key": key },
          body: JSON.stringify({ ...(amountMinor === undefined ? {} : { amountMinor }), reason }),
        },
      );
      refundRequestKey.current = null;
      setRefundAmount("");
      setRefundReason("");
      setNotice(
        result.status === "PROCESSED"
          ? "Razorpay confirmed the refund."
          : "Refund submitted. Check its status after Razorpay updates it.",
      );
      await inspectPayment(paymentDetail.id);
      await loadPaymentReviews(paymentReviewPage, paymentSearch);
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : "Refund status is uncertain. Retry using the same idempotency key.",
      );
    } finally {
      setPaymentActionId("");
    }
  }
  async function reconcileRefund(refundId: string) {
    if (!paymentDetail) return;
    setPaymentActionId(refundId);
    setError("");
    try {
      const result = await apiFetch<{ status?: string; reconciliation?: string }>(
        `/admin/refunds/${refundId}/reconcile`,
        { method: "POST" },
      );
      setNotice(
        result.reconciliation === "provider_record_not_found"
          ? "Razorpay has no matching refund record yet; the amount remains reserved."
          : `Refund status checked${result.status ? `: ${result.status.toLowerCase()}` : ""}.`,
      );
      await inspectPayment(paymentDetail.id);
    } catch (actionError) {
      setError(
        actionError instanceof Error ? actionError.message : "Refund could not be reconciled.",
      );
    } finally {
      setPaymentActionId("");
    }
  }
  async function searchPaymentReviews(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPaymentSearch(paymentSearchInput.trim());
    try {
      await loadPaymentReviews(1, paymentSearchInput.trim());
      setError("");
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Payment review queue could not be loaded.",
      );
    }
  }

  async function changePaymentReviewPage(page: number) {
    try {
      await loadPaymentReviews(page, paymentSearch);
      setError("");
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Payment review queue could not be loaded.",
      );
    }
  }

  if (!identity || !["ADMIN", "SUPPORT"].includes(identity.role))
    return (
      <section className="page-wrap">
        <div className="error-state">
          <h2>Operations access required</h2>
          <p>
            The API restricts administrative routes to administrator and support roles. Selecting a
            role in this local demo still relies on the role stored for that account by the
            database.
          </p>
        </div>
      </section>
    );
  return (
    <section className="page-wrap">
      <div className="page-heading">
        <span className="eyebrow">Protected operations</span>
        <h1>ADIVKA operations</h1>
        <p>
          Review queues and support requests are loaded from server-side records and scoped by API
          authorization.
        </p>
      </div>
      {notice && (
        <p className="success-note" role="status">
          {notice}
        </p>
      )}
      {error && (
        <div className="error-state">
          <p>{error}</p>
          <button className="button button-outline" onClick={() => void refresh()}>
            Retry
          </button>
        </div>
      )}
      {loading && <p className="muted small">Refreshing operations…</p>}
      {identity.role === "ADMIN" && (
        <>
          <div className="section-heading">
            <div>
              <span className="eyebrow">Payments</span>
              <h2>Payment review</h2>
            </div>
            <span className="result-count">{paymentReviews.length} on this page</span>
          </div>
          <form className="form-actions" onSubmit={(event) => void searchPaymentReviews(event)}>
            <label className="form-field" style={{ flex: "1 1 260px" }}>
              <span>Find booking or property</span>
              <input
                value={paymentSearchInput}
                onChange={(event) => setPaymentSearchInput(event.target.value)}
                maxLength={120}
                placeholder="Booking reference, guest or property"
              />
            </label>
            <button className="button button-outline button-small" type="submit">
              Search reviews
            </button>
          </form>
          {paymentReviews.length ? (
            <div className="list-stack">
              {paymentReviews.map((payment) => (
                <article className="list-row" key={payment.id}>
                  <div style={{ flex: 1 }}>
                    <span className="status-pill pending">
                      {payment.status.toLowerCase().replaceAll("_", " ")}
                    </span>
                    <h3 style={{ marginTop: 7 }}>{payment.booking.property.title}</h3>
                    <p>
                      {payment.booking.reference} · {payment.booking.guest.displayName || "Guest"} ·{" "}
                      {formatINR(payment.amountMinor)}
                    </p>
                    <p className="muted small">
                      Provider payment {payment.providerPaymentId || "not linked"} · updated{" "}
                      {new Date(payment.updatedAt).toLocaleString()}
                    </p>
                  </div>
                  <button
                    className="button button-outline button-small"
                    onClick={() => void inspectPayment(payment.id)}
                    type="button"
                  >
                    Investigate
                  </button>
                </article>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <p>No bookings are awaiting payment review.</p>
            </div>
          )}
          <div className="form-actions" style={{ justifyContent: "space-between", marginTop: 12 }}>
            <span className="muted small">
              Page {paymentReviewPage} of {paymentReviewTotalPages}
            </span>
            <div className="form-actions">
              <button
                className="button button-outline button-small"
                disabled={paymentReviewPage <= 1}
                onClick={() => void changePaymentReviewPage(paymentReviewPage - 1)}
                type="button"
              >
                Previous
              </button>
              <button
                className="button button-outline button-small"
                disabled={paymentReviewPage >= paymentReviewTotalPages}
                onClick={() => void changePaymentReviewPage(paymentReviewPage + 1)}
                type="button"
              >
                Next
              </button>
            </div>
          </div>
          {paymentDetail && (
            <article className="form-card" style={{ marginTop: 18 }}>
              <div className="form-actions" style={{ justifyContent: "space-between" }}>
                <div>
                  <span className="eyebrow">Payment investigation</span>
                  <h3>{paymentDetail.booking.property.title}</h3>
                  <p>
                    Booking {paymentDetail.booking.reference} · {paymentDetail.booking.status} ·{" "}
                    {paymentDetail.booking.checkIn.slice(0, 10)} to{" "}
                    {paymentDetail.booking.checkOut.slice(0, 10)}
                  </p>
                </div>
                <button
                  className="button button-outline button-small"
                  onClick={() => setPaymentDetail(null)}
                  type="button"
                >
                  Close
                </button>
              </div>
              <div className="list-row">
                <div>
                  <strong>
                    {paymentDetail.status} · {formatINR(paymentDetail.amountMinor)}
                  </strong>
                  <p>
                    {paymentDetail.currency} · {paymentDetail.provider} · order{" "}
                    {paymentDetail.providerOrderId || "—"}
                  </p>
                  <p>Provider payment: {paymentDetail.providerPaymentId || "—"}</p>
                  <p>
                    Inventory hold: {paymentDetail.booking.hold?.status || "missing"}
                    {paymentDetail.booking.hold
                      ? ` · expires ${new Date(paymentDetail.booking.hold.expiresAt).toLocaleString()}`
                      : ""}
                  </p>
                  <p>
                    Captured:{" "}
                    {paymentDetail.capturedAt
                      ? new Date(paymentDetail.capturedAt).toLocaleString()
                      : "not recorded"}
                  </p>
                </div>
              </div>
              {paymentDetail.booking.status === "PAYMENT_REVIEW_REQUIRED" && (
                <form onSubmit={(event) => void reconcilePaymentReview(event)}>
                  <div className="form-field">
                    <label htmlFor="payment-review-reason">Review reason</label>
                    <textarea
                      id="payment-review-reason"
                      minLength={5}
                      maxLength={1000}
                      required
                      value={paymentReviewReason}
                      onChange={(event) => setPaymentReviewReason(event.target.value)}
                    />
                  </div>
                  <div className="form-actions">
                    <button
                      className="button button-primary button-small"
                      disabled={paymentActionId === paymentDetail.id}
                      type="submit"
                    >
                      {paymentActionId === paymentDetail.id
                        ? "Checking provider…"
                        : "Recheck provider and inventory"}
                    </button>
                  </div>
                  <p className="inline-note">
                    This action cannot override inventory or the payment deadline. The booking is
                    confirmed only if the verified capture and original active hold still pass the
                    existing checks.
                  </p>
                </form>
              )}
              {["CAPTURED", "REFUND_PENDING", "PARTIALLY_REFUNDED", "REVIEW_REQUIRED"].includes(
                paymentDetail.status,
              ) && (
                <form onSubmit={(event) => void initiateRefund(event)}>
                  <div className="section-heading">
                    <div>
                      <span className="eyebrow">Razorpay</span>
                      <h3>Issue a full or partial refund</h3>
                    </div>
                  </div>
                  <div className="form-grid">
                    <div className="form-field">
                      <label htmlFor="refund-amount">
                        Amount in INR (blank means remaining balance)
                      </label>
                      <input
                        id="refund-amount"
                        inputMode="decimal"
                        value={refundAmount}
                        onChange={(event) => setRefundAmount(event.target.value)}
                        placeholder="Full remaining balance"
                      />
                    </div>
                    <div className="form-field">
                      <label htmlFor="refund-reason">Reason</label>
                      <textarea
                        id="refund-reason"
                        minLength={5}
                        maxLength={1000}
                        required
                        value={refundReason}
                        onChange={(event) => setRefundReason(event.target.value)}
                      />
                    </div>
                  </div>
                  <div className="form-actions">
                    <button
                      className="button button-primary button-small"
                      disabled={paymentActionId === paymentDetail.id}
                      type="submit"
                    >
                      {paymentActionId === paymentDetail.id ? "Submitting…" : "Submit refund"}
                    </button>
                  </div>
                </form>
              )}
              <div className="section-heading">
                <div>
                  <span className="eyebrow">Provider status</span>
                  <h3>Refund history</h3>
                </div>
              </div>
              {paymentDetail.refunds.length ? (
                <div className="list-stack">
                  {paymentDetail.refunds.map((refund) => (
                    <div className="list-row" key={refund.id}>
                      <div style={{ flex: 1 }}>
                        <strong>
                          {refund.status} · {formatINR(refund.amountMinor)}
                        </strong>
                        <p>
                          Razorpay refund {refund.providerRefundId || "awaiting provider reference"}
                        </p>
                        <p>
                          {refund.reason || "No reason recorded"} ·{" "}
                          {new Date(refund.createdAt).toLocaleString()}
                        </p>
                      </div>
                      {["REQUESTED", "PENDING_REVIEW", "SUBMITTED"].includes(refund.status) && (
                        <button
                          className="button button-outline button-small"
                          disabled={paymentActionId === refund.id}
                          onClick={() => void reconcileRefund(refund.id)}
                          type="button"
                        >
                          {paymentActionId === refund.id ? "Checking…" : "Reconcile status"}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="inline-note">No refunds have been recorded for this payment.</p>
              )}
              <details style={{ marginTop: 18 }}>
                <summary>Booking and audit history</summary>
                <div className="list-stack" style={{ marginTop: 10 }}>
                  {paymentDetail.booking.statusHistory.map((entry, index) => (
                    <p className="muted small" key={`${entry.createdAt}-${index}`}>
                      {new Date(entry.createdAt).toLocaleString()} · {entry.fromStatus} →{" "}
                      {entry.toStatus} · {entry.reason || "No reason recorded"}
                    </p>
                  ))}
                  {paymentDetail.auditHistory.map((entry) => (
                    <p className="muted small" key={entry.id}>
                      {new Date(entry.createdAt).toLocaleString()} · {entry.action} · actor{" "}
                      {entry.actorId || "system"}
                    </p>
                  ))}
                </div>
              </details>
            </article>
          )}

          <div className="section-heading">
            <div>
              <span className="eyebrow">Owner verification</span>
              <h2>Owner applications</h2>
            </div>
            <span className="result-count">{owners.length} awaiting review</span>
          </div>
          {owners.length ? (
            <div className="list-stack">
              {owners.map((owner) => (
                <article className="list-row" key={owner.id}>
                  <div>
                    <span className="status-pill pending">
                      {owner.verificationStatus.toLowerCase().replaceAll("_", " ")}
                    </span>
                    <h3 style={{ marginTop: 7 }}>{owner.businessName || "Owner application"}</h3>
                    <p>
                      Submitted by {owner.user.displayName || "Local account"} · owner ID{" "}
                      {owner.id.slice(0, 8)}…
                    </p>
                    {owner.verificationRecords[0]?.reviewNote && (
                      <p>Previous note: {owner.verificationRecords[0].reviewNote}</p>
                    )}
                  </div>
                  <div className="form-actions">
                    <button
                      className="button button-primary button-small"
                      onClick={() => void reviewOwner(owner.id, "APPROVED")}
                    >
                      Approve
                    </button>
                    <button
                      className="button button-outline button-small"
                      onClick={() => void reviewOwner(owner.id, "NEEDS_INFORMATION")}
                    >
                      Request details
                    </button>
                    <button
                      className="button button-outline button-small"
                      onClick={() => void reviewOwner(owner.id, "REJECTED")}
                    >
                      Reject
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <p>No owner applications are waiting for review.</p>
            </div>
          )}
          <div className="section-heading">
            <div>
              <span className="eyebrow">Property review</span>
              <h2>Listings awaiting approval</h2>
            </div>
            <span className="result-count">{properties.length} pending</span>
          </div>
          {properties.length ? (
            <div className="list-stack">
              {properties.map((property) => (
                <article className="form-card" key={property.id}>
                  <span className="status-pill pending">pending review</span>
                  <h3 style={{ font: "24px Georgia,serif", margin: "8px 0 2px" }}>
                    {property.title}
                  </h3>
                  <p className="muted small">
                    {property.address}, {property.city}, {property.state} · owner{" "}
                    {property.ownerProfile.businessName ??
                      property.ownerProfile.user.displayName ??
                      "—"}
                  </p>
                  <p>{property.description}</p>
                  <div className="badge-row">
                    {property.roomTypes.map((room) => (
                      <span className="amenity-chip" key={room.id}>
                        {room.name}
                      </span>
                    ))}
                  </div>
                  <div className="form-actions">
                    <button
                      className="button button-primary button-small"
                      onClick={() => void reviewProperty(property.id, "approve")}
                    >
                      Approve listing
                    </button>
                    <button
                      className="button button-outline button-small"
                      onClick={() => void reviewProperty(property.id, "reject")}
                    >
                      Reject with reason
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <p>No property listings are awaiting review.</p>
            </div>
          )}
        </>
      )}
      {identity.role === "ADMIN" && (
        <>
          <div className="section-heading">
            <div>
              <span className="eyebrow">Marketplace terms</span>
              <h2>Commission rules</h2>
            </div>
            <span className="result-count">{commissionRules.length} versions</span>
          </div>
          <form
            className="form-card"
            onSubmit={(event) => void createCommissionRule(event)}
            onChange={() => {
              commissionRequestKey.current = null;
            }}
          >
            <fieldset disabled={commissionSaving} style={{ border: 0, padding: 0, margin: 0 }}>
              <div className="form-grid">
                <div className="form-field">
                  <label htmlFor="commissionName">Rule name</label>
                  <input
                    id="commissionName"
                    name="name"
                    minLength={3}
                    maxLength={100}
                    defaultValue="MARKETPLACE"
                    required
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="commissionRate">Rate (%)</label>
                  <input
                    id="commissionRate"
                    name="ratePercent"
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    required
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="commissionStart">Effective from</label>
                  <input id="commissionStart" name="effectiveFrom" type="datetime-local" required />
                </div>
                <div className="form-field">
                  <label htmlFor="commissionEnd">Effective to (optional)</label>
                  <input id="commissionEnd" name="effectiveTo" type="datetime-local" />
                </div>
                <div className="form-field full">
                  <label htmlFor="commissionReason">Reason for this change</label>
                  <textarea
                    id="commissionReason"
                    name="reason"
                    minLength={5}
                    maxLength={500}
                    required
                  />
                </div>
              </div>
              <div className="form-actions">
                <button className="button button-primary" type="submit">
                  {commissionSaving ? "Saving…" : "Create commission version"}
                </button>
              </div>
            </fieldset>
            <p className="muted small">
              Rates are stored in basis points. Existing booking commission snapshots do not change.
              Validate final commission, tax and settlement terms before production use.
            </p>
          </form>
          {commissionRules.length ? (
            <div className="list-stack">
              {commissionRules.map((rule) => (
                <article className="list-row" key={rule.id}>
                  <div>
                    <span className={`status-pill ${rule.isActive ? "" : "inactive"}`}>
                      {rule.isActive ? "active" : "inactive"}
                    </span>
                    <h3 style={{ marginTop: 7 }}>
                      {rule.name} · v{rule.version}
                    </h3>
                    <p>
                      {(rule.rateBasisPoints / 100).toFixed(2)}% of{" "}
                      {rule.basis.toLowerCase().replaceAll("_", " ")} · from{" "}
                      {new Date(rule.effectiveFrom).toLocaleString()}
                      {rule.effectiveTo
                        ? ` until ${new Date(rule.effectiveTo).toLocaleString()}`
                        : " · no scheduled end"}
                    </p>
                    <p>
                      {rule._count.snapshots} booking snapshot
                      {rule._count.snapshots === 1 ? "" : "s"} refer to this rule.
                    </p>
                  </div>
                  {rule.isActive && (
                    <button
                      className="button button-outline button-small"
                      onClick={() => void deactivateCommissionRule(rule)}
                    >
                      Deactivate
                    </button>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <p>No commission rules are configured.</p>
            </div>
          )}
        </>
      )}
      <div className="section-heading">
        <div>
          <span className="eyebrow">Customer care</span>
          <h2>Support queue</h2>
        </div>
        <span className="result-count">{tickets.length} tickets</span>
      </div>
      {tickets.length ? (
        <div className="list-stack">
          {tickets.map((ticket) => (
            <article className="form-card" key={ticket.id}>
              <div className="form-actions" style={{ justifyContent: "space-between" }}>
                <div>
                  <span className="status-pill">
                    {ticket.status.toLowerCase().replaceAll("_", " ")}
                  </span>
                  <h3 style={{ marginTop: 7 }}>{ticket.subject}</h3>
                  <p>
                    From {ticket.user.displayName || "Local account"} · opened{" "}
                    {new Date(ticket.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <select
                  aria-label={`Update status for ${ticket.subject}`}
                  value={ticket.status}
                  onChange={(event) => void updateTicket(ticket.id, event.target.value)}
                >
                  {["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"].map((status) => (
                    <option key={status} value={status}>
                      {status.toLowerCase().replaceAll("_", " ")}
                    </option>
                  ))}
                </select>
              </div>
              <div className="list-stack">
                {ticket.messages.map((message) => (
                  <div className="list-row" key={message.id}>
                    <div>
                      <strong>
                        {message.authorRole === "ADMIN" || message.authorRole === "SUPPORT"
                          ? message.author.displayName || "ADIVKA support"
                          : ticket.user.displayName || "Guest"}
                      </strong>
                      <p>{message.body}</p>
                      <span className="muted small">
                        {new Date(message.createdAt).toLocaleString()}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              {ticket.status === "OPEN" || ticket.status === "IN_PROGRESS" ? (
                <form onSubmit={(event) => void replyToTicket(event, ticket.id)}>
                  <div className="form-field">
                    <label htmlFor={`support-reply-${ticket.id}`}>Reply to requester</label>
                    <textarea
                      id={`support-reply-${ticket.id}`}
                      minLength={2}
                      maxLength={5000}
                      required
                      value={ticketReplies[ticket.id] ?? ""}
                      onChange={(event) =>
                        setTicketReplies((current) => ({
                          ...current,
                          [ticket.id]: event.target.value,
                        }))
                      }
                    />
                  </div>
                  <div className="form-actions">
                    <button className="button button-primary button-small" type="submit">
                      Send support reply
                    </button>
                  </div>
                </form>
              ) : (
                <p className="inline-note">Reopen the request to send another reply.</p>
              )}
            </article>
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <p>No support requests are in the queue.</p>
        </div>
      )}
      <p className="inline-note">
        Production authentication, refunds, audit activity and payout operations remain unavailable
        until the required policies/providers are approved.
      </p>
    </section>
  );
}
