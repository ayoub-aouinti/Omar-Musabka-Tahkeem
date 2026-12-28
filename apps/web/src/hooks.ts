import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryOptions,
} from "@tanstack/react-query";
import { api } from "./lib/api";
import { organizationsKey, useOrg } from "./lib/orgContext";
import type {
  AccessGrant,
  AccessSessionWithJudge,
  AssignJudgeResult,
  BankQuestion,
  CandidateCreate,
  CandidateDetail,
  CandidateJudge,
  CandidateList,
  CandidateQuestion,
  CandidateReport,
  CandidateUpdate,
  CategoryGenerateResult,
  CategoryUpsert,
  CompetitionCreate,
  CompetitionDetail,
  CompetitionSummary,
  Judge,
  JudgeCreate,
  JudgeStats,
  JudgeUpdate,
  Organization,
  OrganizationInput,
  QuestionBankResult,
  QuestionCreate,
  QuestionPassage,
  QuestionUpdate,
  QuranScopeResult,
  QuranVerse,
  ResultRow,
  ScoringConfig,
  ScoringUpdate,
  Surah,
} from "./types";

/** Central query-key factory so invalidation stays consistent. */
export const qk = {
  competitions: ["competitions"] as const,
  competition: (id: string) => ["competitions", id] as const,
  scoring: (id: string) => ["competitions", id, "scoring"] as const,
  categories: (id: string) => ["competitions", id, "categories"] as const,
  candidates: (params: CandidateFilters) => ["candidates", params] as const,
  candidate: (id: string) => ["candidates", id] as const,
  surahs: ["quran", "surahs"] as const,
  scope: (raw: string) => ["quran", "scope", raw] as const,
  judges: (search: string) => ["judges", search] as const,
  judgeStats: (competitionId: string) => ["judges", "stats", competitionId] as const,
  judgeAccess: (competitionId: string) =>
    ["judges", "access", competitionId] as const,
  candidateQuestions: (candidateId: string) =>
    ["questions", "candidate", candidateId] as const,
  questionBank: (params: QuestionBankFilters) =>
    ["questions", "bank", params] as const,
  questionPassage: (id: string) => ["questions", id, "passage"] as const,
  verses: (start: number, end: number) =>
    ["quran", "verses", start, end] as const,
  candidateJudges: (candidateId: string) =>
    ["candidates", candidateId, "judges"] as const,
  categoryJudges: (competitionId: string, categoryId: string) =>
    ["competitions", competitionId, "categories", categoryId, "judges"] as const,
  results: (competitionId: string, categoryId: string) =>
    ["results", competitionId, categoryId] as const,
  candidateReport: (candidateId: string) =>
    ["results", "candidate", candidateId] as const,
};

/* -------------------------------------------------------------------------- */
/*                                Competitions                                */
/* -------------------------------------------------------------------------- */

/** The current organization's competitions. */
export function useCompetitions() {
  const { currentId } = useOrg();
  return useQuery({
    queryKey: [...qk.competitions, "org", currentId ?? ""],
    enabled: Boolean(currentId),
    queryFn: async () => {
      const res = await api.get<CompetitionSummary[]>("/competitions", {
        params: { organizationId: currentId },
      });
      return res.data;
    },
  });
}

export function useCompetition(id: string | undefined) {
  return useQuery({
    queryKey: qk.competition(id ?? ""),
    enabled: Boolean(id),
    queryFn: async () => {
      const res = await api.get<CompetitionDetail>(`/competitions/${id}`);
      return res.data;
    },
  });
}

export function useCreateCompetition() {
  const qc = useQueryClient();
  const { currentId } = useOrg();
  return useMutation({
    mutationFn: async (payload: CompetitionCreate) => {
      const res = await api.post<CompetitionSummary>("/competitions", {
        ...payload,
        organizationId: currentId,
      });
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.competitions });
      void qc.invalidateQueries({ queryKey: organizationsKey });
    },
  });
}

