import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import type {
  CandidateListItem,
  JudgeContext,
  OpenSessionResponse,
  SubmitBody,
  SubmitResponse,
} from "./types";

export const judgeContextKey = ["judge", "context"] as const;
export const judgeCandidatesKey = ["judge", "candidates"] as const;
export const judgeSessionKey = (candidateId: string) =>
  ["judge", "session", candidateId] as const;

/** The competition and organization the judge's card opens onto. */
export function useJudgeContext(): UseQueryResult<JudgeContext> {
  const { user } = useAuth();
  return useQuery({
    queryKey: judgeContextKey,
    enabled: Boolean(user?.judgeId),
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data } = await api.get<JudgeContext>("/judging/context");
      return data;
    },
  });
}

/** The judge's assigned candidates; the token already names the competition. */
export function useMyCandidates(): UseQueryResult<CandidateListItem[]> {
  const { user } = useAuth();
  return useQuery({
    queryKey: judgeCandidatesKey,
    enabled: Boolean(user?.judgeId),
    queryFn: async () => {
      const { data } = await api.get<CandidateListItem[]>(
        "/judging/my-candidates",
      );
      return data;
    },
  });
}

export function useOpenSession(
  candidateId: string,
): UseQueryResult<OpenSessionResponse> {
  return useQuery({
    queryKey: judgeSessionKey(candidateId),
    enabled: Boolean(candidateId),
    staleTime: 0,
    // Local tallies live in component state; a focus refetch must not race them.
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const { data } = await api.post<OpenSessionResponse>(
        `/judging/sessions/${candidateId}/open`,
      );
      return data;
    },
  });
}

/** Report a no-show. Only the organiser can undo it. */
export function useMarkAbsent() {
  const qc = useQueryClient();
  return useMutation<unknown, unknown, string>({
    mutationFn: async (candidateId) => {
      await api.post(`/judging/sessions/${candidateId}/absent`);
    },
    onSuccess: (_data, candidateId) => {
      void qc.invalidateQueries({ queryKey: judgeCandidatesKey });
      qc.removeQueries({ queryKey: judgeSessionKey(candidateId) });
    },
  });
}

export function useSubmitSession(candidateId: string) {
  const qc = useQueryClient();
  return useMutation<SubmitResponse, unknown, SubmitBody>({
    mutationFn: async (body) => {
      const { data } = await api.post<SubmitResponse>("/judging/submit", body);
      return data;
    },
    onSuccess: () => {
      // Both the session and the candidate list carry the new status/score.
      void qc.invalidateQueries({ queryKey: judgeSessionKey(candidateId) });
      void qc.invalidateQueries({ queryKey: judgeCandidatesKey });
    },
  });
}
