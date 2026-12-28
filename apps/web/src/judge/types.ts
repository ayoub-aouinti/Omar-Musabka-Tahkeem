/**
 * Wire types for the judge (المحكّم) web interface, mirrored from the API —
 * the same shapes `apps/mobile/src/types.ts` reads.
 */
import type {
  CompetitionScore,
  HifzBreakdown,
  JudgingStatus,
  PenaltyWeights,
} from "@tahkeem/shared";
import type { OrgTheme } from "../lib/theme";

export type { CompetitionScore, HifzBreakdown, JudgingStatus, PenaltyWeights };

export type Gender = "MALE" | "FEMALE";

/** `GET /judging/context` — who is judging, where, and under whose branding. */
export interface JudgeContext {
  judge: { id: string; fullName: string };
  competition: { id: string; name: string; location: string | null };
  organization: {
    id: string;
    name: string;
    logo: string | null;
    theme: OrgTheme | null;
  };
}

export interface Category {
  id: string;
  labelAr: string;
  hizbCount: number;
  questionCount: number;
}

export interface CandidateSessionSummary {
  id: string;
  status: JudgingStatus;
  totalScore: number | null;
}

export interface CandidateListItem {
  id: string;
  externalId: number | null;
  fullName: string;
  gender: Gender;
  birthDate: string | null;
  teacherName: string | null;
  scopeRaw: string;
  scopeReversed: boolean;
  category: Category;
  judgingSessions: CandidateSessionSummary[];
  /** Did not show up: cannot be judged until the organiser reopens it. */
  absent?: boolean;
}

// ── open-session payload ──

export interface QuestionResultRecord {
  id: string;
  questionId: string;
  talathumCount: number;
  tanbihCount: number;
  fathCount: number;
  cancelled: boolean;
  /** اعتماد تقييم السؤال locked this in; a draft row is false. */
  confirmed: boolean;
  /** Errors pinned to words of the passage (absent on older records). */
  marks?: ErrorMark[];
}

/** An error pinned to the `wordIndex`-th word of verse `verseId`. */
export interface ErrorMark {
  verseId: number;
  wordIndex: number;
  word: string;
  kind: "talathum" | "tanbih" | "fath";
}

export interface CriterionScoreRecord {
  id: string;
  criterionId: string;
  value: number;
}

export interface SessionRecord {
  id: string;
  status: JudgingStatus;
  notes: string | null;
  questionResults: QuestionResultRecord[];
  criterionScores: CriterionScoreRecord[];
}

export interface QuestionMeta {
  id: string;
  startVerseId: number;
  endVerseId: number;
  amountUnit: string;
  amountValue: number;
  sortOrder: number;
}

/** A verse on the full mushaf page, flagged for highlight and surah opening. */
export interface PageVerse {
  id: number;
  suraNumber: number;
  suraNameAr: string;
  ayaNumber: number;
  ayaText: string;
  page: string;
  jozz: number;
  hizbNumber: number;
  highlighted: boolean;
  startsSurah: boolean;
}

export interface QuestionPage {
  pages: string[];
  firstPage: number;
  lastPage: number;
  verses: PageVerse[];
}

export interface QuestionPassage {
  question: QuestionMeta;
  /** The full mushaf page(s), with the question highlighted. */
  page: QuestionPage;
  label: string;
  pages: string[];
}

export interface CriterionBand {
  minPoints: number;
  maxPoints: number;
  descriptionAr: string;
}

export interface DirectCriterion {
  id: string;
  key: string;
  labelAr: string;
  /** Resolved to the candidate's category scale. */
  maxPoints: number;
  scaleLabelAr: string | null;
  bands: CriterionBand[];
}

export interface ScoringConfig {
  hifzBase: number;
  weights: PenaltyWeights;
  /** فتح threshold for the auto-cancel rule; null when the rule is disabled. */
  autoCancelFathThreshold: number | null;
  directCriteria: DirectCriterion[];
  questionCount: number;
  pointsPerQuestion: number;
}

export interface OpenSessionCandidate {
  id: string;
  fullName: string;
  scopeRaw: string;
  category: Category;
}

export interface OpenSessionResponse {
  session: SessionRecord;
  candidate: OpenSessionCandidate;
  questions: QuestionPassage[];
  scoring: ScoringConfig;
}

// ── submit ──

export interface SubmitQuestion {
  questionId: string;
  talathumCount: number;
  tanbihCount: number;
  fathCount: number;
  cancelled: boolean;
  /** true = اعتماد تقييم السؤال, false = حفظ كمسودّة. */
  confirmed?: boolean;
  marks?: ErrorMark[];
}

export interface SubmitBody {
  sessionId: string;
  questions: SubmitQuestion[];
  criterionScores: { criterionId: string; value: number }[];
  notes?: string;
  finalize: boolean;
}

export interface SubmitResponse {
  sessionId: string;
  finalized: boolean;
  score: CompetitionScore;
}