export function useDeleteCompetition() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/competitions/${id}`);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.competitions });
    },
  });
}

/* -------------------------------------------------------------------------- */
/*                                  Scoring                                    */
/* -------------------------------------------------------------------------- */

export function useScoring(competitionId: string | undefined) {
  return useQuery({
    queryKey: qk.scoring(competitionId ?? ""),
    enabled: Boolean(competitionId),
    queryFn: async () => {
      const res = await api.get<ScoringConfig>(
        `/competitions/${competitionId}/scoring`,
      );
      return res.data;
    },
  });
}

export function useUpdateScoring(competitionId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: ScoringUpdate) => {
      const res = await api.put<ScoringConfig>(
        `/competitions/${competitionId}/scoring`,
        payload,
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.scoring(competitionId) });
      void qc.invalidateQueries({ queryKey: qk.competition(competitionId) });
    },
  });
}

/**
 * Saves only the فتح auto-cancel threshold. Unlike `useUpdateScoring`, this
 * is never locked by submitted results — it can't rewrite an already-graded
 * question, only affect ones not yet submitted.
 */
export function useUpdateAutoCancel(competitionId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (autoCancelFathThreshold: number | null) => {
      const res = await api.put<ScoringConfig>(
        `/competitions/${competitionId}/scoring/auto-cancel`,
        { autoCancelFathThreshold },
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.scoring(competitionId) });
      void qc.invalidateQueries({ queryKey: qk.competition(competitionId) });
    },
  });
}

/* -------------------------------------------------------------------------- */
/*                                 Categories                                  */
/* -------------------------------------------------------------------------- */

export function useUpsertCategory(competitionId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CategoryUpsert) => {
      const res = await api.put(
        `/competitions/${competitionId}/categories`,
        payload,
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.competition(competitionId) });
      void qc.invalidateQueries({ queryKey: qk.categories(competitionId) });
    },
  });
}

export function useGenerateCategoryQuestions() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      categoryId,
      regenerate,
    }: {
      categoryId: string;
      regenerate: boolean;
    }) => {
      const res = await api.post<CategoryGenerateResult>(
        `/questions/category/${categoryId}/generate`,
        { regenerate },
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["candidates"] });
    },
  });
}

/* -------------------------------------------------------------------------- */
/*                                 Candidates                                  */
/* -------------------------------------------------------------------------- */

export interface CandidateFilters {
  competitionId?: string;
  categoryId?: string;
  gender?: string;
  search?: string;
  take: number;
  skip: number;
}

export function useCandidates(filters: CandidateFilters, enabled = true) {
  return useQuery({
    queryKey: qk.candidates(filters),
    enabled,
    queryFn: async () => {
      const params: Record<string, string | number> = {
        take: filters.take,
        skip: filters.skip,
      };
      if (filters.competitionId) params.competitionId = filters.competitionId;
      if (filters.categoryId) params.categoryId = filters.categoryId;
      if (filters.gender) params.gender = filters.gender;
      if (filters.search) params.search = filters.search;
      const res = await api.get<CandidateList>("/candidates", { params });
      return res.data;
    },
  });
}

export function useCandidate(id: string | undefined) {
  return useQuery({
    queryKey: qk.candidate(id ?? ""),
    enabled: Boolean(id),
    queryFn: async () => {
      const res = await api.get<CandidateDetail>(`/candidates/${id}`);
      return res.data;
    },
  });
}

export function useCreateCandidate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CandidateCreate) => {
      const res = await api.post<CandidateDetail>("/candidates", payload);
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["candidates"] });
    },
  });
}

export function useUpdateCandidate(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: CandidateUpdate) => {
      const res = await api.patch<CandidateDetail>(`/candidates/${id}`, payload);
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["candidates"] });
      void qc.invalidateQueries({ queryKey: qk.candidate(id) });
    },
  });
}

/** Mark a candidate absent (drops their unfinished sessions) or reopen them. */
export function useSetAbsence() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, absent }: { id: string; absent: boolean }) => {
      const res = await api.put<{ id: string; absent: boolean }>(
        `/judging/absence/${id}`,
        { absent },
      );
      return res.data;
    },
    onSuccess: (_data, { id }) => {
      void qc.invalidateQueries({ queryKey: ["candidates"] });
      void qc.invalidateQueries({ queryKey: qk.candidate(id) });
    },
  });
}

export function useDeleteCandidate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/candidates/${id}`);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["candidates"] });
    },
  });
}

