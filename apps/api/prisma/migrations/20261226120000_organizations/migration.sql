-- Multi-association support (Tanafos).
--
-- Every competition and judge now belongs to an organization, and users reach
-- them through a membership. Existing data is preserved: when the database
-- already holds competitions, judges or admins, they are gathered under one
-- default organization (the عمر بن الخطاب branch the platform started with)
-- and every existing admin becomes one of its owners.

CREATE TYPE "OrganizationRole" AS ENUM ('OWNER', 'ADMIN');

CREATE TABLE "organizations" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "location" TEXT,
    "logo" TEXT,
    "theme" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "organizations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "organization_members" (
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "OrganizationRole" NOT NULL DEFAULT 'ADMIN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organization_members_pkey" PRIMARY KEY ("organizationId","userId")
);

CREATE INDEX "organization_members_userId_idx" ON "organization_members"("userId");

ALTER TABLE "organization_members" ADD CONSTRAINT "organization_members_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "organization_members" ADD CONSTRAINT "organization_members_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Nullable first, so existing rows can be backfilled before the constraint.
ALTER TABLE "competitions" ADD COLUMN "organizationId" TEXT;
ALTER TABLE "judges" ADD COLUMN "organizationId" TEXT;

-- The default organization, only when there is something to attach to it.
INSERT INTO "organizations" ("id", "name", "location", "logo", "theme", "updatedAt")
SELECT
  'org_omar_ibn_alkhattab',
  'جمعية عمر بن الخطاب',
  'دار شعبان الفهري',
  'data:image/webp;base64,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',
  '{"primary":"#006b33","accent":"#b8892b","headingFont":"amiri","bodyFont":"amiri","radius":"soft"}'::jsonb,
  CURRENT_TIMESTAMP
WHERE EXISTS (SELECT 1 FROM "competitions")
   OR EXISTS (SELECT 1 FROM "judges")
   OR EXISTS (SELECT 1 FROM "users" WHERE "role" = 'ADMIN');

UPDATE "competitions" SET "organizationId" = 'org_omar_ibn_alkhattab';
UPDATE "judges" SET "organizationId" = 'org_omar_ibn_alkhattab';

INSERT INTO "organization_members" ("organizationId", "userId", "role")
SELECT 'org_omar_ibn_alkhattab', "id", 'OWNER'
FROM "users"
WHERE "role" = 'ADMIN'
  AND EXISTS (SELECT 1 FROM "organizations" WHERE "id" = 'org_omar_ibn_alkhattab');

ALTER TABLE "competitions" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "judges" ALTER COLUMN "organizationId" SET NOT NULL;

CREATE INDEX "competitions_organizationId_idx" ON "competitions"("organizationId");
CREATE INDEX "judges_organizationId_idx" ON "judges"("organizationId");

ALTER TABLE "competitions" ADD CONSTRAINT "competitions_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "judges" ADD CONSTRAINT "judges_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
