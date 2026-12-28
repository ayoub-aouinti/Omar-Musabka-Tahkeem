import { useEffect, useMemo, useRef } from "react";
import { toDisplayDigits } from "@tahkeem/shared";
import type { PassageVerse } from "../types";

export type MarkKind = "talathum" | "tanbih" | "fath";

/** An error pinned to one word: the `wordIndex`-th word of verse `verseId`. */
export interface WordMark {
  verseId: number;
  wordIndex: number;
  word: string;
  kind: MarkKind;
}

export interface WordTap {
  verseId: number;
  wordIndex: number;
  word: string;
  /** Where the word sits on screen, to anchor a menu to it. */
  rect: DOMRect;
}

export const MARK_LABELS: Record<MarkKind, string> = {
  talathum: "تلعثم",
  tanbih: "تنبيه",
  fath: "فتح",
};

/** Text colours only: a filled background would paint over neighbouring lines. */
export const MARK_TEXT: Record<MarkKind, string> = {
  talathum: "text-[#1d4ed8] decoration-[#1d4ed8]",
  tanbih: "text-[#b45309] decoration-[#b45309]",
  fath: "text-[#b3261e] decoration-[#b3261e]",
};
export const MARK_DOT: Record<MarkKind, string> = {
  talathum: "bg-[#1d4ed8]",
  tanbih: "bg-[#b45309]",
  fath: "bg-[#b3261e]",
};

const SEVERITY: MarkKind[] = ["fath", "tanbih", "talathum"];
// A real Arabic letter. The typeface draws the ayah-number ornament with
// presentation-form code points (U+FB50…), which are "letters" to \p{L} but
// are not words, so only the basic Arabic block counts.
const HAS_LETTER = /[\u0621-\u064A\u066E-\u06D3]/;
const wordKey = (verseId: number, wordIndex: number) => `${verseId}:${wordIndex}`;

/**
 * Renders a full mushaf page (or pages) in the Qaloun Uthmanic typeface, styled
 * after a printed mushaf: a parchment page frame and a gilded double-bordered
 * surah-name band. Verses within the question span carry `highlighted` and get
 * a soft wash, so the passage reads like a printed page with a marked stretch.
 *
 * Each `ayaText` already ends with the mushaf's own ayah-number ornament, so no
 * second number is drawn.
 *
 * With `onWordTap`, every word of the highlighted passage can be tapped (to pin
 * an error to it); `marks` colours the words that carry one.
 */