export function useGenerateCandidateQuestions() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      candidateId,
      regenerate,
    }: {
      candidateId: string;
      regenerate: boolean;
    }) => {
      const res = await api.post<CandidateQuestion[]>(
        `/questions/candidate/${candidateId}/generate`,
        { regenerate },
      );
      return res.data;
    },
    onSuccess: (_data, variables) => {
      void qc.invalidateQueries({
        queryKey: qk.candidate(variables.candidateId),
      });
      void qc.invalidateQueries({
        queryKey: qk.candidateQuestions(variables.candidateId),
      });
    },
  });
}

/* -------------------------------------------------------------------------- */
/*                                   Quran                                     */
/* -------------------------------------------------------------------------- */

export function useSurahs() {
  return useQuery({
    queryKey: qk.surahs,
    staleTime: Infinity,
    queryFn: async () => {
      const res = await api.get<Surah[]>("/quran/surahs");
      return res.data;
    },
  });
}

/** Live scope resolution — pass an already-debounced raw string. */
export function useScopePreview(
  raw: string,
  options?: Partial<UseQueryOptions<QuranScopeResult>>,
) {
  return useQuery({
    queryKey: qk.scope(raw),
    enabled: raw.trim().length > 0,
    retry: false,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const res = await api.get<QuranScopeResult>("/quran/scope", {
        params: { raw },
      });
      return res.data;
    },
    ...options,
  });
}

/** Resolve an inclusive verse slice, e.g. to map a surah+ayah to a verse id. */
export function useQuranVerses(
  start: number | undefined,
  end: number | undefined,
) {
  return useQuery({
    queryKey: qk.verses(start ?? 0, end ?? 0),
    enabled: Boolean(start && end),
    staleTime: Infinity,
    queryFn: async () => {
      const res = await api.get<QuranVerse[]>("/quran/verses", {
        params: { start, end },
      });
      return res.data;
    },
  });
}

/* -------------------------------------------------------------------------- */
/*                               Question bank                                */
/* -------------------------------------------------------------------------- */

export interface QuestionBankFilters {
  competitionId?: string;
  categoryId?: string;
  candidateId?: string;
  difficulty?: string;
  source?: string;
  take: number;
  skip: number;
}

export function useQuestionBank(filters: QuestionBankFilters, enabled = true) {
  return useQuery({
    queryKey: qk.questionBank(filters),
    enabled,
    queryFn: async () => {
      const params: Record<string, string | number> = {
        take: filters.take,
        skip: filters.skip,
      };
      if (filters.competitionId) params.competitionId = filters.competitionId;
      if (filters.categoryId) params.categoryId = filters.categoryId;
      if (filters.candidateId) params.candidateId = filters.candidateId;
      if (filters.difficulty) params.difficulty = filters.difficulty;
      if (filters.source) params.source = filters.source;
      const res = await api.get<QuestionBankResult>("/questions/bank", {
        params,
      });
      return res.data;
    },
  });
}

export function useQuestionPassage(id: string | undefined) {
  return useQuery({
    queryKey: qk.questionPassage(id ?? ""),
    enabled: Boolean(id),
    queryFn: async () => {
      const res = await api.get<QuestionPassage>(`/questions/${id}/passage`);
      return res.data;
    },
  });
}

export function useCreateQuestion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: QuestionCreate) => {
      const res = await api.post<BankQuestion>("/questions", payload);
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["questions"] });
    },
  });
}

