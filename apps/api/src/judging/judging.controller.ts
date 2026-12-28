import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { UserRole } from "@prisma/client";
import { AccessService } from "../access/access.service";
import type { AuthUser } from "../common/auth.types";
import { CurrentUser, Roles } from "../common/decorators";
import { CorrectCriterionDto, SetAbsenceDto, SubmitScoresDto } from "./dto";
import { JudgingService } from "./judging.service";

@ApiTags("judging")
@Controller("judging")
export class JudgingController {
  constructor(
    private readonly judging: JudgingService,
    private readonly access: AccessService,
  ) {}

  @Get("context")
  @ApiOperation({
    summary: "سياق المحكّم: المسابقة والجمعية وهويتها البصرية",
  })
  async context(
    @CurrentUser() user: AuthUser,
    @Query("competitionId") competitionIdQuery?: string,
  ) {
    const judgeId = requireJudge(user);
    const competitionId = await this.judging.resolveCompetitionId(
      judgeId,
      user.competitionId ?? competitionIdQuery,
    );
    await this.access.assertCompetition(user, competitionId);
    return this.judging.context(judgeId, competitionId);
  }

  @Get("my-candidates")
  @ApiOperation({ summary: "المتسابقون المسندون إلى المحكّم الحالي" })
  async myCandidates(
    @CurrentUser() user: AuthUser,
    @Query("competitionId") competitionIdQuery?: string,
  ) {
    const judgeId = requireJudge(user);
    // A QR-issued token is already bound to one competition; a password login is
    // not, so let the service infer it when there is only one possibility.
    const competitionId = await this.judging.resolveCompetitionId(
      judgeId,
      user.competitionId ?? competitionIdQuery,
    );
    await this.access.assertCompetition(user, competitionId);
    return this.judging.myCandidates(judgeId, competitionId);
  }

  @Post("sessions/:candidateId/open")
  @ApiOperation({ summary: "فتح جلسة تحكيم (تولّد الأسئلة عند الاقتضاء)" })
  async open(
    @CurrentUser() user: AuthUser,
    @Param("candidateId") candidateId: string,
  ) {
    const judgeId = requireJudge(user);
    await this.access.assertCandidate(user, candidateId);
    return this.judging.openSession(judgeId, candidateId);
  }

  @Post("sessions/:candidateId/absent")
  @ApiOperation({ summary: "المحكّم يسجّل غياب متسابق من متسابقيه" })
  async markAbsent(
    @CurrentUser() user: AuthUser,
    @Param("candidateId") candidateId: string,
  ) {
    const judgeId = requireJudge(user);
    await this.access.assertCandidate(user, candidateId);
    return this.judging.markAbsentAsJudge(judgeId, candidateId);
  }

  @Roles(UserRole.ADMIN)
  @Put("absence/:candidateId")
  @ApiOperation({ summary: "الإدارة تسجّل غياب مشارك أو تلغيه" })
  async setAbsence(
    @CurrentUser() user: AuthUser,
    @Param("candidateId") candidateId: string,
    @Body() dto: SetAbsenceDto,
  ) {
    await this.access.assertCandidate(user, candidateId);
    return this.judging.setAbsence(candidateId, dto.absent);
  }

  @Roles(UserRole.ADMIN)
  @Put("results/:candidateId/criteria/:criterionId")
  @ApiOperation({ summary: "الإدارة تصحّح درجة معيار عامّ في نتيجة معتمدة" })
  async correctCriterion(
    @CurrentUser() user: AuthUser,
    @Param("candidateId") candidateId: string,
    @Param("criterionId") criterionId: string,
    @Body() dto: CorrectCriterionDto,
  ) {
    await this.access.assertCandidate(user, candidateId);
    return this.judging.correctCriterion(
      candidateId,
      criterionId,
      dto.value,
      dto.judgeId,
    );
  }

  @Post("submit")
  @ApiOperation({ summary: "حفظ مسودة أو اعتماد النتيجة" })
  submit(@CurrentUser() user: AuthUser, @Body() dto: SubmitScoresDto) {
    return this.judging.submit(requireJudge(user), dto);
  }

  @Post("preview")
  @ApiOperation({ summary: "حساب الدرجة دون حفظ" })
  async preview(
    @CurrentUser() user: AuthUser,
    @Query("competitionId") competitionId: string,
    @Query("questionCount", ParseIntPipe) questionCount: number,
    @Body() dto: SubmitScoresDto,
  ) {
    await this.access.assertCompetition(user, competitionId);
    return this.judging.preview(competitionId, questionCount, dto);
  }

  @Roles(UserRole.ADMIN)
  @Get("results")
  @ApiOperation({ summary: "الترتيب حسب معدّل درجات المحكّمين" })
  async results(
    @CurrentUser() user: AuthUser,
    @Query("competitionId") competitionId: string,
    @Query("categoryId") categoryId?: string,
  ) {
    await this.access.assertCompetition(user, competitionId);
    return this.judging.results(competitionId, categoryId);
  }

  @Roles(UserRole.ADMIN)
  @Get("results/:candidateId")
  @ApiOperation({ summary: "بطاقة نتيجة متسابق: أسئلته ومعاييره وملاحظات محكّميه" })
  async candidateReport(
    @CurrentUser() user: AuthUser,
    @Param("candidateId") candidateId: string,
  ) {
    await this.access.assertCandidate(user, candidateId);
    return this.judging.candidateReport(candidateId);
  }
}

function requireJudge(user: AuthUser): string {
  if (!user.judgeId) {
    throw new BadRequestException("هذا الحساب غير مرتبط بمحكّم");
  }
  return user.judgeId;
}
