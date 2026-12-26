import {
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
import {
  CreateJudgeDto,
  IssueAccessDto,
  UpdateAccessDto,
  UpdateJudgeDto,
} from "./dto";
import { JudgesService } from "./judges.service";

@ApiTags("judges")
@Roles(UserRole.ADMIN)
@Controller("judges")
export class JudgesController {
  constructor(
    private readonly judges: JudgesService,
    private readonly access: AccessService,
  ) {}

  @Get()
  @ApiOperation({ summary: "قائمة محكّمي جمعية" })
  async list(
    @CurrentUser() user: AuthUser,
    @Query("organizationId") organizationId: string,
    @Query("search") search?: string,
  ) {
    await this.access.assertOrganization(user, organizationId);
    return this.judges.list(organizationId, search);
  }

  @Get("access")
  @ApiOperation({ summary: "الجلسات المؤقتة لمسابقة" })
  async listAccess(
    @CurrentUser() user: AuthUser,
    @Query("competitionId") competitionId: string,
  ) {
    await this.access.assertCompetition(user, competitionId);
    return this.judges.listAccess(competitionId);
  }

  @Get("access/:accessId/card")
  @ApiOperation({ summary: "عرض بطاقة سارية من جديد (QR + رمز التحقّق)" })
  async card(
    @CurrentUser() user: AuthUser,
    @Param("accessId") accessId: string,
    @Query("webOrigin") webOrigin?: string,
  ) {
    await this.access.assertJudgeAccess(user, accessId);
    // Only ever used to build a link; anything that is not http(s) is dropped.
    const origin = /^https?:\/\/[^\s/]+$/.test(webOrigin ?? "") ? webOrigin : undefined;
    return this.judges.getCard(accessId, origin);
  }

  @Patch("access/:accessId")
  @ApiOperation({ summary: "تغيير مدّة صلاحية بطاقة سارية" })
  async updateAccess(
    @CurrentUser() user: AuthUser,
    @Param("accessId") accessId: string,
    @Body() dto: UpdateAccessDto,
  ) {
    await this.access.assertJudgeAccess(user, accessId);
    return this.judges.updateAccess(accessId, dto.hours, dto.webOrigin);
  }

  @Get("stats")
  async stats(
    @CurrentUser() user: AuthUser,
    @Query("competitionId") competitionId: string,
  ) {
    const competition = await this.access.assertCompetition(user, competitionId);
    return this.judges.stats(competition.id, competition.organizationId);
  }

  @Get(":id")
  async get(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    await this.access.assertJudge(user, id);
    return this.judges.get(id);
  }

  @Post()
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateJudgeDto) {
    await this.access.assertOrganization(user, dto.organizationId);
    return this.judges.create(dto);
  }

  @Patch(":id")
  async update(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body() dto: UpdateJudgeDto,
  ) {
    await this.access.assertJudge(user, id);
    return this.judges.update(id, dto);
  }

  @Post(":id/access")
  @ApiOperation({
    summary: "توليد حساب مؤقت + رمز QR (يُلغي رموز المحكّم السابقة)",
  })
  async issueAccess(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body() dto: IssueAccessDto,
  ) {
    const judge = await this.access.assertJudge(user, id);
    const competition = await this.access.assertCompetition(
      user,
      dto.competitionId,
    );
    // A card only ever opens a competition of the judge's own organization.
    await this.access.assertJudgesBelong(competition.organizationId, [judge.id]);
    return this.judges.issueAccess(id, dto.competitionId, dto.hours, dto.webOrigin);
  }

  @Delete("access/:accessId")
  @ApiOperation({ summary: "إلغاء رمز QR" })
  async revokeAccess(
    @CurrentUser() user: AuthUser,
    @Param("accessId") accessId: string,
  ) {
    await this.access.assertJudgeAccess(user, accessId);
    return this.judges.revokeAccess(accessId);
  }

  @Delete(":id")
  async remove(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    await this.access.assertJudge(user, id);
    return this.judges.remove(id);
  }
}
