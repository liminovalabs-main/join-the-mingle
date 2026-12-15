"use client";

import * as React from "react";
import Link from "next/link";
import Image from "next/image";
import {
  Calendar as CalendarIcon,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  MapPin,
  Users,
  ArrowRight,
} from "lucide-react";
import { Mingle } from "@/types/mingle";
import { getMingleImageUrl } from "@/lib/constants/images";

interface MingleCalendarViewProps {
  mingles: Mingle[];
  isVisitor: boolean;
}

const WEEKDAYS_MON_FIRST = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function addDays(d: Date, delta: number): Date {
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta);
  return next;
}

function startOfWeekMonday(d: Date): Date {
  const day = d.getDay(); // 0=Sun..6=Sat
  const diff = day === 0 ? -6 : 1 - day;
  return addDays(d, diff);
}

function formatOrdinalDate(iso: string): string {
  const d = parseIsoDate(iso);
  const weekday = d.toLocaleDateString("en-GB", { weekday: "long" });
  const month = d.toLocaleDateString("en-GB", { month: "long" });
  const day = d.getDate();
  const suffix =
    day % 10 === 1 && day !== 11
      ? "st"
      : day % 10 === 2 && day !== 12
      ? "nd"
      : day % 10 === 3 && day !== 13
      ? "rd"
      : "th";
  return `${weekday}, ${day}${suffix} ${month}`;
}

