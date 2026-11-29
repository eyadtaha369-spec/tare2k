"use client";
import { DIRECTION_LABEL, TRIPS, cairoToday, formatTripDate, tripLabel } from "@/lib/trips";

export type TripSel = { trip_code: string; trip_date: string };

const weekday = (date: string) => new Date(date + "T00:00:00Z").getUTCDay();

/** Trips that run on a given date (e.g. Sunday → Sunday morning + Sunday afternoon). */
export function tripsOn(date: string) {
  return date ? TRIPS.filter((t) => t.weekday === weekday(date)) : TRIPS;
}

/**
 * Starting selection: today's date in Egypt time.
 * allTrips → "All trips" on that date; otherwise the first trip that runs today ("" if none).
 */
export function todaySel(allTrips: boolean): TripSel {
  const d = cairoToday();
  return { trip_date: d, trip_code: allTrips ? "all" : tripsOn(d)[0]?.code ?? "" };
}

/** Date-first selector: date picker + "Today" button, then the trips running on that date. */
export default function TripPicker({
  value, onChange, allowAll = false, allowAllDates = false,
}: { value: TripSel; onChange: (v: TripSel) => void; allowAll?: boolean; allowAllDates?: boolean }) {
  const today = cairoToday();
  const options = tripsOn(value.trip_date);

  function setDate(date: string) {
    const list = tripsOn(date);
    const keep = value.trip_code === "all" ? allowAll : list.some((t) => t.code === value.trip_code);
    onChange({
      trip_date: date,
      trip_code: keep ? value.trip_code : allowAll ? "all" : list[0]?.code ?? "",
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <input type="date" className="input !w-auto !py-2 text-sm" value={value.trip_date}
        onChange={(e) => setDate(e.target.value)} aria-label="Date" />
      <button type="button" onClick={() => setDate(today)}
        className={`btn !py-2 ${value.trip_date === today ? "bg-brand-500 text-white" : "bg-white text-ink ring-1 ring-black/10 hover:bg-neutral-100"}`}>
        Today | اليوم
      </button>
      {allowAllDates && (
        <button type="button" onClick={() => onChange({ trip_code: "all", trip_date: "" })}
          className={`btn !py-2 ${!value.trip_date ? "bg-ink text-white" : "bg-white text-ink ring-1 ring-black/10 hover:bg-neutral-100"}`}>
          All dates | كل الأيام
        </button>
      )}

      {options.length === 0 && !allowAll ? (
        <span className="rounded-lg bg-neutral-100 px-3 py-2 text-sm font-semibold text-neutral-500">
          No trips on {formatTripDate(value.trip_date)} | لا توجد رحلات في هذا اليوم
        </span>
      ) : (
        <select className="input min-w-0 max-w-full !py-2 text-sm sm:!w-auto" value={value.trip_code}
          onChange={(e) => onChange({ ...value, trip_code: e.target.value })}>
          {allowAll && <option value="all">All trips | كل الرحلات</option>}
          {options.map((t) => (
            <option key={t.code} value={t.code}>
              {tripLabel(t.code).ar} — {tripLabel(t.code).en} · {DIRECTION_LABEL[t.direction].en}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
