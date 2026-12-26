import { useEffect, useRef } from "react";
import { toDisplayDigits } from "@tahkeem/shared";
import type { PassageVerse } from "../types";

/**
 * Renders a full mushaf page (or pages) in the Qaloun Uthmanic typeface, styled
 * after a printed mushaf: a parchment page frame and a gilded double-bordered
 * surah-name band. Verses within the question span carry `highlighted` and get
 * a soft wash, so the passage reads like a printed page with a marked stretch.
 *
 * Each `ayaText` already ends with the mushaf's own ayah-number ornament, so no
 * second number is drawn.
 */
export function MushafPage({
  verses,
  pages,
}: {
  verses: PassageVerse[];
  pages?: string[];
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

  if (verses.length === 0) {
    return (
      <p className="py-12 text-center font-body-md text-sm text-on-surface-variant">
        لا توجد آيات لعرضها.
      </p>
    );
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
                {verse.ayaText}{" "}
              </span>
            </span>
          ))}
        </p>
      </div>
    </div>
  );
}
