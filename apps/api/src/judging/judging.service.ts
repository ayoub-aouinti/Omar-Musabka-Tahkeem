import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { JudgingStatus } from "@prisma/client";
import {
  computeCompetitionScore,
  type DirectCriterionScore,
  emptyTally,
  isAutoCancelTriggered,
  type QuestionTally,
  round2,
} from "@tahkeem/shared";
import { CompetitionsService } from "../competitions/competitions.service";
import { PrismaService } from "../prisma/prisma.service";
import { QuestionsService } from "../questions/questions.service";
import type { SubmitScoresDto } from "./dto";

type ErrorMark = {
  verseId: number;
  wordIndex: number;
  word: string;
  kind: "talathum" | "tanbih" | "fath";
};

/** Stored JSON → marks, tolerating anything malformed. */
function readMarks(value: unknown): ErrorMark[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (m): m is ErrorMark =>
      typeof m === "object" &&
      m !== null &&
      typeof (m as ErrorMark).verseId === "number" &&
      typeof (m as ErrorMark).wordIndex === "number" &&
      typeof (m as ErrorMark).word === "string" &&
      ["talathum", "tanbih", "fath"].includes((m as ErrorMark).kind),
  );
}

/**
 * The tallies are authoritative: never keep more pinned errors of a kind than
 * were counted (a counter lowered from a client that does not know the marks).
 */
function fitMarks(
  marks: ErrorMark[],
  counts: Record<ErrorMark["kind"], number>,
): ErrorMark[] {
  const left = { ...counts };
  return marks
    .filter((m) => left[m.kind]-- > 0)
    .map((m) => ({
      verseId: m.verseId,
      wordIndex: m.wordIndex,
      word: m.word,
      kind: m.kind,
    }));
}

const ABSENT_MESSAGE =
  "هذا المشارك مسجَّل غائبًا. تغيير ذلك من صلاحيات إدارة المسابقة.";