export function useUpdateQuestion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: string;
      payload: QuestionUpdate;
    }) => {
      const res = await api.patch<BankQuestion>(`/questions/${id}`, payload);
      return res.data;
    },
    onSuccess: (_data, variables) => {
      void qc.invalidateQueries({ queryKey: ["questions"] });
      void qc.invalidateQueries({
        queryKey: qk.questionPassage(variables.id),
      });
    },
  });
}

export function useDeleteQuestion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/questions/${id}`);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["questions"] });
    },
  });
}

/* -------------------------------------------------------------------------- */
/*                        Judge ↔ candidate assignment                        */
/* -------------------------------------------------------------------------- */

export function useCandidateJudges(candidateId: string | undefined) {
  return useQuery({
    queryKey: qk.candidateJudges(candidateId ?? ""),
    enabled: Boolean(candidateId),
    queryFn: async () => {
      const res = await api.get<CandidateJudge[]>(
        `/candidates/${candidateId}/judges`,
      );
      return res.data;
    },
  });
}

export function useSetCandidateJudges(candidateId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (judgeIds: string[]) => {
      const res = await api.post<CandidateJudge[]>(
        `/candidates/${candidateId}/judges`,
        { judgeIds },
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: qk.candidateJudges(candidateId),
      });
      void qc.invalidateQueries({ queryKey: ["candidates"] });
    },
  });
}

export function useBulkAssignJudge() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      judgeIds,
      candidateIds,
    }: {
      judgeIds: string[];
      candidateIds: string[];
    }) => {
      const res = await api.post<AssignJudgeResult>(
        "/candidates/assign-judge",
        { judgeIds, candidateIds },
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["candidates"] });
    },
  });
}

/* -------------------------------------------------------------------------- */
/*                      Judge ↔ category (group) assignment                   */
/* -------------------------------------------------------------------------- */

export function useCategoryJudges(
  competitionId: string | undefined,
  categoryId: string | undefined,
) {
  return useQuery({
    queryKey: qk.categoryJudges(competitionId ?? "", categoryId ?? ""),
    enabled: Boolean(competitionId && categoryId),
    queryFn: async () => {
      const res = await api.get<CandidateJudge[]>(
        `/competitions/${competitionId}/categories/${categoryId}/judges`,
      );
      return res.data;
    },
  });
}

export function useSetCategoryJudges(
  competitionId: string,
  categoryId: string,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (judgeIds: string[]) => {
      const res = await api.put<CandidateJudge[]>(
        `/competitions/${competitionId}/categories/${categoryId}/judges`,
        { judgeIds },
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: qk.categoryJudges(competitionId, categoryId),
      });
      void qc.invalidateQueries({ queryKey: ["candidates"] });
    },
  });
}

/* -------------------------------------------------------------------------- */
/*                                   Judges                                    */
/* -------------------------------------------------------------------------- */

/** The current organization's judge panel. */
export function useJudges(search: string) {
  const { currentId } = useOrg();
  return useQuery({
    queryKey: [...qk.judges(search), "org", currentId ?? ""],
    enabled: Boolean(currentId),
    queryFn: async () => {
      const res = await api.get<Judge[]>("/judges", {
        params: { organizationId: currentId, ...(search ? { search } : {}) },
      });
      return res.data;
    },
  });
}

export function useJudgeStats(competitionId: string | undefined) {
  return useQuery({
    queryKey: qk.judgeStats(competitionId ?? ""),
    enabled: Boolean(competitionId),
    queryFn: async () => {
      const res = await api.get<JudgeStats>("/judges/stats", {
        params: { competitionId },
      });
      return res.data;
    },
  });
}

export function useJudgeAccess(competitionId: string | undefined) {
  return useQuery({
    queryKey: qk.judgeAccess(competitionId ?? ""),
    enabled: Boolean(competitionId),
    queryFn: async () => {
      const res = await api.get<AccessSessionWithJudge[]>("/judges/access", {
        params: { competitionId },
      });
      return res.data;
    },
  });
}

export function useCreateJudge() {
  const qc = useQueryClient();
  const { currentId } = useOrg();
  return useMutation({
    mutationFn: async (payload: JudgeCreate) => {
      const res = await api.post<Judge>("/judges", {
        ...payload,
        organizationId: currentId,
      });
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["judges"] });
      void qc.invalidateQueries({ queryKey: organizationsKey });
    },
  });
}

export function useUpdateJudge() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: JudgeUpdate }) => {
      const res = await api.patch<Judge>(`/judges/${id}`, payload);
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["judges"] });
    },
  });
}

export function useDeleteJudge() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/judges/${id}`);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["judges"] });
    },
  });
}

