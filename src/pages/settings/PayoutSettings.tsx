import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Smartphone } from "lucide-react";
import { useState } from "react";
import { useAuth } from "../../auth/AuthContext";
import { CodeField, ErrorBanner, PasswordField, PhoneField, SuccessBanner } from "../../components/Form";
import { LoadError, Loading } from "../../components/JobParts";
import { Dual, Stacked } from "../../components/Text";
import { api } from "../../lib/api";
import { type PayoutPhone, usePayoutPhone, usePayoutPhoneKey } from "../../lib/billing";
import { formatPhone, isValidPhone, normalizePhone } from "../../lib/phone";
import { SaveButton, SettingsCard } from "./SettingsLayout";

/**
 * Where a worker's pay goes when customers pay through INDEGE. A new number needs the password and
 * a code sent to it, because whoever controls this setting controls where the money goes.
 */
export function PayoutSettings() {
  const { state } = useAuth();
  const payout = usePayoutPhone();
  const queryClient = useQueryClient();
  const key = usePayoutPhoneKey();
  const [changing, setChanging] = useState(false);
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [touched, setTouched] = useState(false);
  const [saved, setSaved] = useState(false);

  const update = (next: PayoutPhone) => queryClient.setQueryData(key, next);
  const request = useMutation({
    mutationFn: (body: { phone: string; password: string }) =>
      api<{ payoutPhone: PayoutPhone }>("/pay/payout-phone", "PUT", body),
    onMutate: () => setSaved(false),
    onSuccess: ({ payoutPhone }) => {
      update(payoutPhone);
      setPassword("");
      if (!payoutPhone.pendingPhone) {
        setChanging(false);
        setSaved(true);
      }
    },
  });
  const confirm = useMutation({
    mutationFn: (value: string) => api<{ payoutPhone: PayoutPhone }>("/pay/payout-phone/verify", "POST", { code: value }),
    onSuccess: ({ payoutPhone }) => {
      update(payoutPhone);
      setCode("");
      setChanging(false);
      setSaved(true);
    },
  });
  const cancel = useMutation({
    mutationFn: () => api<{ payoutPhone: PayoutPhone }>("/pay/payout-phone/pending", "DELETE"),
    onSuccess: ({ payoutPhone }) => update(payoutPhone),
  });

  if (payout.isPending) return <Loading />;
  if (payout.isError) return <LoadError error={payout.error} onRetry={() => void payout.refetch()} />;
  const data = payout.data;

  return (
    <SettingsCard title="payoutTitle" intro="payoutIntro">
      <div className="space-y-5">
        {saved && <SuccessBanner k="payoutSaved" />}
        <div className="flex items-center gap-3 rounded-xl bg-surface p-4">
          <Smartphone className="size-6 shrink-0 text-primary" aria-hidden="true" />
          <div>
            <p className="font-display text-lg font-extrabold">{formatPhone(data.phone)}</p>
            <p className="text-xs font-semibold text-muted">
              <Dual k={data.isAccountPhone ? "payoutAccountNumber" : "payoutOtherNumber"} rwClassName="font-normal" />
            </p>
          </div>
        </div>

        {data.pendingPhone ? (
          <form
            noValidate
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (/^\d{6}$/.test(code)) confirm.mutate(code);
            }}
          >
            <p className="text-sm text-muted">
              <Stacked k="payoutCodeSent" /> <strong className="font-display text-ink">{formatPhone(data.pendingPhone)}</strong>
            </p>
            <ErrorBanner error={confirm.error ?? cancel.error} />
            <CodeField autoFocus value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} />
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => cancel.mutate()}
                disabled={cancel.isPending}
                className="min-h-11 rounded-xl px-4 text-sm font-bold ring-1 ring-line disabled:opacity-60"
              >
                <Dual k="cancel" rwClassName="font-medium text-muted" />
              </button>
              <SaveButton label="payoutConfirm" busy={confirm.isPending} />
            </div>
          </form>
        ) : changing ? (
          <form
            noValidate
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              setTouched(true);
              if (isValidPhone(phone) && password) request.mutate({ phone: normalizePhone(phone), password });
            }}
          >
            <Stacked k="payoutChangeText" className="block text-sm text-muted" />
            <ErrorBanner error={request.error} />
            <PhoneField
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              error={touched && !isValidPhone(phone) ? ({ type: "validate", message: "errPhone" } as never) : undefined}
            />
            <PasswordField
              label="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              error={touched && !password ? ({ type: "required", message: "errPasswordRequired" } as never) : undefined}
            />
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setChanging(false)}
                className="min-h-11 rounded-xl px-4 text-sm font-bold ring-1 ring-line"
              >
                <Dual k="cancel" rwClassName="font-medium text-muted" />
              </button>
              <SaveButton label="payoutSendCode" busy={request.isPending} />
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap justify-end gap-2">
            {!data.isAccountPhone && state.user && (
              <button
                type="button"
                onClick={() => {
                  setPhone(state.user!.phone);
                  setChanging(true);
                }}
                className="min-h-11 rounded-xl px-4 text-sm font-bold ring-1 ring-line"
              >
                <Dual k="payoutUseAccount" rwClassName="font-medium text-muted" />
              </button>
            )}
            <SaveButton
              label="payoutChange"
              busy={false}
              type="button"
              onClick={() => {
                setPhone("");
                setTouched(false);
                setSaved(false);
                setChanging(true);
              }}
            />
          </div>
        )}
      </div>
    </SettingsCard>
  );
}
