-- Errors pinned to a word of the passage: [{ verseId, wordIndex, word, kind }]
ALTER TABLE "question_results" ADD COLUMN "marks" JSONB NOT NULL DEFAULT '[]';
