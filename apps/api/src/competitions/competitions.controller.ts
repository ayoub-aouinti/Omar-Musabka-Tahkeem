import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { UserRole } from "@prisma/client";
import { AccessService } from "../access/access.service";
import type { AuthUser } from "../common/auth.types";
import { CurrentUser, Roles } from "../common/decorators";
import { CompetitionsService } from "./competitions.service";
import {
  CreateCompetitionDto,
  SetCategoryJudgesDto,
  UpdateAutoCancelDto,
  UpdateCompetitionDto,
  UpdateScoringDto,
  UpsertCategoryDto,
} from "./dto";

@ApiTags("competitions")
@Controller("competitions")
export class CompetitionsController {
  constructor(
    private readonly competitions: CompetitionsService,
    private readonly access: AccessService,
  ) {}

  @Get()
  @ApiOperation({
    summary: "مسابقات جمعية (organizationId) أو كل ما يصل إليه المستخدم",
  })
  async list(
    @CurrentUser() user: AuthUser,
    @Query("organizationId") organizationId?: string,
  ) {
    // A card-bound judge sees the one competition on their card.
    if (user.competitionId) {
      return this.competitions.list({ id: user.competitionId });
    }
    const reachable = await this.access.organizationIds(user);
    if (organizationId) {
      return reachable.includes(organizationId)
        ? this.competitions.list({ organizationId })
        : [];
    }
    return this.competitions.list({ organizationId: { in: reachable } });
  }

  @Get(":id")
  async get(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    await this.access.assertCompetition(user, id);
    return this.competitions.get(id);
  }

  @Get(":id/scoring")
  @ApiOperation({ summary: "إعدادات التقييم؛ hizbCount يحلّ سلالم الأصناف" })
  async scoring(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Query("hizbCount") hizbCount?: string,
  ) {
    await this.access.assertCompetition(user, id);
    const hc = hizbCount ? Number(hizbCount) : undefined;
    return this.competitions.getScoringConfig(
      id,
      Number.isFinite(hc) ? hc : undefined,
    );
  }

  @Get(":id/categories")
  async categories(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    await this.access.assertCompetition(user, id);
    return this.competitions.listCategories(id);
  }

  @Roles(UserRole.ADMIN)
  @Post()
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateCompetitionDto) {
    await this.access.assertOrganization(user, dto.organizationId);
    return this.competitions.create(dto);
  }

  @Roles(UserRole.ADMIN)
  @Patch(":id")
  async update(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body() dto: UpdateCompetitionDto,
  ) {
    await this.access.assertCompetition(user, id);
    return this.competitions.update(id, dto);
  }

  @Roles(UserRole.ADMIN)
  @Put(":id/scoring")
  @ApiOperation({ summary: "تعديل المعايير — مرفوض بعد اعتماد أي نتيجة" })
  async updateScoring(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body() dto: UpdateScoringDto,
  ) {
    await this.access.assertCompetition(user, id);
    return this.competitions.updateScoring(id, dto);
  }

  @Roles(UserRole.ADMIN)
  @Put(":id/scoring/auto-cancel")
  @ApiOperation({
    summary:
      "إعدادات إلغاء السؤال تلقائيًا (فتح) — غير مقفولة بعد اعتماد النتائج",
  })
  async updateAutoCancel(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body() dto: UpdateAutoCancelDto,
  ) {
    await this.access.assertCompetition(user, id);
    return this.competitions.updateAutoCancelThreshold(id, dto);
  }

  @Roles(UserRole.ADMIN)
  @Put(":id/categories")
  async upsertCategory(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body() dto: UpsertCategoryDto,
  ) {
    await this.access.assertCompetition(user, id);
    return this.competitions.upsertCategory(id, dto);
  }

  @Get(":id/categories/:categoryId/judges")
  @ApiOperation({ summary: "المحكّمون المُسنَدون إلى صنف (مجموعة مشاركين)" })
  async categoryJudges(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Param("categoryId") categoryId: string,
  ) {
    await this.access.assertCompetition(user, id);
    return this.competitions.listCategoryJudges(id, categoryId);
  }

  @Roles(UserRole.ADMIN)
  @Put(":id/categories/:categoryId/judges")
  @ApiOperation({ summary: "تعيين محكّمي صنف كامل دفعةً واحدة" })
  async setCategoryJudges(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Param("categoryId") categoryId: string,
    @Body() dto: SetCategoryJudgesDto,
  ) {
    const competition = await this.access.assertCompetition(user, id);
    await this.access.assertJudgesBelong(competition.organizationId, dto.judgeIds);
    return this.competitions.setCategoryJudges(id, categoryId, dto);
  }

  @Roles(UserRole.ADMIN)
  @Delete(":id")
  async remove(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    await this.access.assertCompetition(user, id);
    return this.competitions.remove(id);
  }
}
