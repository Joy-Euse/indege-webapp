import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../auth/AuthContext";
import { api } from "./api";
import { retryServerErrors } from "./useJobs";

/** How money comes in through INDEGE. Cash never does. */
export type PaymentChannel = "MOBILE_MONEY" | "CARD";

export interface Payment {
  id: string;
  purpose: "SIGNUP_FEE" | "JOB_WAGE";
  channel: PaymentChannel;
  amountRwf: number;
  status: "PENDING" | "SUCCEEDED" | "FAILED";
  jobId: string | null;
  payerPhone: string | null;
  /** Only while a card payment is waiting, so the payer can go back to it. */
  checkoutUrl: string | null;
  failureReason: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface SignupStatus {
  feeRwf: number;
  due: boolean;
  paidAt: string | null;
  payment: Payment | null;
}

export interface PayoutPhone {
  phone: string;
  isAccountPhone: boolean;
  pendingPhone: string | null;
}

/** How often a waiting payment is checked. Mobile money approvals usually take a few seconds. */
const POLL_MS = 3_000;

function useBillingKey(): readonly unknown[] {
  const { state } = useAuth();
  return ["billing", state.user?.id];
}

export function usePaymentKey(id: string): readonly unknown[] {
  return [...useBillingKey(), "payment", id];
}

/** One of my payments, checked again every few seconds while it waits for approval. */
export function usePayment(id: string | null) {
  return useQuery({
    queryKey: usePaymentKey(id ?? ""),
    queryFn: async () => (await api<{ payment: Payment }>(`/pay/payments/${id}`)).payment,
    enabled: id !== null,
    retry: retryServerErrors,
    refetchInterval: (query) => (query.state.data?.status === "PENDING" ? POLL_MS : false),
  });
}

export function useSignupFee() {
  return useQuery({
    queryKey: ["billing", "signup-fee"],
    queryFn: async () => (await api<{ feeRwf: number }>("/pay/signup-fee")).feeRwf,
    staleTime: 60 * 60_000,
    retry: retryServerErrors,
  });
}

export function useSignupStatus() {
  return useQuery({
    queryKey: [...useBillingKey(), "signup"],
    queryFn: () => api<SignupStatus>("/pay/signup"),
    retry: retryServerErrors,
  });
}

/** The latest attempt at paying this job through INDEGE. */
export function useJobPayment(jobId: string, enabled: boolean) {
  return useQuery({
    queryKey: [...useBillingKey(), "job", jobId],
    queryFn: async () => (await api<{ payment: Payment | null }>(`/pay/jobs/${jobId}`)).payment,
    enabled,
    retry: retryServerErrors,
  });
}

export function usePayoutPhoneKey(): readonly unknown[] {
  return [...useBillingKey(), "payout-phone"];
}

export function usePayoutPhone() {
  return useQuery({
    queryKey: usePayoutPhoneKey(),
    queryFn: async () => (await api<{ payoutPhone: PayoutPhone }>("/pay/payout-phone")).payoutPhone,
    retry: retryServerErrors,
  });
}
