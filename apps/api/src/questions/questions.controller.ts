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
import {
  CreateManualQuestionDto,
  GenerateDto,
  ListBankDto,
  UpdateQuestionDto,
} from "./dto";
import { QuestionsService } from "./questions.service";

@ApiTags("questions")
@Controller("questions")
export class QuestionsController {
  constructor(
    private readonly questions: QuestionsService,
    private readonly access: AccessService,
  ) {}

  @Get("bank")
  @ApiOperation({ summary: "بنك الأسئلة: كل الأسئلة مع التصفية والصعوبة" })
  async bank(@CurrentUser() user: AuthUser, @Query() query: ListBankDto) {
    await this.access.assertCompetition(user, query.competitionId);
    return this.questions.listAll(query);
  }

  @Get("candidate/:candidateId")
  async forCandidate(
    @CurrentUser() user: AuthUser,
    @Param("candidateId") candidateId: string,
  ) {
    await this.access.assertCandidate(user, candidateId);
    return this.questions.listForCandidate(candidateId);
  }

  @Get(":id/passage")
  @ApiOperation({ summary: "آيات السؤال، لعرضها في تطبيق المحكّم" })
  async passage(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    await this.access.assertQuestion(user, id);
    return this.questions.getPassage(id);
  }

  @Roles(UserRole.ADMIN)
  @Post("candidate/:candidateId/generate")
  @ApiOperation({ summary: "توليد أسئلة متسابق داخل نطاق حفظه (قابل للتكرار)" })
  async generate(
    @CurrentUser() user: AuthUser,
    @Param("candidateId") candidateId: string,
    @Body() dto: GenerateDto,
  ) {
    await this.access.assertCandidate(user, candidateId);
    return this.questions.generateForCandidate(candidateId, dto.regenerate);
  }

  @Roles(UserRole.ADMIN)
  @Post("category/:categoryId/generate")
  @ApiOperation({ summary: "توليد أسئلة صنف كامل" })
  async generateCategory(
    @CurrentUser() user: AuthUser,
    @Param("categoryId") categoryId: string,
    @Body() dto: GenerateDto,
  ) {
    await this.access.assertCategory(user, categoryId);
    return this.questions.generateForCategory(categoryId, dto.regenerate);
  }

  @Roles(UserRole.ADMIN)
  @Post()
  @ApiOperation({ summary: "إضافة سؤال يدويًا مع درجة الصعوبة" })
  async createManual(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateManualQuestionDto,
  ) {
    await this.access.assertCompetition(user, dto.competitionId);
    // The question's owner must sit inside the same competition.
    if (dto.candidateId) {
      const owner = await this.access.assertCandidate(user, dto.candidateId);
      if (owner.id !== dto.competitionId) {
        throw new BadRequestException("المتسابق لا ينتمي إلى هذه المسابقة");
      }
    }
    if (dto.categoryId) {
      const owner = await this.access.assertCategory(user, dto.categoryId);
      if (owner.id !== dto.competitionId) {
        throw new BadRequestException("الصنف لا ينتمي إلى هذه المسابقة");
      }
    }
    return this.questions.createManual(dto);
  }

  @Roles(UserRole.ADMIN)
  @Patch(":id")
  @ApiOperation({ summary: "تعديل سؤال (البداية، المقدار، الصعوبة)" })
  async update(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body() dto: UpdateQuestionDto,
  ) {
    await this.access.assertQuestion(user, id);
    return this.questions.update(id, dto);
  }

  @Roles(UserRole.ADMIN)
  @Delete(":id")
  async remove(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    await this.access.assertQuestion(user, id);
    return this.questions.remove(id);
  }
}
