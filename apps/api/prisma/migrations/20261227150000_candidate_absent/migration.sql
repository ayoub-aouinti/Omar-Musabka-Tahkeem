-- A candidate who did not show up is marked absent: no judging until reopened.
ALTER TABLE "candidates" ADD COLUMN "absent" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "candidates" ADD COLUMN "absentAt" TIMESTAMP(3);
