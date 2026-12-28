import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export type User = { email: string; name: string; picture: string | null };
export type CategoryInput = { name: string; icon: string; color: string };
export type Category = CategoryInput & { id: number };
/** An envelope of money inside a category, such as weekly cooking under food. */
export type Pocket = { id: number; name: string; category: Category };
export type TransactionInput = { date: string; pocket_id: number; amount: number; note: string };
export type Transaction = TransactionInput & { id: number };
export type BudgetItem = { pocket_id: number; budgeted: boolean; budget: number; spent: number };
export type MonthData = {
  month: string;
  income: number;
  total_budget: number;
  total_spent: number;
  savings: number;
  finished: boolean;
  items: BudgetItem[];
  transactions: Transaction[];
};
export type TrendPoint = {
  month: string;
  income: number;
  budget: number;
  spent: number;
  savings: number;
};
export type Recommendation = {
  target_month: string;
  months_used: string[];
  in_progress: boolean;
  items: {
    pocket_id: number;
    budget: number;
    suggested: number;
    action: "increase" | "decrease" | "keep";
    reason: string;
  }[];
  income: number;
  total_suggested: number;
  projected_savings: number;
  savings_target: number;
  savings_gap: number;
};

export type Milestone = { name: string; amount: number };
export type DepositInput = { date: string; amount: number; note: string };
export type Deposit = DepositInput & { id: number };
export type GoalInput = {
  name: string;
  target: number;
  target_date: string | null;
  milestones: Milestone[];
};
export type Goal = GoalInput & { id: number; saved: number; deposits: Deposit[] };

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T = void>(path: string, method = "GET", body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Tidak bisa terhubung ke server. Cek koneksi internet.");
  }
  if (!response.ok) {
    const detail = await response.json().then(
      (data) => data.detail,
      () => null,
    );
    throw new ApiError(
      response.status,
      typeof detail === "string"
        ? detail
        : response.status === 422
          ? "Isian belum valid. Periksa lagi."
          : "Terjadi kesalahan di server. Coba lagi.",
    );
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

export const useMe = () =>
  useQuery({
    queryKey: ["me"],
    queryFn: () =>
      api<User>("/auth/me").catch((error: ApiError) => {
        if (error.status === 401) return null;
        throw error;
      }),
    staleTime: Infinity,
  });

export const useCategories = () =>
  useQuery({ queryKey: ["categories"], queryFn: () => api<Category[]>("/categories") });

export const usePockets = () =>
  useQuery({
    queryKey: ["pockets"],
    queryFn: () => api<{ id: number; name: string; category_id: number }[]>("/pockets"),
  });

export const useGoals = () =>
  useQuery({ queryKey: ["goals"], queryFn: () => api<Goal[]>("/goals") });

export const useMonth = (month: string) =>
  useQuery({
    queryKey: ["month", month],
    queryFn: () => api<MonthData>(`/months/${month}`),
    placeholderData: keepPreviousData,
  });

export const useAnalytics = (month: string) =>
  useQuery({
    queryKey: ["analytics", month],
    queryFn: () =>
      api<{ trend: TrendPoint[]; recommendation: Recommendation }>(`/months/${month}/analytics`),
    placeholderData: keepPreviousData,
  });

/** Runs a write, then refreshes everything on screen, since totals depend on each other. */
export function useSave<Input>(write: (input: Input) => Promise<unknown>, onDone?: () => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: write,
    onSuccess: async () => {
      await client.invalidateQueries({ predicate: (query) => query.queryKey[0] !== "me" });
      onDone?.();
    },
  });
}
