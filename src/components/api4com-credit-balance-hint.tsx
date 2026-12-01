"use client";

import clsx from "clsx";
import { useCallback, useEffect, useState } from "react";
import { useApi4comSession } from "@/components/api4com-call-provider";
import { formatApi4comCreditBalanceDisplay } from "@/lib/api4com/credit-balance-format";

const REFRESH_MS = 5 * 60 * 1000;

type BalanceState = {
  label: string | null;
  title: string | null;
};

export function Api4comCreditBalanceHint({ className }: { className?: string }) {
  const session = useApi4comSession();
  const [state, setState] = useState<BalanceState>({ label: null, title: null });

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/api4com/credits/balance");
      if (!res.ok) return;
      const data = (await res.json()) as { ok?: boolean; balance?: string | null; message?: string | null };
      if (!data.ok || !data.balance) {
        setState({ label: null, title: null });
        return;
      }
      setState({
        label: formatApi4comCreditBalanceDisplay(data.balance),
        title: data.message?.trim() || `Saldo API4COM: ${formatApi4comCreditBalanceDisplay(data.balance)}`
      });
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (!session?.canDial) {
      setState({ label: null, title: null });
      return;
    }
    void load();
    const id = window.setInterval(() => void load(), REFRESH_MS);
    return () => window.clearInterval(id);
  }, [session?.canDial, load]);

  if (!session?.canDial || !state.label) return null;

  return (
    <span className={clsx("api4com-credit-balance-hint", className)} title={state.title ?? undefined}>
      {state.label}
    </span>
  );
}
