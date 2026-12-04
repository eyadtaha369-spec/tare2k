"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Archive, Ban, Check, ExternalLink, ImageIcon, Loader2, MessageCircle, RefreshCw, RotateCcw, Trash2, Undo2, Upload, Wallet, X,
} from "lucide-react";
import TripPicker, { TripSel, todaySel } from "@/components/TripPicker";
import { AREAS, spotLabel, timesText } from "@/lib/config";
import { cairoToday, formatTripDate, tripLabel, DIRECTION_LABEL } from "@/lib/trips";
import {
  Booking, BookingStatus, PAYMENT_LABEL, bookingAmount, isCash, egp, tripFinance, whatsappPassLink, whatsappRefundLink,
  whatsappRejectLink,
} from "@/lib/utils";

type Tab = BookingStatus | "all";

const TABS: { v: Tab; en: string; ar: string }[] = [
  { v: "pending", en: "Pending", ar: "قيد المراجعة" },
  { v: "approved", en: "Approved", ar: "مقبول" },
  { v: "refund_requested", en: "Refunds", ar: "طلبات الاسترداد" },
  { v: "refunded", en: "Refunded", ar: "تم الاسترداد" },
  { v: "no_show", en: "No-show", ar: "لم يحضر" },
  { v: "cancelled", en: "Cancelled", ar: "ملغي" },
  { v: "rejected", en: "Rejected", ar: "مرفوض" },
  { v: "all", en: "All", ar: "الكل" },
];

const STATUS_UI: Record<BookingStatus, { label: string; cls: string }> = {
  pending: { label: "Pending", cls: "bg-amber-100 text-amber-800" },
  approved: { label: "Approved", cls: "bg-emerald-100 text-emerald-800" },
  rejected: { label: "Rejected", cls: "bg-neutral-200 text-neutral-600" },
  refund_requested: { label: "Refund requested", cls: "bg-orange-100 text-orange-800" },
  refunded: { label: "Refunded", cls: "bg-sky-100 text-sky-800" },
  no_show: { label: "No-show", cls: "bg-neutral-800 text-white" },
  cancelled: { label: "Cancelled", cls: "bg-neutral-200 text-neutral-600" },
};

const cairo = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Cairo", dateStyle: "medium", timeStyle: "short" }) : "";

