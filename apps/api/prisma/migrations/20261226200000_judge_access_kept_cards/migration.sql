-- Keep a judge's card retrievable: the QR token and the typed code, encrypted
-- with a key that lives in the server environment (never in the database), so
-- an organiser can reopen, reprint or download a card after issuing it.
-- Existing cards keep working but cannot be shown again; re-issue them.
ALTER TABLE "judge_access" ADD COLUMN "tokenEnc" TEXT;
ALTER TABLE "judge_access" ADD COLUMN "codeEnc" TEXT;
