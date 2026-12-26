import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { useAuth } from "./auth";
import type { Organization } from "../types";

/**
 * The association the organiser is currently working in. Competitions, judges
 * and every page of the back-office are scoped to it; the choice is persisted
 * so a refresh keeps the organiser where they were.
 */
const STORAGE_KEY = "tanafos.organization";

export const organizationsKey = ["organizations"] as const;

interface OrgContextValue {
  organizations: Organization[];
  isLoading: boolean;
  isError: boolean;
  /** The selected organization, once the list has loaded. */
  current: Organization | null;
  currentId: string | null;
  select: (id: string | null) => void;
}

const OrgContext = createContext<OrgContextValue | null>(null);

export function OrgProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const isOrganiser = user?.role === "ADMIN";

  const query = useQuery({
    queryKey: organizationsKey,
    enabled: isOrganiser,
    queryFn: async () => {
      const res = await api.get<Organization[]>("/organizations");
      return res.data;
    },
  });

  const [storedId, setStoredId] = useState<string | null>(() =>
    localStorage.getItem(STORAGE_KEY),
  );

  const select = useCallback((id: string | null) => {
    setStoredId(id);
    if (id) localStorage.setItem(STORAGE_KEY, id);
    else localStorage.removeItem(STORAGE_KEY);
  }, []);

  const organizations = useMemo(() => query.data ?? [], [query.data]);

  // Fall back to the only organization, or drop a stale choice (another
  // account's, or one that was deleted).
  useEffect(() => {
    if (!query.data) return;
    const known = query.data.some((o) => o.id === storedId);
    if (known) return;
    if (query.data.length === 1) select(query.data[0].id);
    else if (storedId) select(null);
  }, [query.data, storedId, select]);

  const current = useMemo(
    () => organizations.find((o) => o.id === storedId) ?? null,
    [organizations, storedId],
  );

  const value = useMemo<OrgContextValue>(
    () => ({
      organizations,
      isLoading: isOrganiser && query.isLoading,
      isError: query.isError,
      current,
      currentId: current?.id ?? null,
      select,
    }),
    [organizations, isOrganiser, query.isLoading, query.isError, current, select],
  );

  return <OrgContext.Provider value={value}>{children}</OrgContext.Provider>;
}

export function useOrg(): OrgContextValue {
  const ctx = useContext(OrgContext);
  if (!ctx) throw new Error("useOrg must be used within an OrgProvider");
  return ctx;
}
