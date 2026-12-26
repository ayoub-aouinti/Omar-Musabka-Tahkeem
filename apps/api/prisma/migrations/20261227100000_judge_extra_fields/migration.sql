-- Free-form fields on a judge (phone, speciality, …): [{ "label": "...", "value": "..." }]
ALTER TABLE "judges" ADD COLUMN "extraFields" JSONB NOT NULL DEFAULT '[]';
