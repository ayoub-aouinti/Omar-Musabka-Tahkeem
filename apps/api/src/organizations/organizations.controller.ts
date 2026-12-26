import { Body, Controller, Delete, Get, Param, Patch, Post } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { UserRole } from "@prisma/client";
import { AccessService } from "../access/access.service";
import type { AuthUser } from "../common/auth.types";
import { CurrentUser, Roles } from "../common/decorators";
import { CreateOrganizationDto, UpdateOrganizationDto } from "./dto";
import { OrganizationsService } from "./organizations.service";

@ApiTags("organizations")
@Roles(UserRole.ADMIN)
@Controller("organizations")
export class OrganizationsController {
  constructor(
    private readonly organizations: OrganizationsService,
    private readonly access: AccessService,
  ) {}

  @Get()
  @ApiOperation({ summary: "جمعيات المستخدم الحالي" })
  list(@CurrentUser() user: AuthUser) {
    return this.organizations.listForUser(user.sub);
  }

  @Post()
  @ApiOperation({ summary: "إنشاء جمعية — المنشئ يصبح مالكها" })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateOrganizationDto) {
    return this.organizations.create(user.sub, dto);
  }

  @Get(":id")
  get(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.organizations.get(id, user.sub);
  }

  @Patch(":id")
  @ApiOperation({ summary: "تعديل بيانات الجمعية وهويتها البصرية" })
  async update(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body() dto: UpdateOrganizationDto,
  ) {
    await this.access.assertOrganization(user, id);
    return this.organizations.update(id, user.sub, dto);
  }

  @Delete(":id")
  async remove(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    await this.access.assertOrganization(user, id, { owner: true });
    return this.organizations.remove(id);
  }
}
