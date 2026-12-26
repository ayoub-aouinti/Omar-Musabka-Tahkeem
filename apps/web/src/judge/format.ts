import { useEffect, useRef, useState } from "react";
import { toDisplayDigits, type JudgingStatus } from "@tahkeem/shared";
import type { CandidateSessionSummary } from "./types";

/** Trim a score to at most two decimals, dropping trailing zeros. */
export function formatScore(value: number): string {
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  return toDisplayDigits(String(rounded));
}

/** A signed deduction, e.g. `−0.5`. Zero renders as `0`. */
export function formatDeduction(value: number): string {
  if (value === 0) return toDisplayDigits("0");
  return `−${formatScore(value)}`;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** `mm:ss`, growing to `h:mm:ss` past the hour. */
export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  return toDisplayDigits(
    hours
      ? `${hours}:${pad(minutes)}:${pad(seconds)}`
      : `${pad(minutes)}:${pad(seconds)}`,
  );
}

/** ISO date -> `dd/mm/yyyy`, or empty string. */
export function formatShortDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return toDisplayDigits(
    `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`,
  );
}

/** Whole seconds elapsed since the hook first mounted. */
export function useElapsed(): number {
  const start = useRef(Date.now());
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const id = setInterval(() => {
      setSeconds(Math.floor((Date.now() - start.current) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, []);
  return seconds;
}

function computeRemaining(iso: string | undefined): number | null {
  if (!iso) return null;
  const target = new Date(iso).getTime();
  if (Number.isNaN(target)) return null;
  return Math.max(0, Math.floor((target - Date.now()) / 1000));
}

/** Whole seconds remaining until `iso`, clamped at 0. Null when no deadline. */
export function useCountdown(iso: string | undefined): number | null {
  const [remaining, setRemaining] = useState<number | null>(() =>
    computeRemaining(iso),
  );
  useEffect(() => {
    setRemaining(computeRemaining(iso));
    if (!iso) return;
    const id = setInterval(() => setRemaining(computeRemaining(iso)), 1000);
    return () => clearInterval(id);
  }, [iso]);
  return remaining;
}

export interface StatusInfo {
  status: JudgingStatus;
  label: string;
  /** Classes for the status chip. */
  chip: string;
  /** Class for the card's leading edge. */
  edge: string;
}

const STATUS: Record<JudgingStatus, Omit<StatusInfo, "status">> = {
  PENDING: {
    label: "قيد الانتظار",
    chip: "bg-surface-container-high text-on-surface-variant",
    edge: "border-s-outline-variant",
  },
  IN_PROGRESS: {
    label: "قيد التحكيم",
    chip: "bg-accent-container text-on-accent-container",
    edge: "border-s-accent",
  },
  DRAFT_SAVED: {
    label: "مسودة محفوظة",
    chip: "bg-surface-container-high text-on-surface",
    edge: "border-s-outline",
  },
  SUBMITTED: {
    label: "مكتمل",
    chip: "bg-primary text-on-primary",
    edge: "border-s-primary",
  },
};

export function statusInfo(session?: CandidateSessionSummary): StatusInfo {
  const status: JudgingStatus = session?.status ?? "PENDING";
  return { status, ...STATUS[status] };
}