export function MingleCalendarView({ mingles, isVisitor }: MingleCalendarViewProps) {
  const todayIso = React.useMemo(() => toIsoDate(new Date()), []);

  const minglesByDate = React.useMemo(() => {
    const map = new Map<string, Mingle[]>();
    for (const m of mingles) {
      if (!m.event_date) continue;
      const list = map.get(m.event_date) || [];
      list.push(m);
      map.set(m.event_date, list);
    }
    return map;
  }, [mingles]);

  const sortedActiveDates = React.useMemo(
    () => Array.from(minglesByDate.keys()).sort(),
    [minglesByDate]
  );

  // Default to today if it has mingles, otherwise the earliest upcoming mingle date, otherwise today
  const defaultSelectedIso = React.useMemo(() => {
    if (minglesByDate.has(todayIso)) return todayIso;
    const firstUpcoming = sortedActiveDates.find((d) => d >= todayIso);
    return firstUpcoming || sortedActiveDates[0] || todayIso;
  }, [minglesByDate, sortedActiveDates, todayIso]);

  const [selectedIso, setSelectedIso] = React.useState<string>(defaultSelectedIso);
  const [weekStart, setWeekStart] = React.useState<Date>(() =>
    startOfWeekMonday(parseIsoDate(defaultSelectedIso))
  );
  const [monthExpanded, setMonthExpanded] = React.useState<boolean>(false);
  const [monthCursor, setMonthCursor] = React.useState<Date>(() => {
    const d = parseIsoDate(defaultSelectedIso);
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  // Keep initial selection aligned if mingles load asynchronously and current selection has none
  const hasAutoFocusedRef = React.useRef(false);
  React.useEffect(() => {
    if (!hasAutoFocusedRef.current && sortedActiveDates.length > 0) {
      hasAutoFocusedRef.current = true;
      setSelectedIso(defaultSelectedIso);
      const parsed = parseIsoDate(defaultSelectedIso);
      setWeekStart(startOfWeekMonday(parsed));
      setMonthCursor(new Date(parsed.getFullYear(), parsed.getMonth(), 1));
    }
  }, [sortedActiveDates.length, defaultSelectedIso]);

  const selectDate = (iso: string) => {
    setSelectedIso(iso);
    const parsed = parseIsoDate(iso);
    setWeekStart(startOfWeekMonday(parsed));
    setMonthCursor(new Date(parsed.getFullYear(), parsed.getMonth(), 1));
  };

  const stepSelectedDay = (delta: number) => {
    const next = toIsoDate(addDays(parseIsoDate(selectedIso), delta));
    selectDate(next);
  };

  const weekDays = React.useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart]
  );

  // Full month calendar cells (Monday-first grid)
  const monthGridDays = React.useMemo(() => {
    const year = monthCursor.getFullYear();
    const month = monthCursor.getMonth();
    const firstOfMonth = new Date(year, month, 1);
    const gridStart = startOfWeekMonday(firstOfMonth);
    return Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  }, [monthCursor]);

  const dayMingles = minglesByDate.get(selectedIso) || [];

  const nextAvailableDate = React.useMemo(() => {
    return (
      sortedActiveDates.find((d) => d > selectedIso) ||
      sortedActiveDates.find((d) => d >= todayIso) ||
      sortedActiveDates[0] ||
      null
    );
  }, [sortedActiveDates, selectedIso, todayIso]);

  const currentMonthLabel = (monthExpanded ? monthCursor : parseIsoDate(selectedIso)).toLocaleDateString(
    "en-GB",
    { month: "long", year: "numeric" }
  );

  return (
    <div className="space-y-5 text-left" data-testid="mingle-calendar-view">
      {/* Top Calendar Strip Card (Mobile-first 7-day selector + expandable Month grid) */}
      <div className="rounded-3xl border border-brand-navy/10 bg-white p-4 sm:p-6 shadow-xs space-y-4">
        {/* Month Header & Controls */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CalendarIcon className="w-4 h-4 text-brand-coral shrink-0" />
            <h2 className="font-heading text-base sm:text-lg font-extrabold text-brand-navy">
              {currentMonthLabel}
            </h2>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => selectDate(todayIso)}
              className="rounded-full border border-border/80 bg-[#FBF8F3] px-3 py-1.5 text-[11px] font-bold text-brand-navy hover:border-brand-coral hover:text-brand-coral transition-colors cursor-pointer"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setMonthExpanded((prev) => !prev)}
              aria-expanded={monthExpanded}
              className="inline-flex items-center gap-1 rounded-full border border-border/80 bg-white px-3 py-1.5 text-[11px] font-bold text-brand-navy hover:border-brand-coral hover:text-brand-coral transition-colors cursor-pointer"
            >
              <span>{monthExpanded ? "Week view" : "Month view"}</span>
              {monthExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* 7-Day Interactive Strip (when collapsed) */}
        {!monthExpanded ? (
          <div className="flex items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={() => setWeekStart((prev) => addDays(prev, -7))}
              aria-label="Previous week"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full border border-border/70 bg-[#FBF8F3] flex items-center justify-center text-brand-navy hover:border-brand-coral hover:text-brand-coral shrink-0 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="grid grid-cols-7 gap-1 sm:gap-2 flex-1">
              {weekDays.map((d) => {
                const iso = toIsoDate(d);
                const items = minglesByDate.get(iso) || [];
                const count = items.length;
                const isSelected = iso === selectedIso;
                const isToday = iso === todayIso;
                const weekdayShort = d.toLocaleDateString("en-GB", { weekday: "short" });

                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => selectDate(iso)}
                    aria-label={`${weekdayShort} ${d.getDate()}, ${count} ${count === 1 ? "mingle" : "mingles"}`}
                    aria-pressed={isSelected}
                    className={`group flex flex-col items-center justify-center rounded-2xl py-2 sm:py-2.5 px-1 transition-all cursor-pointer ${
                      isSelected
                        ? "bg-brand-navy text-white shadow-md"
                        : isToday
                        ? "bg-brand-coral/10 text-brand-navy ring-1 ring-brand-coral/40 hover:bg-brand-coral/15"
                        : "hover:bg-[#FBF8F3] text-brand-navy"
                    }`}
                  >
                    <span
                      className={`text-[10px] sm:text-[11px] font-bold uppercase tracking-wider ${
                        isSelected ? "text-brand-ivory/75" : "text-muted-foreground"
                      }`}
                    >
                      {weekdayShort}
                    </span>
                    <span
                      className={`mt-1 w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center text-sm sm:text-base font-extrabold tabular-nums ${
                        isSelected
                          ? "bg-brand-coral text-white"
                          : count > 0
                          ? "bg-[#FBF8F3] text-brand-navy ring-1 ring-brand-coral/35"
                          : ""
                      }`}
                    >
                      {d.getDate()}
                    </span>
                    <div className="mt-1 h-2 flex items-center justify-center gap-0.5">
                      {count > 0 ? (
                        Array.from({ length: Math.min(count, 3) }).map((_, dotIdx) => (
                          <span
                            key={dotIdx}
                            className={`w-1.5 h-1.5 rounded-full ${
                              isSelected ? "bg-brand-coral" : "bg-brand-coral"
                            }`}
                          />
                        ))
                      ) : (
                        <span className="w-1.5 h-1.5 rounded-full bg-transparent" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setWeekStart((prev) => addDays(prev, 7))}
              aria-label="Next week"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full border border-border/70 bg-[#FBF8F3] flex items-center justify-center text-brand-navy hover:border-brand-coral hover:text-brand-coral shrink-0 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        ) : (
          /* Expanded Full Month Grid */
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() =>
                  setMonthCursor((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))
                }
                aria-label="Previous month"
                className="inline-flex items-center gap-1 rounded-full border border-border/70 px-3 py-1.5 text-xs font-bold text-brand-navy hover:border-brand-coral hover:text-brand-coral cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Prev
              </button>
              <span className="text-xs font-semibold text-muted-foreground">
                Coral dots show dates with Mingles
              </span>
              <button
                type="button"
                onClick={() =>
                  setMonthCursor((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))
                }
                aria-label="Next month"
                className="inline-flex items-center gap-1 rounded-full border border-border/70 px-3 py-1.5 text-xs font-bold text-brand-navy hover:border-brand-coral hover:text-brand-coral cursor-pointer"
              >
                Next <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center">
              {WEEKDAYS_MON_FIRST.map((dayName) => (
                <div
                  key={dayName}
                  className="py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground"
                >
                  {dayName}
                </div>
              ))}
              {monthGridDays.map((d) => {
                const iso = toIsoDate(d);
                const inMonth = d.getMonth() === monthCursor.getMonth();
                const count = (minglesByDate.get(iso) || []).length;
                const isSelected = iso === selectedIso;
                const isToday = iso === todayIso;

                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => selectDate(iso)}
                    className={`relative flex flex-col items-center justify-center rounded-xl py-2 text-xs font-bold tabular-nums transition-all cursor-pointer ${
                      isSelected
                        ? "bg-brand-navy text-white shadow-sm"
                        : isToday
                        ? "bg-brand-coral/10 text-brand-coral ring-1 ring-brand-coral/40"
                        : inMonth
                        ? "text-brand-navy hover:bg-[#FBF8F3]"
                        : "text-muted-foreground/45 hover:bg-[#FBF8F3]/60"
                    }`}
                  >
                    <span>{d.getDate()}</span>
                    <span
                      className={`mt-1 w-1.5 h-1.5 rounded-full ${
                        count > 0 ? "bg-brand-coral" : "bg-transparent"
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Selected Day Header & Stepping Controls */}
      <div className="flex items-center justify-between rounded-2xl border border-brand-navy/10 bg-[#FBF8F3] px-4 py-3">
        <button
          type="button"
          onClick={() => stepSelectedDay(-1)}
          aria-label="Previous day"
          className="w-8 h-8 rounded-full bg-white border border-border/70 flex items-center justify-center text-brand-navy hover:border-brand-coral hover:text-brand-coral cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <div className="text-center">
          <h3 className="font-heading text-base sm:text-lg font-extrabold text-brand-navy">
            {formatOrdinalDate(selectedIso)}
          </h3>
          <p className="text-xs font-semibold text-muted-foreground">
            {dayMingles.length} {dayMingles.length === 1 ? "mingle" : "mingles"} scheduled
          </p>
        </div>

        <button
          type="button"
          onClick={() => stepSelectedDay(1)}
          aria-label="Next day"
          className="w-8 h-8 rounded-full bg-white border border-border/70 flex items-center justify-center text-brand-navy hover:border-brand-coral hover:text-brand-coral cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Experiences Scheduled on Selected Day */}
      {dayMingles.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-border bg-white p-8 sm:p-10 text-center space-y-3">
          <p className="font-heading text-base sm:text-lg font-bold text-brand-navy">
            No mingles scheduled on {formatOrdinalDate(selectedIso)}
          </p>
          <p className="text-xs sm:text-sm text-muted-foreground max-w-md mx-auto">
            Dates marked with a coral dot have upcoming London experiences available to book.
          </p>
          {nextAvailableDate && (
            <button
              type="button"
              onClick={() => selectDate(nextAvailableDate)}
              className="mt-2 inline-flex items-center gap-2 rounded-full bg-brand-coral px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white shadow-sm hover:bg-brand-coral/90 transition-colors cursor-pointer"
            >
              <span>Jump to {formatOrdinalDate(nextAvailableDate)}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {dayMingles.map((m) => {
            const heroUrl = getMingleImageUrl(m.hero_image, m.experience_type);
            const remaining =
              m.spots_remaining ?? Math.max(0, m.capacity - (m.confirmed_attendees_count || 0));
            const areaLabel = m.venue ? `${m.venue.name}, ${m.venue.area}` : m.approximate_area || "London";

            return (
              <Link
                key={m.id}
                href={`/mingles/${m.id}`}
                className="group flex flex-col sm:flex-row items-stretch sm:items-center gap-4 rounded-3xl border border-brand-navy/10 bg-white p-3.5 sm:p-4 shadow-2xs hover:border-brand-coral/40 hover:shadow-md transition-all"
              >
                <div className="relative h-44 sm:h-24 sm:w-28 w-full shrink-0 overflow-hidden rounded-2xl bg-brand-stone/20">
                  <Image
                    src={heroUrl}
                    alt={m.title}
                    fill
                    unoptimized
                    sizes="(max-width: 640px) 100vw, 112px"
                    className="object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </div>

                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-brand-coral/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-coral">
                      {m.experience_type_display || m.experience_type}
                    </span>
                    {m.is_curated && (
                      <span className="rounded-full bg-brand-navy px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                        mingler Curates
                      </span>
                    )}
                    <span className="text-[11px] font-semibold text-muted-foreground">
                      Ages {m.age_min}–{m.age_max}
                    </span>
                  </div>

                  <h4 className="font-heading text-base sm:text-lg font-extrabold text-brand-navy group-hover:text-brand-coral transition-colors truncate">
                    {m.title}
                  </h4>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-brand-coral shrink-0" />
                      {!isVisitor && m.start_time ? m.start_time.slice(0, 5) : "Sign in for start time"}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-brand-coral shrink-0" />
                      {areaLabel}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5 text-brand-blue shrink-0" />
                      {remaining > 0 ? `${remaining} of ${m.capacity} spots left` : "Sold out"}
                    </span>
                  </div>
                </div>

                <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-border/50 shrink-0">
                  <div className="text-left sm:text-right">
                    <p className="font-heading text-xl font-extrabold text-brand-navy tabular-nums">
                      £{parseFloat(m.ticket_price).toFixed(0)}
                    </p>
                    <p className="text-[10px] font-medium text-muted-foreground">per person</p>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-brand-coral px-4 py-2 text-xs font-bold uppercase tracking-wider text-white group-hover:bg-brand-coral/90 transition-colors">
                    <span>View</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