/** Shrinks screenshots before upload. */
async function compressImage(file: File): Promise<File> {
  if (file.size < 900 * 1024) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.82));
    return blob ? new File([blob], "refund.jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

export default function RequestsView() {
  const [tab, setTab] = useState<Tab>("pending");
  const [trip, setTrip] = useState<TripSel>(() => todaySel(true));
  const [all, setAll] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Booking | null>(null);
  const [refund, setRefund] = useState<Booking | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rejected, setRejected] = useState<Booking[]>([]); // just-rejected → show WhatsApp apology popup

  // Load every status for the selected trip; tabs and the finance bar are computed from it.
  const load = useCallback(async () => {
    setLoading(true);
    const p = new URLSearchParams({ status: "all", trip_code: trip.trip_code });
    if (trip.trip_date) p.set("trip_date", trip.trip_date);
    const r = await fetch(`/api/admin/bookings?${p}`, { cache: "no-store" });
    const j = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
    setError(r.ok ? null : j.error || `HTTP ${r.status}`);
    setAll(j.bookings ?? []);
    setLoading(false);
  }, [trip]);

  useEffect(() => { load(); }, [load]);

  const rows = useMemo(() => (tab === "all" ? all : all.filter((b) => b.status === tab)), [all, tab]);
  const counts = useMemo(() => all.reduce<Record<string, number>>((a, r) => ((a[r.status] = (a[r.status] ?? 0) + 1), a), {}), [all]);
  const fin = useMemo(() => tripFinance(all), [all]);

  function replace(updated: Booking) {
    setAll((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
    if (receipt?.id === updated.id) setReceipt(updated);
  }

  async function remove(b: Booking) {
    if (!confirm(`Permanently delete ${b.full_name}'s booking?\n\nThis removes it from the sheet and deletes its receipt. This cannot be undone.\n\nحذف الحجز نهائياً؟`)) return;
    setBusyId(b.id);
    setError(null);
    const r = await fetch(`/api/admin/bookings/${b.id}`, { method: "DELETE" });
    const j = await r.json().catch(() => ({}));
    setBusyId(null);
    if (!r.ok) return setError(j.error || "Delete failed.");
    setAll((prev) => prev.filter((x) => x.id !== b.id));
  }

  const [archiving, setArchiving] = useState(false);
  async function archiveCompleted() {
    setError(null);
    // Preview exactly what will move: scanned bookings + bookings for trips before today. Upcoming ones stay.
    const j = await fetch(`/api/admin/bookings?status=all&trip_code=all`, { cache: "no-store" }).then((r) => r.json()).catch(() => null);
    const active: Booking[] = j?.bookings ?? [];
    const today = cairoToday();
    const done = active.filter((b) => !!b.checked_in_at || b.trip_date < today);
    const kept = active.length - done.length;
    if (!done.length) {
      return alert(
        `Nothing to archive yet — no scanned bookings and no past trips.\n${kept} upcoming booking(s) stay active.\n\nلا توجد رحلات منتهية للأرشفة.`,
      );
    }
    const c = (s: string) => done.filter((b) => b.status === s).length;
    const warn = [
      c("pending") ? `⚠️ ${c("pending")} past pending request(s) never reviewed` : "",
      c("refund_requested") ? `⚠️ ${c("refund_requested")} refund request(s) not processed yet` : "",
    ].filter(Boolean).join("\n");
    const msg =
      `Archive completed & scanned bookings?\n\n` +
      `✔ ${done.length} booking(s) will move to the Archive (already scanned, or trip date before today).\n` +
      `✔ ${kept} upcoming un-scanned booking(s) for today or later will STAY active.\n` +
      (warn ? `\n${warn}\n` : "") +
      `\nNothing is deleted — you can restore from the Archive tab.\n\nأرشفة الرحلات المنتهية؟ الحجوزات القادمة هتفضل زي ما هي.`;
    if (!confirm(msg)) return;
    setArchiving(true);
    const r = await fetch("/api/admin/archive", { method: "POST" });
    const res = await r.json().catch(() => ({}));
    setArchiving(false);
    if (!r.ok) return setError(res.error || "Archive failed.");
    alert(`✅ ${res.archived} completed booking(s) archived. ${res.kept ?? kept} upcoming booking(s) kept active. | تم أرشفة الرحلات المنتهية`);
    load();
  }

  async function actGroup(gid: string, action: "approve" | "reject", n: number) {
    if (action === "reject" && !confirm(`Reject all ${n} pending passengers in this group?`)) return;
    setBusyId(gid);
    setError(null);
    const r = await fetch(`/api/admin/groups/${gid}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const j = await r.json().catch(() => ({}));
    setBusyId(null);
    if (!r.ok) return setError(j.error || "Failed.");
    const upd = new Map<string, Booking>((j.bookings as Booking[]).map((x) => [x.id, x]));
    setAll((prev) => prev.map((x) => (upd.has(x.id) ? ({ ...x, ...upd.get(x.id) } as Booking) : x)));
    if (action === "reject") setRejected(all.filter((x) => upd.has(x.id)).map((x) => ({ ...x, ...upd.get(x.id) } as Booking)));
  }

  async function act(b: Booking, action: "approve" | "reject" | "pending" | "no_show") {
    if (action === "reject" && !confirm(`Reject ${b.full_name}'s request?`)) return;
    if (action === "no_show" && !confirm(`Mark ${b.full_name} as no-show? Their pass will stop working.`)) return;
    setBusyId(b.id);
    setError(null);
    const r = await fetch(`/api/admin/bookings/${b.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const j = await r.json();
    setBusyId(null);
    if (!r.ok) return setError(j.error);
    const updated = { ...b, ...j.booking } as Booking;
    replace(updated);
    if (action === "reject") {
      setReceipt(null);
      setRejected([updated]);
    }
  }

  const scopeLabel = [
    trip.trip_code === "all" ? "All trips | كل الرحلات" : tripLabel(trip.trip_code).ar,
    trip.trip_date ? formatTripDate(trip.trip_date) : "All dates | كل الأيام",
  ].join(" · ");

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black">Booking Requests</h1>
          <p className="text-sm text-neutral-500">طلبات الحجز والمراجعة</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={load} className="btn-ghost !py-2"><RefreshCw size={15} /> Refresh</button>
          <button onClick={archiveCompleted} disabled={archiving} className="btn-dark !py-2">
            {archiving ? <Loader2 size={15} className="animate-spin" /> : <Archive size={15} />}
            Archive Completed & Scanned Bookings <span className="opacity-70">| أرشفة الرحلات المنتهية</span>
          </button>
        </div>
      </div>

      <div className="card mb-4 p-3">
        <TripPicker value={trip} onChange={setTrip} allowAll allowAllDates />
      </div>

      {/* Trip financial summary */}
      <div className="mb-1 text-xs font-semibold text-neutral-500">Financial summary (current week) — {scopeLabel}</div>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <FinCard label="Approved revenue" ar="إجمالي المحصّل" value={egp(fin.collected)} />
        <FinCard label="Total refunded" ar="إجمالي المسترد" value={egp(fin.refunded)} tone="red" />
        <FinCard label="Net trip revenue" ar="صافي الإيراد" value={egp(fin.net)} tone="dark" />
        <FinCard label="Active seats" ar="المقاعد المؤكدة" value={String(fin.activeSeats)} />
      </div>
      {fin.cashSeats > 0 && (
        <div className="-mt-2 mb-4 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-900 ring-1 ring-emerald-200">
          💵 Cash to collect on the bus: {egp(fin.cashToCollect)} from {fin.cashSeats} passenger{fin.cashSeats > 1 ? "s" : ""} · كاش مطلوب تحصيله في الباص
          <span className="block text-xs font-normal">Cash seats count as revenue once the passenger is scanned on board.</span>
        </div>
      )}

      {/* Status tabs */}
      <div className="mb-4 flex gap-1.5 overflow-x-auto pb-1">
        {TABS.map((s) => {
          const n = s.v === "all" ? all.length : counts[s.v] ?? 0;
          const alert = s.v === "refund_requested" && n > 0;
          return (
            <button key={s.v} onClick={() => setTab(s.v)}
              className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold ${tab === s.v ? "bg-ink text-white" : "bg-white text-neutral-700 ring-1 ring-black/10"}`}>
              {s.en} <span className="opacity-60">{s.ar}</span>
              <span className={`rounded-full px-1.5 text-xs ${alert ? "bg-orange-500 text-white" : tab === s.v ? "bg-white/20" : "bg-neutral-100"}`}>{n}</span>
            </button>
          );
        })}
      </div>

      {error && <div className="mb-3 rounded-xl bg-red-100 p-3 text-sm font-semibold text-red-800">{error}</div>}

      {loading ? (
        <div className="flex justify-center py-16"><Loader2 className="animate-spin text-neutral-400" /></div>
      ) : rows.length === 0 ? (
        <div className="card p-10 text-center text-neutral-500">Nothing here. | لا توجد طلبات.</div>
      ) : (
        <div className="grid gap-3 xl:grid-cols-2">
          {rows.map((b) => {
            const t = tripLabel(b.trip_code);
            const st = STATUS_UI[b.status] ?? STATUS_UI.pending;
            const busy = busyId === b.id || (!!b.group_id && busyId === b.group_id);
            const groupPending = b.group_id ? all.filter((x) => x.group_id === b.group_id && x.status === "pending") : [];
            const groupAll = b.group_id ? all.filter((x) => x.group_id === b.group_id) : [];
            return (
              <div key={b.id} className={`card p-4 ${b.status === "refund_requested" ? "ring-2 ring-orange-300" : ""}`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-lg font-extrabold">{b.full_name}</div>
                    <a href={`https://wa.me/${b.phone}`} target="_blank" rel="noreferrer" className="font-mono text-sm text-brand-600" dir="ltr">
                      +{b.phone}
                    </a>
                  </div>
                  <span className={`chip shrink-0 ${st.cls}`}>{st.label}</span>
                </div>
                {b.group_id && (
                  <div className="mt-2 inline-flex flex-wrap items-center gap-1 rounded-lg bg-violet-50 px-2 py-1 text-xs font-semibold text-violet-800">
                    👥 Group of {b.group_size || groupAll.length} · booked by {b.booked_by_name}
                    {b.booked_by_phone && b.booked_by_phone !== b.phone && <span dir="ltr"> (+{b.booked_by_phone})</span>}
                  </div>
                )}

                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                  <div><dt className="text-xs text-neutral-500">Trip</dt>
                    <dd className="font-semibold">{t.ar} · {formatTripDate(b.trip_date)}</dd>
                    <dd className="text-xs text-neutral-500">{t.en} · {DIRECTION_LABEL[b.direction].en}</dd>
                    <dd className="text-xs font-semibold text-brand-600">{timesText(b.trip_code, b.area)}</dd></div>
                  <div><dt className="text-xs text-neutral-500">{b.direction === "return" ? "Drop-off" : "Pickup"}</dt>
                    <dd className="font-semibold">{AREAS[b.area]?.ar ?? b.area}</dd>
                    <dd className="text-xs text-neutral-500">{spotLabel(b.area, b.pickup_spot)}</dd></div>
                  <div><dt className="text-xs text-neutral-500">Payment</dt>
                    <dd className={`font-semibold ${isCash(b) ? "text-emerald-700" : ""}`}>{PAYMENT_LABEL[b.payment_method] ?? b.payment_method} · {egp(bookingAmount(b))}</dd>
                    {isCash(b) && <dd className="text-xs text-emerald-700">{b.checked_in_at ? "Collected on board ✓" : "Collect on the bus"}</dd>}</div>
                  {isCash(b) ? (
                    <div><dt className="text-xs text-neutral-500">Receipt</dt><dd className="text-xs text-neutral-500">None — pays in cash</dd></div>
                  ) : (
                    <div><dt className="text-xs text-neutral-500">Sender{b.group_id ? " (group transfer)" : ""}</dt>
                      <dd className="break-all font-mono font-semibold" dir="ltr">{b.sender_account}</dd></div>
                  )}
                </dl>

                {(b.status === "refund_requested" || b.status === "refunded") && (
                  <div className={`mt-3 rounded-xl p-3 text-sm ${b.status === "refunded" ? "bg-sky-50" : "bg-orange-50"}`}>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                      <div><span className="text-xs text-neutral-500">Refund to | التحويل إلى</span>
                        <div className="break-all font-mono font-bold" dir="ltr">{b.refund_account}</div></div>
                      <div><span className="text-xs text-neutral-500">Requested</span>
                        <div className="font-semibold">{cairo(b.refund_requested_at)}</div></div>
                      {b.refund_reason && (
                        <div className="col-span-2"><span className="text-xs text-neutral-500">Reason | السبب</span>
                          <div>{b.refund_reason}</div></div>
                      )}
                      {b.status === "refunded" && (
                        <>
                          <div><span className="text-xs text-neutral-500">Refunded</span>
                            <div className="font-bold">{egp(Number(b.refund_amount) || 0)}</div></div>
                          <div><span className="text-xs text-neutral-500">On</span>
                            <div className="font-semibold">{cairo(b.refunded_at)}{b.refunded_by && ` · ${b.refunded_by}`}</div></div>
                          {b.refund_ref && (
                            <div className="col-span-2"><span className="text-xs text-neutral-500">Reference</span>
                              <div className="font-mono">{b.refund_ref}</div></div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )}

                <div className="mt-2 text-xs text-neutral-400">
                  Submitted {cairo(b.created_at)}
                  {b.checked_in_at && <span className="ml-2 font-semibold text-emerald-700">· Boarded ✓</span>}
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  {!isCash(b) && <button onClick={() => setReceipt(b)} className="btn-ghost !py-2"><ImageIcon size={15} /> Receipt</button>}
                  {b.status === "pending" && groupPending.length > 1 && (
                    <>
                      <button disabled={busy} onClick={() => actGroup(b.group_id!, "approve", groupPending.length)} className="btn !py-2 bg-violet-600 text-white hover:bg-violet-700">
                        {busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Approve group ({groupPending.length})
                      </button>
                      <button disabled={busy} onClick={() => actGroup(b.group_id!, "reject", groupPending.length)} className="btn-ghost !py-2 text-red-700">
                        <X size={15} /> Reject group
                      </button>
                    </>
                  )}

                  {b.status === "pending" && (
                    <>
                      <button disabled={busy} onClick={() => act(b, "approve")} className="btn-primary !py-2">
                        {busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Approve
                      </button>
                      <button disabled={busy} onClick={() => act(b, "reject")} className="btn-ghost !py-2 text-red-700">
                        <X size={15} /> Reject
                      </button>
                    </>
                  )}

                  {b.status === "approved" && b.pass_token && (
                    <>
                      <a href={whatsappPassLink(b)} target="_blank" rel="noreferrer" className="btn-wa !py-2">
                        <MessageCircle size={15} /> Send via WhatsApp
                      </a>
                      <a href={`/pass/${b.pass_token}`} target="_blank" className="btn-ghost !py-2"><ExternalLink size={15} /> Pass</a>
                      {!b.checked_in_at && (
                        <button disabled={busy} onClick={() => act(b, "no_show")} className="btn-ghost !py-2 text-neutral-600">
                          <Ban size={15} /> No-show
                        </button>
                      )}
                    </>
                  )}

                  {b.status === "refund_requested" && (
                    <button onClick={() => setRefund(b)} className="btn !py-2 bg-orange-500 text-white hover:bg-orange-600">
                      <Wallet size={15} /> Process refund | تحويل المبلغ
                    </button>
                  )}

                  {b.status === "refunded" && (
                    <>
                      <a href={whatsappRefundLink(b)} target="_blank" rel="noreferrer" className="btn-wa !py-2">
                        <MessageCircle size={15} /> Send refund confirmation
                      </a>
                      {b.refund_receipt_url && (
                        <a href={b.refund_receipt_url} target="_blank" className="btn-ghost !py-2"><ImageIcon size={15} /> Refund proof</a>
                      )}
                    </>
                  )}

                  {b.status === "rejected" && (
                    <a href={whatsappRejectLink(b)} target="_blank" rel="noreferrer" className="btn-wa !py-2">
                      <MessageCircle size={15} /> Send Rejection via WhatsApp | إرسال اعتذار
                    </a>
                  )}

                  {b.status === "no_show" && (
                    <button disabled={busy} onClick={() => act(b, "approve")} className="btn-ghost !py-2" title="Restore to approved">
                      <Undo2 size={15} /> Restore
                    </button>
                  )}

                  {(b.status === "approved" || b.status === "rejected") && !b.checked_in_at && (
                    <button disabled={busy} onClick={() => act(b, "pending")} className="btn-ghost !py-2 text-neutral-500" title="Move back to pending">
                      <RotateCcw size={15} /> Undo
                    </button>
                  )}

                  <button disabled={busy} onClick={() => remove(b)} className="btn-ghost ml-auto !px-3 !py-2 text-red-600" title="Delete permanently | حذف">
                    <Trash2 size={15} /> <span className="sr-only sm:not-sr-only">حذف</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {receipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={() => setReceipt(null)}>
          <div className="relative flex max-h-full w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b px-4 py-3">
              <div>
                <div className="font-bold">{receipt.full_name}</div>
                <div className="text-xs text-neutral-500">
                  {PAYMENT_LABEL[receipt.payment_method]} · from <span dir="ltr">{receipt.sender_account}</span>
                </div>
                {receipt.group_id && (() => {
                  const g = all.filter((x) => x.group_id === receipt.group_id);
                  return (
                    <div className="mt-1 text-xs font-semibold text-violet-700">
                      👥 One transfer for {g.length} passengers — expected total {egp(g.reduce((a, x) => a + bookingAmount(x), 0))}
                    </div>
                  );
                })()}
              </div>
              <button onClick={() => setReceipt(null)} aria-label="Close"><X /></button>
            </div>
            <div className="flex-1 overflow-auto bg-neutral-100 p-3">
              {receipt.receipt_url ? (
                <a href={receipt.receipt_url} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={receipt.receipt_url} alt="Transfer receipt" className="mx-auto max-h-[65vh] rounded-lg object-contain" />
                </a>
              ) : (
                <p className="p-8 text-center text-sm text-neutral-500">Receipt unavailable.</p>
              )}
            </div>
            {receipt.status === "approved" && receipt.pass_token && (
              <div className="border-t p-3">
                <a href={whatsappPassLink(receipt)} target="_blank" rel="noreferrer" className="btn-wa w-full">
                  <MessageCircle size={15} /> Send Pass via WhatsApp
                </a>
              </div>
            )}
            {receipt.status === "pending" && (
              <div className="flex gap-2 border-t p-3">
                <button disabled={busyId === receipt.id} onClick={() => act(receipt, "approve")} className="btn-primary flex-1">
                  <Check size={15} /> Approve
                </button>
                <button disabled={busyId === receipt.id} onClick={() => act(receipt, "reject")} className="btn-ghost flex-1 text-red-700">
                  <X size={15} /> Reject
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {rejected.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setRejected([])}>
          <div className="w-full max-w-md rounded-2xl bg-white p-5" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-start justify-between">
              <div>
                <h2 className="text-lg font-black">Request rejected | تم الرفض</h2>
                <p className="text-sm text-neutral-500">Send the apology message on WhatsApp. | ابعت رسالة الاعتذار على واتساب.</p>
              </div>
              <button onClick={() => setRejected([])} aria-label="Close"><X /></button>
            </div>
            <div className="space-y-2">
              {rejected.map((b) => (
                <div key={b.id} className="flex items-center justify-between gap-2 rounded-xl bg-neutral-50 p-3 ring-1 ring-black/5">
                  <div className="min-w-0">
                    <div className="truncate font-bold">{b.full_name}</div>
                    <div className="font-mono text-xs text-neutral-500" dir="ltr">+{b.phone}</div>
                  </div>
                  <a href={whatsappRejectLink(b)} target="_blank" rel="noreferrer" className="btn-wa shrink-0 !py-2">
                    <MessageCircle size={15} /> إرسال اعتذار واتساب
                  </a>
                </div>
              ))}
            </div>
            <button onClick={() => setRejected([])} className="btn-ghost mt-4 w-full">Done | تم</button>
          </div>
        </div>
      )}

      {refund && <RefundModal booking={refund} onClose={() => setRefund(null)} onDone={replace} />}
    </div>
  );
}

function FinCard({ label, ar, value, tone }: { label: string; ar: string; value: string; tone?: "red" | "dark" }) {
  return (
    <div className={`rounded-2xl p-4 ${tone === "dark" ? "bg-ink text-white" : "card"}`}>
      <div className={`text-xs font-semibold ${tone === "dark" ? "text-neutral-400" : "text-neutral-500"}`}>{label} · {ar}</div>
      <div className={`mt-1 text-xl font-black ${tone === "red" ? "text-red-600" : ""}`}>{value}</div>
    </div>
  );
}

function RefundModal({ booking, onClose, onDone }: { booking: Booking; onClose: () => void; onDone: (b: Booking) => void }) {
  const [amount, setAmount] = useState(String(bookingAmount(booking)));
  const [ref, setRef] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Booking | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const fd = new FormData();
    fd.set("amount", amount);
    fd.set("ref", ref);
    if (file) fd.set("receipt", await compressImage(file));
    const r = await fetch(`/api/admin/bookings/${booking.id}/refund`, { method: "POST", body: fd });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setError(j.error || "Refund failed.");
    const updated = { ...booking, ...j.booking } as Booking;
    onDone(updated);
    setDone(updated);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => !busy && onClose()}>
      <div className="w-full max-w-md rounded-2xl bg-white p-5" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-start justify-between">
          <div>
            <h2 className="text-lg font-black">Process refund | تحويل المبلغ المسترد</h2>
            <p className="text-sm text-neutral-500">{booking.full_name} · {tripLabel(booking.trip_code).ar} · {formatTripDate(booking.trip_date)}</p>
          </div>
          <button onClick={onClose} disabled={busy} aria-label="Close"><X /></button>
        </div>

        {done ? (
          <div className="space-y-4 text-center">
            <div className="rounded-xl bg-emerald-50 p-4 font-semibold text-emerald-800">
              ✅ Refund of {egp(Number(done.refund_amount) || 0)} recorded.
            </div>
            <a href={whatsappRefundLink(done)} target="_blank" rel="noreferrer" className="btn-wa w-full">
              <MessageCircle size={16} /> Send refund confirmation on WhatsApp
            </a>
            <button onClick={onClose} className="btn-ghost w-full">Close</button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <div className="rounded-xl bg-orange-50 p-3 text-sm">
              <div className="text-xs text-neutral-500">Send refund to | التحويل إلى</div>
              <div className="font-mono text-lg font-black" dir="ltr">{booking.refund_account || booking.sender_account}</div>
              <div className="text-xs text-neutral-500">Paid {egp(bookingAmount(booking))} via {PAYMENT_LABEL[booking.payment_method]}</div>
            </div>

            <div>
              <label className="label" htmlFor="amount">Refunded amount (EGP) <span className="label-ar">المبلغ المسترد</span></label>
              <input id="amount" type="number" min={0} step="0.01" required className="input" value={amount}
                onChange={(e) => setAmount(e.target.value)} />
              <p className="mt-1 text-xs text-neutral-500">Lower it if a cancellation fee applies. | قلّله لو في رسوم إلغاء.</p>
            </div>

            <div>
              <label className="label" htmlFor="ref">Transaction reference (optional) <span className="label-ar">رقم العملية</span></label>
              <input id="ref" className="input" maxLength={200} value={ref} onChange={(e) => setRef(e.target.value)} dir="ltr" />
            </div>

            <div>
              <span className="label">Transfer screenshot (optional) <span className="label-ar">صورة التحويل</span></span>
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border-2 border-dashed border-neutral-300 p-3 text-sm hover:border-brand-500">
                <Upload size={16} className="text-neutral-400" />
                {file ? file.name : "Tap to attach | اضغط لإرفاق صورة"}
                <input type="file" accept="image/*" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              </label>
            </div>

            {error && <div className="rounded-xl bg-red-100 p-3 text-sm font-semibold text-red-800">{error}</div>}

            <button disabled={busy} className="btn w-full bg-orange-500 text-white hover:bg-orange-600">
              {busy && <Loader2 size={16} className="animate-spin" />} Confirm refund | تأكيد الاسترداد
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
