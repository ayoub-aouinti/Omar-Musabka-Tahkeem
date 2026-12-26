import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { OrganizationRole } from "@prisma/client";
import type { AuthUser } from "../common/auth.types";
import { PrismaService } from "../prisma/prisma.service";

type CompetitionRef = { id: string; organizationId: string };

/**
 * Tenant isolation. Every record belongs, directly or through its competition,
 * to one organization; a principal may only touch records of an organization
 * they can reach:
 *
 *  - an organiser (password login) reaches the organizations they are a member of;
 *  - a judge on a temporary card reaches exactly the competition printed on it;
 *  - a judge with a permanent login reaches their own organization.
 *
 * A record outside that reach is reported as *not found*, never as forbidden,
 * so ids cannot be probed across organizations.
 */
@Injectable()
export class AccessService {
  constructor(private readonly prisma: PrismaService) {}

  /** Organizations this principal can reach (empty for a card-bound judge). */
  async organizationIds(user: AuthUser): Promise<string[]> {
    if (user.competitionId) return [];

    const [memberships, judge] = await Promise.all([
      this.prisma.organizationMember.findMany({
        where: { userId: user.sub },
        select: { organizationId: true },
      }),
      user.judgeId
        ? this.prisma.judge.findUnique({
            where: { id: user.judgeId },
            select: { organizationId: true },
          })
        : null,
    ]);

    const ids = new Set(memberships.map((m) => m.organizationId));
    if (judge) ids.add(judge.organizationId);
    return [...ids];
  }

  /** Membership check for managing an organization and its panel. */
  async assertOrganization(
    user: AuthUser,
    organizationId: string | undefined,
    options: { owner?: boolean } = {},
  ): Promise<void> {
    const membership = organizationId
      ? await this.prisma.organizationMember.findUnique({
          where: {
            organizationId_userId: { organizationId, userId: user.sub },
          },
        })
      : null;
    if (!membership) throw new NotFoundException("الجمعية غير موجودة");
    if (options.owner && membership.role !== OrganizationRole.OWNER) {
      throw new ForbiddenException("هذا الإجراء متاح لمالك الجمعية فقط");
    }
  }

  private async canReach(
    user: AuthUser,
    competition: CompetitionRef,
  ): Promise<boolean> {
    if (user.competitionId) return user.competitionId === competition.id;
    return (await this.organizationIds(user)).includes(
      competition.organizationId,
    );
  }

  async assertCompetition(
    user: AuthUser,
    competitionId: string | undefined,
  ): Promise<CompetitionRef> {
    const competition = competitionId
      ? await this.prisma.competition.findUnique({
          where: { id: competitionId },
          select: { id: true, organizationId: true },
        })
      : null;
    if (!competition || !(await this.canReach(user, competition))) {
      throw new NotFoundException("المسابقة غير موجودة");
    }
    return competition;
  }

  async assertCandidate(
    user: AuthUser,
    candidateId: string,
  ): Promise<CompetitionRef> {
    const candidate = await this.prisma.candidate.findUnique({
      where: { id: candidateId },
      select: { competition: { select: { id: true, organizationId: true } } },
    });
    if (!candidate || !(await this.canReach(user, candidate.competition))) {
      throw new NotFoundException("المتسابق غير موجود");
    }
    return candidate.competition;
  }

  /** All candidates reachable; returns the organizations they span. */
  async assertCandidates(
    user: AuthUser,
    candidateIds: string[],
  ): Promise<string[]> {
    const unique = [...new Set(candidateIds)];
    const rows = await this.prisma.candidate.findMany({
      where: { id: { in: unique } },
      select: { competition: { select: { id: true, organizationId: true } } },
    });
    if (rows.length !== unique.length) {
      throw new NotFoundException("أحد المتسابقين غير موجود");
    }
    const reachable = new Map<string, boolean>();
    const organizations = new Set<string>();
    for (const { competition } of rows) {
      if (!reachable.has(competition.id)) {
        reachable.set(competition.id, await this.canReach(user, competition));
      }
      if (!reachable.get(competition.id)) {
        throw new NotFoundException("أحد المتسابقين غير موجود");
      }
      organizations.add(competition.organizationId);
    }
    return [...organizations];
  }

  async assertCategory(
    user: AuthUser,
    categoryId: string,
  ): Promise<CompetitionRef> {
    const category = await this.prisma.category.findUnique({
      where: { id: categoryId },
      select: { competition: { select: { id: true, organizationId: true } } },
    });
    if (!category || !(await this.canReach(user, category.competition))) {
      throw new NotFoundException("الصنف غير موجود");
    }
    return category.competition;
  }

  async assertQuestion(
    user: AuthUser,
    questionId: string,
  ): Promise<CompetitionRef> {
    const question = await this.prisma.question.findUnique({
      where: { id: questionId },
      select: { competition: { select: { id: true, organizationId: true } } },
    });
    if (!question || !(await this.canReach(user, question.competition))) {
      throw new NotFoundException("السؤال غير موجود");
    }
    return question.competition;
  }

  async assertJudge(user: AuthUser, judgeId: string) {
    const judge = await this.prisma.judge.findUnique({
      where: { id: judgeId },
      select: { id: true, organizationId: true },
    });
    const reachable = await this.organizationIds(user);
    if (!judge || !reachable.includes(judge.organizationId)) {
      throw new NotFoundException("المحكّم غير موجود");
    }
    return judge;
  }

  async assertJudgeAccess(user: AuthUser, accessId: string): Promise<void> {
    const access = await this.prisma.judgeAccess.findUnique({
      where: { id: accessId },
      select: { competition: { select: { id: true, organizationId: true } } },
    });
    if (!access || !(await this.canReach(user, access.competition))) {
      throw new NotFoundException("الرمز غير موجود");
    }
  }

  /** Judges seated or assigned must come from the competition's own panel. */
  async assertJudgesBelong(
    organizationId: string,
    judgeIds: string[],
  ): Promise<void> {
    const unique = [...new Set(judgeIds)];
    if (!unique.length) return;
    const found = await this.prisma.judge.count({
      where: { id: { in: unique }, organizationId },
    });
    if (found !== unique.length) {
      throw new NotFoundException("أحد المحكّمين غير موجود");
    }
  }
}
