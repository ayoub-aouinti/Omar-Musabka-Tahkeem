import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { OrganizationRole, Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import type { CreateOrganizationDto, UpdateOrganizationDto } from "./dto";

function themeInput(theme: UpdateOrganizationDto["theme"]) {
  if (theme === undefined) return undefined;
  if (theme === null) return Prisma.DbNull;
  // A plain object: class-transformer hands us a ThemeDto instance.
  return { ...theme } as Prisma.InputJsonObject;
}

const WITH_COUNTS = {
  _count: { select: { competitions: true, judges: true } },
} as const;

@Injectable()
export class OrganizationsService {
  constructor(private readonly prisma: PrismaService) {}

  /** The organizations a user belongs to, with their role in each. */
  async listForUser(userId: string) {
    const memberships = await this.prisma.organizationMember.findMany({
      where: { userId },
      orderBy: { createdAt: "asc" },
      include: { organization: { include: WITH_COUNTS } },
    });
    return memberships.map((m) => ({ ...m.organization, role: m.role }));
  }

  async get(id: string, userId: string) {
    const membership = await this.prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId: id, userId } },
      include: { organization: { include: WITH_COUNTS } },
    });
    if (!membership) throw new NotFoundException("الجمعية غير موجودة");
    return { ...membership.organization, role: membership.role };
  }

  async create(userId: string, dto: CreateOrganizationDto) {
    const organization = await this.prisma.organization.create({
      data: {
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        location: dto.location?.trim() || null,
        logo: dto.logo ?? null,
        theme: themeInput(dto.theme),
        members: { create: { userId, role: OrganizationRole.OWNER } },
      },
    });
    return this.get(organization.id, userId);
  }

  async update(id: string, userId: string, dto: UpdateOrganizationDto) {
    await this.prisma.organization.update({
      where: { id },
      data: {
        name: dto.name?.trim(),
        description:
          dto.description === undefined
            ? undefined
            : dto.description.trim() || null,
        location:
          dto.location === undefined ? undefined : dto.location.trim() || null,
        logo: dto.logo,
        theme: themeInput(dto.theme),
      },
    });
    return this.get(id, userId);
  }

  /**
   * Refused while competitions exist: deleting an organization must never be
   * the way a season of results disappears.
   */
  async remove(id: string) {
    const competitions = await this.prisma.competition.count({
      where: { organizationId: id },
    });
    if (competitions > 0) {
      throw new BadRequestException(
        "لا يمكن حذف جمعية لها مسابقات. احذف مسابقاتها أولًا",
      );
    }
    await this.prisma.organization.delete({ where: { id } });
    return { deleted: true };
  }
}