@Injectable()
export class JudgingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly competitions: CompetitionsService,
    private readonly questions: QuestionsService,
  ) {}

  /**
   * The competition a judge is working on. A QR token names it; a password
   * login does not, so fall back to the single competition they are seated on.
   * Only ambiguity is an error.
   */
  async resolveCompetitionId(
    judgeId: string,
    requested?: string,
  ): Promise<string> {
    if (requested) return requested;

    const seats = await this.prisma.categoryJudge.findMany({
      where: { judgeId },
      select: { category: { select: { competitionId: true } } },
    });
    const competitionIds = [
      ...new Set(seats.map((seat) => seat.category.competitionId)),
    ];

    if (competitionIds.length === 1) return competitionIds[0];
    if (competitionIds.length === 0) {
      throw new ForbiddenException("لست معيّنًا للتحكيم في أي مسابقة");
    }
    throw new BadRequestException(
      "أنت معيّن في أكثر من مسابقة، حدّد المسابقة (competitionId)",
    );
  }

  /**
   * Who the judge is and where they are sitting: the competition and the
   * organization running it, with its visual identity, so the judge's
   * interface can dress itself in the association's colours.
   */
  async context(judgeId: string, competitionId: string) {
    const [judge, competition] = await Promise.all([
      this.prisma.judge.findUnique({
        where: { id: judgeId },
        select: { id: true, fullName: true },
      }),
      this.prisma.competition.findUnique({
        where: { id: competitionId },
        select: {
          id: true,
          name: true,
          location: true,
          organization: {
            select: { id: true, name: true, logo: true, theme: true },
          },
        },
      }),
    ]);
    if (!judge || !competition) {
      throw new NotFoundException("المسابقة غير موجودة");
    }
    const { organization, ...rest } = competition;
    return { judge, competition: rest, organization };
  }

  /**
   * Candidates this judge may evaluate: those explicitly assigned to them via
   * CandidateJudge, plus every candidate with no explicit judge at all whose
   * category seats this judge (CategoryJudge) — the category default. A
   * candidate with any explicit judge is closed to everyone else, including
   * judges seated on its category.
   */
  async myCandidates(judgeId: string, competitionId: string) {
    return this.prisma.candidate.findMany({
      where: {
        competitionId,
        OR: [
          { judges: { some: { judgeId } } },
          {
            judges: { none: {} },
            category: { judges: { some: { judgeId } } },
          },
        ],
      },
      orderBy: { externalId: "asc" },
      include: {
        category: { select: { id: true, labelAr: true, hizbCount: true, questionCount: true } },
        judgingSessions: {
          where: { judgeId },
          select: { id: true, status: true, totalScore: true },
        },
      },
    });
  }

  /**
   * Open (or resume) a judge's session on a candidate, drawing the paper if the
   * admin has not already done so.
   */
  async openSession(judgeId: string, candidateId: string) {
    const candidate = await this.prisma.candidate.findUnique({
      where: { id: candidateId },
      include: { category: true },
    });
    if (!candidate) throw new NotFoundException("المتسابق غير موجود");

    await this.assertMayJudge(judgeId, candidate.id);
    if (candidate.absent) throw new BadRequestException(ABSENT_MESSAGE);

    let questions = await this.questions.listForCandidate(candidateId);
    if (!questions.length) {
      questions = await this.questions.generateForCandidate(candidateId);
    }

    const session = await this.prisma.judgingSession.upsert({
      where: { candidateId_judgeId: { candidateId, judgeId } },
      update: {},
      create: {
        candidateId,
        judgeId,
        competitionId: candidate.competitionId,
        status: JudgingStatus.IN_PROGRESS,
        startedAt: new Date(),
      },
      include: { questionResults: true, criterionScores: true },
    });

    if (session.status === JudgingStatus.PENDING) {
      await this.prisma.judgingSession.update({
        where: { id: session.id },
        data: { status: JudgingStatus.IN_PROGRESS, startedAt: new Date() },
      });
    }

    const scoring = await this.competitions.getScoringConfig(
      candidate.competitionId,
      candidate.category.hizbCount,
    );

    const passages = await Promise.all(
      questions.map((q) => this.questions.getPassage(q.id)),
    );

    return {
      session,
      candidate,
      questions: passages,
      scoring: {
        ...scoring,
        questionCount: candidate.category.questionCount,
        pointsPerQuestion: scoring.hifzBase / candidate.category.questionCount,
      },
    };
  }

  /**
   * Record a judge's tallies. `finalize` distinguishes a saved draft from a
   * submitted result; a submitted session is immutable.
   */
  async submit(judgeId: string, dto: SubmitScoresDto) {
    const session = await this.prisma.judgingSession.findUnique({
      where: { id: dto.sessionId },
      include: { candidate: { include: { category: true } } },
    });
    if (!session) throw new NotFoundException("جلسة التحكيم غير موجودة");
    if (session.judgeId !== judgeId) {
      throw new ForbiddenException("هذه الجلسة تخصّ محكّمًا آخر");
    }
    if (session.status === JudgingStatus.SUBMITTED) {
      throw new BadRequestException("تم اعتماد هذه النتيجة ولا يمكن تعديلها");
    }
    if (session.candidate.absent) throw new BadRequestException(ABSENT_MESSAGE);

    const scoring = await this.competitions.getScoringConfig(
      session.competitionId,
      session.candidate.category.hizbCount,
    );
    const questionCount = session.candidate.category.questionCount;

    const paper = await this.questions.listForCandidate(session.candidateId);
    const paperIds = new Set(paper.map((q) => q.id));

    for (const q of dto.questions) {
      if (!paperIds.has(q.questionId)) {
        throw new BadRequestException("سؤال لا ينتمي إلى ورقة هذا المتسابق");
      }
    }

    // Merge this submit over what is already stored, so the score always reflects
    // the whole paper — a per-question save must not wipe the other questions.
    const stored = await this.prisma.questionResult.findMany({
      where: { judgingSessionId: session.id },
    });
    const storedById = new Map(stored.map((r) => [r.questionId, r]));

    // Which questions the judge has locked in («اعتماد تقييم السؤال»). This
    // submit may confirm or unconfirm some; the rest keep their stored state.
    const confirmedIds = new Set(
      stored.filter((r) => r.confirmed).map((r) => r.questionId),
    );
    for (const q of dto.questions) {
      if (q.confirmed === true) confirmedIds.add(q.questionId);
      else if (q.confirmed === false) confirmedIds.delete(q.questionId);
    }

    if (dto.finalize) {
      const unconfirmed = [...paperIds].filter((id) => !confirmedIds.has(id));
      if (unconfirmed.length > 0) {
        throw new BadRequestException(
          `يجب تأكيد كل الأسئلة (${paperIds.size}) قبل اعتماد النتيجة`,
        );
      }
    }

    // Score from the merged view: this submit, else the stored row, else flawless.
    // The فتح auto-cancel rule is applied here too, so a client that never sent
    // `cancelled: true` still gets the question written off once it triggers.
    const tallies: QuestionTally[] = paper.map((question) => {
      const submitted = dto.questions.find((q) => q.questionId === question.id);
      if (submitted) {
        const tally: QuestionTally = {
          talathum: submitted.talathumCount,
          tanbih: submitted.tanbihCount,
          fath: submitted.fathCount,
          cancelled: submitted.cancelled,
        };
        tally.cancelled =
          tally.cancelled ||
          isAutoCancelTriggered(tally, scoring.autoCancelFathThreshold);
        return tally;
      }
      const row = storedById.get(question.id);
      return row
        ? {
            talathum: row.talathumCount,
            tanbih: row.tanbihCount,
            fath: row.fathCount,
            cancelled: row.cancelled,
          }
        : emptyTally();
    });

    for (const s of dto.criterionScores) {
      if (!scoring.directCriteria.some((c) => c.id === s.criterionId)) {
        throw new BadRequestException(`معيار غير معروف: ${s.criterionId}`);
      }
    }

    // The general criteria (تجويد, صوت) are set once, after the last question.
    // Merge this submit over stored values so finalising sees the full set.
    const storedCriteria = await this.prisma.criterionScore.findMany({
      where: { judgingSessionId: session.id },
    });
    const criteriaValues = new Map(
      storedCriteria.map((c) => [c.criterionId, c.value]),
    );
    for (const s of dto.criterionScores) criteriaValues.set(s.criterionId, s.value);

    const directScores: DirectCriterionScore[] = scoring.directCriteria
      .filter((c) => criteriaValues.has(c.id))
      .map((c) => ({
        criterionId: c.id,
        labelAr: c.labelAr,
        maxPoints: c.maxPoints,
        value: criteriaValues.get(c.id) as number,
      }));

    if (dto.finalize && directScores.length !== scoring.directCriteria.length) {
      throw new BadRequestException("يجب إسناد درجة لكل المعايير العامّة");
    }

    let score: ReturnType<typeof computeCompetitionScore>;
    try {
      score = computeCompetitionScore({
        hifz: {
          baseScore: scoring.hifzBase,
          questionCount,
          weights: scoring.weights,
          tallies,
          autoCancelFathThreshold: scoring.autoCancelFathThreshold,
        },
        directScores,
      });
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }

    await this.prisma.$transaction(async (tx) => {
      for (const q of dto.questions) {
        // Finalising confirms the whole paper; otherwise honour the flag, and
        // keep a question's stored confirmation when the flag is omitted.
        const confirmed = dto.finalize
          ? true
          : (q.confirmed ??
            storedById.get(q.questionId)?.confirmed ??
            false);
        // Persist the auto-cancel rule's verdict, not just what the client sent,
        // so a resumed session and the candidate report both read it back.
        const cancelled =
          q.cancelled ||
          isAutoCancelTriggered(
            {
              talathum: q.talathumCount,
              tanbih: q.tanbihCount,
              fath: q.fathCount,
              cancelled: q.cancelled,
            },
            scoring.autoCancelFathThreshold,
          );
        const marks = fitMarks(
          q.marks ?? readMarks(storedById.get(q.questionId)?.marks),
          { talathum: q.talathumCount, tanbih: q.tanbihCount, fath: q.fathCount },
        );
        await tx.questionResult.upsert({
          where: {
            judgingSessionId_questionId: {
              judgingSessionId: session.id,
              questionId: q.questionId,
            },
          },
          update: {
            talathumCount: q.talathumCount,
            tanbihCount: q.tanbihCount,
            fathCount: q.fathCount,
            cancelled,
            confirmed,
            marks,
          },
          create: {
            judgingSessionId: session.id,
            questionId: q.questionId,
            talathumCount: q.talathumCount,
            tanbihCount: q.tanbihCount,
            fathCount: q.fathCount,
            cancelled,
            confirmed,
            marks,
          },
        });
      }

      // Persist only the general criteria this submit carried.
      for (const s of dto.criterionScores) {
        await tx.criterionScore.upsert({
          where: {
            judgingSessionId_criterionId: {
              judgingSessionId: session.id,
              criterionId: s.criterionId,
            },
          },
          update: { value: s.value },
          create: {
            judgingSessionId: session.id,
            criterionId: s.criterionId,
            value: s.value,
          },
        });
      }

      await tx.judgingSession.update({
        where: { id: session.id },
        data: {
          notes: dto.notes,
          status: dto.finalize ? JudgingStatus.SUBMITTED : JudgingStatus.DRAFT_SAVED,
          submittedAt: dto.finalize ? new Date() : null,
          // Snapshot the config that produced this score.
          hifzBase: scoring.hifzBase,
          pointsPerQuestion: score.hifz.pointsPerQuestion,
          hifzScore: score.hifz.score,
          directTotal: score.directTotal,
          totalScore: score.total,
        },
      });
    });

    return { sessionId: session.id, finalized: dto.finalize, score };
  }

  /**
   * The organiser corrects one general-criterion mark of a submitted result
   * (a typing slip by the judge). The hifz part is left exactly as submitted;
   * only the criteria total and the grand total are recomputed.
   */
  async correctCriterion(
    candidateId: string,
    criterionId: string,
    value: number,
    judgeId?: string,
  ) {
    const candidate = await this.prisma.candidate.findUnique({
      where: { id: candidateId },
      include: { category: true },
    });
    if (!candidate) throw new NotFoundException("المتسابق غير موجود");

    const sessions = await this.prisma.judgingSession.findMany({
      where: {
        candidateId,
        status: JudgingStatus.SUBMITTED,
        ...(judgeId ? { judgeId } : {}),
      },
      include: { criterionScores: true },
    });
    if (sessions.length === 0) {
      throw new BadRequestException("لا توجد نتيجة معتمدة لهذا المشارك");
    }
    if (sessions.length > 1) {
      throw new BadRequestException(
        "لهذا المشارك أكثر من محكّم، فيجب تحديد المحكّم المعنيّ بالتصحيح",
      );
    }
    const session = sessions[0];

    const scoring = await this.competitions.getScoringConfig(
      candidate.competitionId,
      candidate.category.hizbCount,
    );
    const criterion = scoring.directCriteria.find((c) => c.id === criterionId);
    if (!criterion) throw new BadRequestException("معيار غير معروف");
    if (value > criterion.maxPoints) {
      throw new BadRequestException(
        `درجة «${criterion.labelAr}» يجب أن تكون بين 0 و ${criterion.maxPoints}`,
      );
    }

    const previous =
      session.criterionScores.find((c) => c.criterionId === criterionId)?.value ??
      null;
    const directTotal = round2(
      session.criterionScores
        .filter((c) => c.criterionId !== criterionId)
        .reduce((sum, c) => sum + c.value, value),
    );
    const totalScore = round2((session.hifzScore ?? 0) + directTotal);

    await this.prisma.$transaction([
      this.prisma.criterionScore.upsert({
        where: {
          judgingSessionId_criterionId: {
            judgingSessionId: session.id,
            criterionId,
          },
        },
        update: { value },
        create: { judgingSessionId: session.id, criterionId, value },
      }),
      this.prisma.judgingSession.update({
        where: { id: session.id },
        data: { directTotal, totalScore },
      }),
    ]);

    return {
      sessionId: session.id,
      criterion: { id: criterion.id, labelAr: criterion.labelAr },
      previous,
      value,
      directTotal,
      totalScore,
    };
  }

  /** Live preview of the score as the judge taps, without persisting anything. */
  async preview(competitionId: string, questionCount: number, dto: SubmitScoresDto) {
    const scoring = await this.competitions.getScoringConfig(competitionId);

    return computeCompetitionScore({
      hifz: {
        baseScore: scoring.hifzBase,
        questionCount,
        weights: scoring.weights,
        autoCancelFathThreshold: scoring.autoCancelFathThreshold,
        tallies: dto.questions.map((q) => ({
          talathum: q.talathumCount,
          tanbih: q.tanbihCount,
          fath: q.fathCount,
          cancelled: q.cancelled,
        })),
      },
      directScores: dto.criterionScores.map((s) => {
        const criterion = scoring.directCriteria.find((c) => c.id === s.criterionId);
        if (!criterion) throw new BadRequestException("معيار غير معروف");
        return { ...criterion, criterionId: criterion.id, value: s.value };
      }),
    });
  }

  /**
   * Mark a candidate absent, or reopen them. An absent candidate cannot be
   * judged, so marking drops any unfinished (draft) session; a result that was
   * already submitted is never thrown away implicitly — it blocks the marking.
   */
  async setAbsence(candidateId: string, absent: boolean) {
    const candidate = await this.prisma.candidate.findUnique({
      where: { id: candidateId },
      select: { id: true, absent: true },
    });
    if (!candidate) throw new NotFoundException("المتسابق غير موجود");

    if (absent) {
      const submitted = await this.prisma.judgingSession.count({
        where: { candidateId, status: JudgingStatus.SUBMITTED },
      });
      if (submitted > 0) {
        throw new BadRequestException(
          "لهذا المشارك نتيجة معتمدة، فلا يمكن تسجيله غائبًا",
        );
      }
    }

    const [, updated] = await this.prisma.$transaction([
      this.prisma.judgingSession.deleteMany({
        where: absent
          ? { candidateId, status: { not: JudgingStatus.SUBMITTED } }
          : { id: "__none__" },
      }),
      this.prisma.candidate.update({
        where: { id: candidateId },
        data: { absent, absentAt: absent ? new Date() : null },
        select: { id: true, fullName: true, absent: true, absentAt: true },
      }),
    ]);
    return updated;
  }

  /** A judge reports a no-show among their own candidates. */
  async markAbsentAsJudge(judgeId: string, candidateId: string) {
    await this.assertMayJudge(judgeId, candidateId);
    return this.setAbsence(candidateId, true);
  }

  /** Ranking for a category, averaged across the judges who submitted. */
  async results(competitionId: string, categoryId?: string) {
    const sessions = await this.prisma.judgingSession.findMany({
      where: {
        competitionId,
        status: JudgingStatus.SUBMITTED,
        ...(categoryId ? { candidate: { categoryId } } : {}),
      },
      include: {
        candidate: {
          select: {
            id: true,
            fullName: true,
            categoryId: true,
            externalId: true,
            teacherName: true,
            category: { select: { labelAr: true, hizbCount: true } },
          },
        },
        judge: { select: { id: true, fullName: true } },
      },
    });

    // The maximum total depends on the class (some criteria apply to some
    // classes only), so resolve it once per class to express scores out of 20.
    const maxTotalByHizb = new Map<number, number>();
    for (const hizbCount of new Set(
      sessions.map((s) => s.candidate.category.hizbCount),
    )) {
      const scoring = await this.competitions.getScoringConfig(
        competitionId,
        hizbCount,
      );
      maxTotalByHizb.set(
        hizbCount,
        round2(
          scoring.hifzBase +
            scoring.directCriteria.reduce((sum, c) => sum + c.maxPoints, 0),
        ),
      );
    }

    const byCandidate = new Map<
      string,
      { candidate: (typeof sessions)[number]["candidate"]; scores: number[] }
    >();

    for (const session of sessions) {
      const entry = byCandidate.get(session.candidateId) ?? {
        candidate: session.candidate,
        scores: [],
      };
      if (session.totalScore !== null) entry.scores.push(session.totalScore);
      byCandidate.set(session.candidateId, entry);
    }

    return [...byCandidate.values()]
      .map(({ candidate, scores }) => {
        const averageScore =
          scores.length === 0
            ? 0
            : round2(scores.reduce((a, b) => a + b, 0) / scores.length);
        const maxTotal = maxTotalByHizb.get(candidate.category.hizbCount) ?? 0;
        return {
          candidate,
          judgeCount: scores.length,
          averageScore,
          maxTotal,
          finalScoreOn20:
            maxTotal > 0 ? round2((averageScore / maxTotal) * 20) : 0,
        };
      })
      .sort((a, b) => b.averageScore - a.averageScore);
  }

  /**
   * A candidate's full report: every question with its (judges'-averaged) hifz
   * result, every general criterion with its averaged value, and each judge's
   * free-text notes — the printable card handed to the association.
   */
  async candidateReport(candidateId: string) {
    const candidate = await this.prisma.candidate.findUnique({
      where: { id: candidateId },
      include: {
        category: true,
        competition: { select: { id: true, name: true } },
      },
    });
    if (!candidate) throw new NotFoundException("المتسابق غير موجود");

    const [sessions, questions, scoring] = await Promise.all([
      this.prisma.judgingSession.findMany({
        where: { candidateId, status: JudgingStatus.SUBMITTED },
        include: {
          judge: { select: { id: true, fullName: true } },
          questionResults: true,
          criterionScores: true,
        },
      }),
      this.questions.listForCandidate(candidateId),
      this.competitions.getScoringConfig(
        candidate.competitionId,
        candidate.category.hizbCount,
      ),
    ]);

    const pointsPerQuestion = round2(
      scoring.hifzBase / candidate.category.questionCount,
    );

    const passages = await Promise.all(
      questions.map((q) => this.questions.getPassage(q.id)),
    );
    const labelByQuestion = new Map(passages.map((p) => [p.question.id, p.label]));

    // Errors the judges pinned to words, with the verse each one sits in.
    const pinned = sessions.flatMap((session) =>
      session.questionResults.flatMap((result) =>
        readMarks(result.marks).map((mark) => ({
          ...mark,
          questionId: result.questionId,
          judge: session.judge,
        })),
      ),
    );
    const markVerses = pinned.length
      ? await this.prisma.quranVerse.findMany({
          where: { id: { in: [...new Set(pinned.map((m) => m.verseId))] } },
          select: { id: true, suraNameAr: true, ayaNumber: true },
        })
      : [];
    const verseById = new Map(markVerses.map((v) => [v.id, v]));

    const questionRows = questions.map((question) => {
      const scores = sessions
        .map((session) => {
          const result = session.questionResults.find(
            (r) => r.questionId === question.id,
          );
          if (!result) return null;
          // `cancelled` was already resolved (manual or auto-cancel) at submit
          // time and stored — re-checking against the *current* config here
          // would let a later threshold change retroactively alter an
          // already-submitted, already-reported result.
          if (result.cancelled) return 0;
          const deduction =
            result.fathCount * scoring.weights.fath +
            result.tanbihCount * scoring.weights.tanbih +
            result.talathumCount * scoring.weights.talathum;
          return Math.min(pointsPerQuestion, Math.max(0, pointsPerQuestion - deduction));
        })
        .filter((v): v is number => v !== null);

      return {
        id: question.id,
        label: labelByQuestion.get(question.id) ?? "",
        marks: pinned
          .filter((m) => m.questionId === question.id)
          .sort((a, b) => a.verseId - b.verseId || a.wordIndex - b.wordIndex)
          .map((m) => ({
            kind: m.kind,
            word: m.word,
            verseId: m.verseId,
            wordIndex: m.wordIndex,
            suraNameAr: verseById.get(m.verseId)?.suraNameAr.trim() ?? "",
            ayaNumber: verseById.get(m.verseId)?.ayaNumber ?? null,
            judge: m.judge,
          })),
        maxScore: pointsPerQuestion,
        averageScore: scores.length
          ? round2(scores.reduce((a, b) => a + b, 0) / scores.length)
          : null,
      };
    });

    const criteriaRows = scoring.directCriteria.map((criterion) => {
      const values = sessions
        .map(
          (session) =>
            session.criterionScores.find((c) => c.criterionId === criterion.id)
              ?.value,
        )
        .filter((v): v is number => v !== undefined);

      return {
        id: criterion.id,
        labelAr: criterion.labelAr,
        maxPoints: criterion.maxPoints,
        averageValue: values.length
          ? round2(values.reduce((a, b) => a + b, 0) / values.length)
          : null,
      };
    });

    const notes = sessions
      .filter((s) => s.notes && s.notes.trim().length > 0)
      .map((s) => ({ judge: s.judge, notes: s.notes as string }));

    const judges = sessions.map((s) => ({
      id: s.judge.id,
      fullName: s.judge.fullName,
      durationMinutes:
        s.startedAt && s.submittedAt
          ? Math.max(
              0,
              Math.round(
                (s.submittedAt.getTime() - s.startedAt.getTime()) / 60_000,
              ),
            )
          : null,
    }));

    const totalScores = sessions
      .map((s) => s.totalScore)
      .filter((v): v is number => v !== null);
    const averageScore = totalScores.length
      ? round2(totalScores.reduce((a, b) => a + b, 0) / totalScores.length)
      : 0;

    const maxTotal = round2(
      scoring.hifzBase +
        scoring.directCriteria.reduce((sum, c) => sum + c.maxPoints, 0),
    );

    return {
      candidate: {
        id: candidate.id,
        fullName: candidate.fullName,
        gender: candidate.gender,
        teacherName: candidate.teacherName,
        scopeRaw: candidate.scopeRaw,
        externalId: candidate.externalId,
        category: {
          id: candidate.category.id,
          labelAr: candidate.category.labelAr,
          hizbCount: candidate.category.hizbCount,
        },
      },
      competition: candidate.competition,
      judges,
      judgeCount: sessions.length,
      averageScore,
      maxTotal,
      finalScoreOn20: maxTotal > 0 ? round2((averageScore / maxTotal) * 20) : 0,
      hifzBase: scoring.hifzBase,
      questions: questionRows,
      criteria: criteriaRows,
      notes,
    };
  }

  /**
   * A judge may score a candidate if explicitly assigned to them, or — when
   * the candidate has no explicit judge at all — if seated on the candidate's
   * category.
   */
  private async assertMayJudge(judgeId: string, candidateId: string) {
    const mine = await this.prisma.candidateJudge.findUnique({
      where: { candidateId_judgeId: { candidateId, judgeId } },
    });
    if (mine) return;

    const candidate = await this.prisma.candidate.findUnique({
      where: { id: candidateId },
      select: { categoryId: true, _count: { select: { judges: true } } },
    });
    if (candidate && candidate._count.judges === 0) {
      const seated = await this.prisma.categoryJudge.findUnique({
        where: {
          categoryId_judgeId: { categoryId: candidate.categoryId, judgeId },
        },
      });
      if (seated) return;
    }

    throw new ForbiddenException("هذا المتسابق غير مُسنَد إليك");
  }
}
