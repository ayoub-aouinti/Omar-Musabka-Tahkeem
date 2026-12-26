import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { UserRole } from "@prisma/client";
import { AccessService } from "../access/access.service";
import type { AuthUser } from "../common/auth.types";
import { CurrentUser, Roles } from "../common/decorators";
import { CandidatesService } from "./candidates.service";
import {
  AssignJudgeDto,
  CreateCandidateDto,
  ListCandidatesDto,
  SetJudgesDto,
  UpdateCandidateDto,
} from "./dto";

@ApiTags("candidates")
@Controller("candidates")
export class CandidatesController {
  constructor(
    private readonly candidates: CandidatesService,
    private readonly access: AccessService,
  ) {}

  @Get()
  @ApiOperation({ summary: "قائمة المتسابقين مع البحث والتصفية" })
  async list(@CurrentUser() user: AuthUser, @Query() query: ListCandidatesDto) {
    const competitionId = query.competitionId ?? user.competitionId;
    if (!competitionId) throw new BadRequestException("حدّد المسابقة");
    await this.access.assertCompetition(user, competitionId);
    return this.candidates.list({ ...query, competitionId });
  }

  @Get(":id")
  @ApiOperation({ summary: "بطاقة متسابق مع نطاق حفظه محلولًا" })
  async get(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    await this.access.assertCandidate(user, id);
    return this.candidates.get(id);
  }

  @Roles(UserRole.ADMIN)
  @Post()
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateCandidateDto) {
    await this.access.assertCompetition(user, dto.competitionId);
    await this.assertCategoryIn(user, dto.categoryId, dto.competitionId);
    return this.candidates.create(dto);
  }

  @Roles(UserRole.ADMIN)
  @Patch(":id")
  async update(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body() dto: UpdateCandidateDto,
  ) {
    const competition = await this.access.assertCandidate(user, id);
    if (dto.categoryId) {
      await this.assertCategoryIn(user, dto.categoryId, competition.id);
    }
    return this.candidates.update(id, dto);
  }

  @Roles(UserRole.ADMIN)
  @Delete(":id")
  async remove(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    await this.access.assertCandidate(user, id);
    return this.candidates.remove(id);
  }

  @Get(":id/judges")
  @ApiOperation({ summary: "المحكّمون المُسنَدون مباشرةً إلى المتسابق" })
  async judges(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    await this.access.assertCandidate(user, id);
    return this.candidates.listJudges(id);
  }

  @Roles(UserRole.ADMIN)
  @Post(":id/judges")
  @ApiOperation({ summary: "تعيين محكّمي المتسابق (قائمة فارغة تُعيده لصنفه)" })
  async setJudges(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body() dto: SetJudgesDto,
  ) {
    const competition = await this.access.assertCandidate(user, id);
    await this.access.assertJudgesBelong(competition.organizationId, dto.judgeIds);
    return this.candidates.setJudges(id, dto.judgeIds);
  }

  @Roles(UserRole.ADMIN)
  @Post("assign-judge")
  @ApiOperation({
    summary: "إسناد محكّم أو أكثر إلى مجموعة من المتسابقين دفعةً واحدة",
  })
  async assignJudge(@CurrentUser() user: AuthUser, @Body() dto: AssignJudgeDto) {
    const organizations = await this.access.assertCandidates(
      user,
      dto.candidateIds,
    );
    if (organizations.length > 1) {
      throw new BadRequestException("المتسابقون من جمعيات مختلفة");
    }
    if (organizations.length === 1) {
      await this.access.assertJudgesBelong(organizations[0], dto.judgeIds);
    }
    return this.candidates.assignJudgeToCandidates(dto.judgeIds, dto.candidateIds);
  }

  /** A candidate's category must be one of its own competition's classes. */
  private async assertCategoryIn(
    user: AuthUser,
    categoryId: string,
    competitionId: string,
  ) {
    const owner = await this.access.assertCategory(user, categoryId);
    if (owner.id !== competitionId) {
      throw new BadRequestException("الصنف لا ينتمي إلى هذه المسابقة");
    }
  }
}