export function MushafPage({
  verses,
  pages,
  marks,
  onWordTap,
  activeWord,
}: {
  verses: PassageVerse[];
  pages?: string[];
  marks?: WordMark[];
  onWordTap?: (tap: WordTap) => void;
  activeWord?: { verseId: number; wordIndex: number } | null;
}) {
  const firstHighlighted = useRef<HTMLSpanElement>(null);
  const firstHighlightedId = verses.find((v) => v.highlighted)?.id;

  // A question can start anywhere on the page: bring its first verse into view
  // whenever a passage is opened, so the reader never has to hunt for it.
  useEffect(() => {
    if (firstHighlightedId == null) return;
    // After layout (and the mushaf font) settle, or the offset is stale.
    const id = window.requestAnimationFrame(() => {
      firstHighlighted.current?.scrollIntoView({ block: "start" });
    });
    return () => window.cancelAnimationFrame(id);
  }, [firstHighlightedId]);

  const marksByWord = useMemo(() => {
    const map = new Map<string, MarkKind[]>();
    for (const mark of marks ?? []) {
      const key = wordKey(mark.verseId, mark.wordIndex);
      map.set(key, [...(map.get(key) ?? []), mark.kind]);
    }
    return map;
  }, [marks]);

  if (verses.length === 0) {
    return (
      <p className="py-12 text-center font-body-md text-sm text-on-surface-variant">
        لا توجد آيات لعرضها.
      </p>
    );
  }

  const interactive = Boolean(onWordTap) || marksByWord.size > 0;

  /** A highlighted verse, word by word, so each word can be tapped and marked. */
  function words(verse: PassageVerse) {
    let index = -1;
    return verse.ayaText.split(/(\s+)/).map((token, position) => {
      if (token === "" || /^\s+$/.test(token)) return token;
      index += 1;
      const wordIndex = index;
      // Waqf signs and the ayah-number ornament are not words.
      if (!HAS_LETTER.test(token)) return token;

      const kinds = marksByWord.get(wordKey(verse.id, wordIndex)) ?? [];
      const worst = SEVERITY.find((kind) => kinds.includes(kind));
      const active =
        activeWord?.verseId === verse.id && activeWord.wordIndex === wordIndex;
      const className = [
        worst
          ? `${MARK_TEXT[worst]} underline decoration-2 underline-offset-[0.5em] ${kinds.length > 1 ? "decoration-double" : ""}`
          : "",
        active ? "underline decoration-primary decoration-dotted decoration-2 underline-offset-[0.5em]" : "",
        onWordTap ? "cursor-pointer rounded-sm outline-none focus-visible:underline focus-visible:decoration-primary" : "",
      ].join(" ");

      if (!onWordTap) {
        return (
          <span key={position} className={className || undefined}>
            {token}
          </span>
        );
      }
      const tap = (element: HTMLElement) =>
        onWordTap({
          verseId: verse.id,
          wordIndex,
          word: token,
          rect: element.getBoundingClientRect(),
        });
      return (
        <span
          key={position}
          role="button"
          tabIndex={0}
          aria-label={
            kinds.length
              ? `${token} — ${kinds.map((k) => MARK_LABELS[k]).join("، ")}`
              : token
          }
          className={className}
          onClick={(event) => tap(event.currentTarget)}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              tap(event.currentTarget);
            }
          }}
        >
          {token}
        </span>
      );
    });
  }

  return (
    <div dir="rtl" className="flex flex-col gap-3">
      {pages && pages.length > 0 ? (
        <div className="flex items-center justify-center gap-2 font-label-md text-xs text-on-surface-variant">
          <span>الصفحة</span>
          <span>{pages.map((p) => toDisplayDigits(p)).join(" – ")}</span>
        </div>
      ) : null}

      <div className="rounded-xl border-2 border-primary-container/40 bg-[#fbf6e9] p-5 shadow-inner ring-1 ring-inset ring-primary-container/20 sm:p-8">
        {/*
         * text-right, not text-justify: CSS justify has no kashida support, so
         * a short last line would be stretched by widening word gaps.
         */}
        <p className="text-right font-mushaf text-[1.45rem] leading-[2.5] text-on-surface sm:text-[1.7rem]">
          {verses.map((verse) => (
            <span key={verse.id}>
              {verse.startsSurah ? (
                <span className="my-3 flex items-center justify-center gap-3 py-1">
                  <span className="h-px flex-1 bg-primary-container/40" aria-hidden />
                  <span className="rounded border-2 border-double border-primary-container/60 bg-primary-container/10 px-4 py-1 font-mushaf text-base text-primary sm:text-lg">
                    سُورَةُ {verse.suraNameAr}
                  </span>
                  <span className="h-px flex-1 bg-primary-container/40" aria-hidden />
                </span>
              ) : null}
              {/*
               * The wash is translucent and blended (multiply) with NO padding.
               * An inline background is painted line by line, and this typeface
               * reaches well above and below its line box: an opaque fill on one
               * line painted over the dots and vowel marks of the line before
               * it, which made the highlighted text look broken.
               */}
              <span
                ref={verse.id === firstHighlightedId ? firstHighlighted : undefined}
                className={
                  verse.highlighted
                    ? "scroll-mt-28 bg-primary/[0.13] mix-blend-multiply [box-decoration-break:clone] [-webkit-box-decoration-break:clone]"
                    : undefined
                }
              >
                {verse.highlighted && interactive ? words(verse) : verse.ayaText}{" "}
              </span>
            </span>
          ))}
        </p>
      </div>
    </div>
  );
}
