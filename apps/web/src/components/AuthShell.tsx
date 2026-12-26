import type { ReactNode } from "react";
import { useApplyTheme } from "../lib/theme";
import { StarLattice, TanafosMark, Wordmark } from "./Brand";

/**
 * The signed-out frame: Tanafos's own identity (never an organization's), with
 * the name and the verse it is taken from on an ink panel, and the form beside
 * it on paper. On a phone the panel folds into a short header.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  useApplyTheme(null);

  return (
    <div className="flex min-h-full flex-col bg-surface-container-lowest lg:flex-row">
      <aside className="relative isolate flex shrink-0 flex-col justify-between overflow-hidden bg-ink px-6 py-6 text-on-ink lg:w-[44%] lg:px-12 lg:py-12">
        <StarLattice className="absolute inset-0 -z-10 text-on-ink/[0.07]" />

        <div className="flex items-center gap-3">
          <TanafosMark className="h-9 w-9" />
          <Wordmark className="text-2xl" />
        </div>

        <div className="hidden lg:block">
          <p
            lang="ar"
            className="max-w-[18ch] font-arabic-display text-[2.6rem] leading-[1.9] text-on-ink"
            style={{ fontFamily: '"Amiri", serif' }}
          >
            وَفِي ذَٰلِكَ فَلْيَتَنَافَسِ ٱلْمُتَنَافِسُونَ
          </p>
          <p className="mt-3 font-body-md text-sm text-on-ink/60">
            سورة المطفّفين، الآية 26
          </p>
        </div>

        <p className="hidden max-w-sm font-body-md text-sm leading-7 text-on-ink/70 lg:block">
          منصّة الجمعيات لتنظيم المسابقات القرآنية: المتسابقون، لجان التحكيم،
          الأسئلة، والنتائج في مكان واحد.
        </p>
      </aside>

      <main className="flex flex-1 items-start justify-center px-5 py-8 sm:items-center lg:px-12">
        <div className="w-full max-w-sm">{children}</div>
      </main>
    </div>
  );
}
