import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, apiErrorMessage, clearToken, getToken, setToken } from "./api";
import type { AuthUser, LoginResponse } from "../types";

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  /** Organiser sign-in. */
  login: (email: string, password: string) => Promise<AuthUser>;
  register: (input: {
    name: string;
    email: string;
    password: string;
  }) => Promise<AuthUser>;
  /** Judge sign-in with the typed رمز التحقّق from their card. */
  loginWithCode: (code: string) => Promise<AuthUser>;
  /** Judge sign-in with the content of a scanned QR (token or link). */
  loginWithQr: (scanned: string) => Promise<AuthUser>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** The token's own expiry — a judge's session ends with their card. */
function tokenExpiry(token: string | null): string | undefined {
  try {
    const payload = token?.split(".")[1];
    if (!payload) return undefined;
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    const exp = (JSON.parse(json) as { exp?: number }).exp;
    return exp ? new Date(exp * 1000).toISOString() : undefined;
  } catch {
    return undefined;
  }
}

/** `/auth/me` returns the raw JWT payload (`sub`), sign-in returns `id`. */
function normalise(
  raw: Partial<AuthUser> & { sub?: string },
  token: string | null,
): AuthUser {
  return {
    id: raw.id ?? raw.sub ?? "",
    name: raw.name ?? "",
    role: raw.role ?? "JUDGE",
    judgeId: raw.judgeId,
    competitionId: raw.competitionId,
    expiresAt: raw.competitionId
      ? (raw.expiresAt ?? tokenExpiry(token))
      : undefined,
  };
}

/** Where a signed-in principal belongs. */
export function homePathFor(user: AuthUser): string {
  return user.role === "ADMIN" ? "/" : "/judge";
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Restore the session on boot: a stored token means we try `/auth/me`.
  useEffect(() => {
    let cancelled = false;
    const token = getToken();
    if (!token) {
      setIsLoading(false);
      return;
    }
    api
      .get<AuthUser & { sub?: string }>("/auth/me")
      .then((res) => {
        if (!cancelled) setUser(normalise(res.data, token));
      })
      .catch(() => {
        clearToken();
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const signIn = useCallback(
    async (path: string, body: unknown, fallback: string) => {
      try {
        const res = await api.post<LoginResponse>(path, body);
        // A different principal must never see the previous one's cached data.
        queryClient.clear();
        setToken(res.data.accessToken);
        const next = normalise(res.data.user, res.data.accessToken);
        setUser(next);
        return next;
      } catch (error) {
        throw new Error(apiErrorMessage(error, fallback));
      }
    },
    [queryClient],
  );

  const login = useCallback(
    (email: string, password: string) =>
      signIn("/auth/login", { email, password }, "فشل تسجيل الدخول"),
    [signIn],
  );

  const register = useCallback(
    (input: { name: string; email: string; password: string }) =>
      signIn("/auth/register", input, "تعذّر إنشاء الحساب"),
    [signIn],
  );

  const loginWithCode = useCallback(
    (code: string) => signIn("/auth/code", { code }, "رمز التحقّق غير صالح"),
    [signIn],
  );

  const loginWithQr = useCallback(
    (scanned: string) =>
      signIn("/auth/qr", { token: scanned }, "رمز الدخول غير صالح"),
    [signIn],
  );

  const logout = useCallback(() => {
    clearToken();
    queryClient.clear();
    setUser(null);
    window.location.assign("/login");
  }, [queryClient]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      login,
      register,
      loginWithCode,
      loginWithQr,
      logout,
    }),
    [user, isLoading, login, register, loginWithCode, loginWithQr, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