export function useGrantAccess() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      judgeId,
      competitionId,
      hours,
    }: {
      judgeId: string;
      competitionId: string;
      hours: number;
    }) => {
      const res = await api.post<AccessGrant>(`/judges/${judgeId}/access`, {
        competitionId,
        hours,
        // The QR becomes a link back to this very site, so a phone camera
        // opens the judge's interface without installing anything.
        webOrigin: window.location.origin,
      });
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["judges"] });
    },
  });
}

/** A live card, as issued — to view, reprint or download it again. */
export function useAccessCard(accessId: string | undefined) {
  return useQuery({
    queryKey: ["judges", "card", accessId ?? ""],
    enabled: Boolean(accessId),
    // Secrets: never serve a stale copy, never keep it around.
    staleTime: 0,
    gcTime: 0,
    retry: false,
    queryFn: async () => {
      const res = await api.get<AccessGrant>(`/judges/access/${accessId}/card`, {
        params: { webOrigin: window.location.origin },
      });
      return res.data;
    },
  });
}

/** Change a live card's validity to `hours` from now. */
export function useUpdateAccess() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ accessId, hours }: { accessId: string; hours: number }) => {
      const res = await api.patch<AccessGrant>(`/judges/access/${accessId}`, {
        hours,
        webOrigin: window.location.origin,
      });
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["judges"] });
    },
  });
}

export function useRevokeAccess() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (accessId: string) => {
      await api.delete(`/judges/access/${accessId}`);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["judges"] });
    },
  });
}

/* -------------------------------------------------------------------------- */
/*                                  Results                                    */
/* -------------------------------------------------------------------------- */

export function useResults(
  competitionId: string | undefined,
  categoryId: string,
) {
  return useQuery({
    queryKey: qk.results(competitionId ?? "", categoryId),
    enabled: Boolean(competitionId),
    queryFn: async () => {
      const params: Record<string, string> = { competitionId: competitionId! };
      if (categoryId) params.categoryId = categoryId;
      const res = await api.get<ResultRow[]>("/judging/results", { params });
      return res.data;
    },
  });
}

export function useCandidateReport(candidateId: string | undefined) {
  return useQuery({
    queryKey: qk.candidateReport(candidateId ?? ""),
    enabled: Boolean(candidateId),
    queryFn: async () => {
      const res = await api.get<CandidateReport>(
        `/judging/results/${candidateId}`,
      );
      return res.data;
    },
  });
}

/* -------------------------------------------------------------------------- */
/*                               Organizations                                 */
/* -------------------------------------------------------------------------- */

export function useCreateOrganization() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: OrganizationInput & { name: string }) => {
      const res = await api.post<Organization>("/organizations", payload);
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: organizationsKey });
    },
  });
}

export function useUpdateOrganization(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: OrganizationInput) => {
      const res = await api.patch<Organization>(`/organizations/${id}`, payload);
      return res.data;
    },
    onSuccess: (updated) => {
      // Swap the row in place so the new identity paints immediately.
      qc.setQueryData<Organization[]>(organizationsKey, (list) =>
        list?.map((o) => (o.id === updated.id ? updated : o)),
      );
      void qc.invalidateQueries({ queryKey: organizationsKey });
    },
  });
}

export function useDeleteOrganization() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/organizations/${id}`);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: organizationsKey });
    },
  });
}
