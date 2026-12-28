import {
  ChartColumn, ChevronLeft, ChevronRight, LogOut, PiggyBank, Plus, ReceiptText, Wallet, WalletCards,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Navigate, NavLink, Route, Routes, useSearchParams } from "react-router-dom";
import { api, useCategories, useMe, usePockets, type Pocket } from "./api";
import { AppearanceButton, useAppearance, type Appearance } from "./appearance";
import { TransactionDialog } from "./dialogs";
import { monthName, shiftMonth, today } from "./format";
import { Login } from "./Login";
import { Analytics } from "./pages/Analytics";
import { Budget } from "./pages/Budget";
import { Savings } from "./pages/Savings";
import { Transactions } from "./pages/Transactions";
import { PageState } from "./ui";

const PAGES = [
  { path: "/", label: "Budget", icon: WalletCards },
  { path: "/transaksi", label: "Transaksi", icon: ReceiptText },
  { path: "/tabungan", label: "Tabungan", icon: PiggyBank },
  { path: "/analitik", label: "Analitik", icon: ChartColumn },
];

export function Brand() {
  return (
    <span className="brand">
      <span className="brand-mark" aria-hidden="true">
        <Wallet size={20} />
      </span>
      Dompet Bulanan
    </span>
  );
}

export function App() {
  const appearance = useAppearance();
  const me = useMe();
  const client = useQueryClient();
  const signedIn = !!me.data;
  // Never leave one account's figures in memory after signing out.
  useEffect(() => {
    if (!signedIn) client.removeQueries({ predicate: (q) => !["me", "google"].includes(String(q.queryKey[0])) });
  }, [signedIn, client]);

  if (me.isPending || (me.isError && !me.data))
    return (
      <main className="content">
        <PageState error={me.error} retry={() => me.refetch()} />
      </main>
    );
  if (!me.data) return <Login appearance={appearance} />;
  return <Shell appearance={appearance} name={me.data.name} />;
}

function Shell(props: { appearance: Appearance; name: string }) {
  const [params, setParams] = useSearchParams();
  const requested = params.get("bulan") ?? "";
  const month = /^20\d{2}-(0[1-9]|1[0-2])$/.test(requested) ? requested : today().slice(0, 7);
  const setMonth = (next: string) => setParams({ bulan: next });
  const [adding, setAdding] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);
  const categories = useCategories();
  const client = useQueryClient();
  const pocketQuery = usePockets();
  const pockets = useMemo<Pocket[]>(
    () =>
      (pocketQuery.data ?? []).flatMap(({ id, name, category_id }) => {
        const category = categories.data?.find((c) => c.id === category_id);
        return category ? [{ id, name, category }] : [];
      }),
    [pocketQuery.data, categories.data],
  );

  const signOut = () => {
    setSignOutFailed(false);
    api("/auth/logout", "POST").then(
      () => client.setQueryData(["me"], null),
      () => setSignOutFailed(true),
    );
  };

  return (
    <div className="shell">
      <aside className="sidebar">
        <Brand />
        <nav aria-label="Halaman">
          {PAGES.map(({ path, label, icon: Icon }) => (
            <NavLink key={path} to={`${path}?bulan=${month}`} end>
              <Icon size={20} aria-hidden="true" />
              {label}
            </NavLink>
          ))}
        </nav>
        <p className="account">{props.name}</p>
      </aside>

      <header className="topbar">
        <div className="month-switch">
          <button
            type="button"
            className="icon-button"
            aria-label="Bulan sebelumnya"
            onClick={() => setMonth(shiftMonth(month, -1))}
          >
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
          <strong aria-live="polite">{monthName(month)}</strong>
          <button
            type="button"
            className="icon-button"
            aria-label="Bulan berikutnya"
            onClick={() => setMonth(shiftMonth(month, 1))}
          >
            <ChevronRight size={20} aria-hidden="true" />
          </button>
        </div>
        <div className="topbar-actions">
          <button
            type="button"
            className="button primary add"
            disabled={!pocketQuery.data}
            onClick={() => setAdding(true)}
          >
            <Plus size={20} aria-hidden="true" />
            <span>Catat pengeluaran</span>
          </button>
          <AppearanceButton appearance={props.appearance} />
          <button
            type="button"
            className="icon-button"
            onClick={signOut}
            aria-label="Keluar"
            title={signOutFailed ? "Gagal keluar, coba lagi" : "Keluar"}
          >
            <LogOut size={20} aria-hidden="true" />
          </button>
        </div>
        {signOutFailed && (
          <p className="error" role="alert">
            Gagal keluar. Coba lagi.
          </p>
        )}
      </header>

      <main className="content">
        {categories.data && pocketQuery.data ? (
          <Routes>
            <Route path="/" element={<Budget month={month} setMonth={setMonth} categories={categories.data} pockets={pockets} />} />
            <Route path="/transaksi" element={<Transactions month={month} pockets={pockets} />} />
            <Route path="/tabungan" element={<Savings month={month} />} />
            <Route path="/analitik" element={<Analytics month={month} pockets={pockets} />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        ) : (
          <PageState
            error={categories.error ?? pocketQuery.error}
            retry={() => {
              categories.refetch();
              pocketQuery.refetch();
            }}
          />
        )}
      </main>

      {adding && (
        <TransactionDialog month={month} pockets={pockets} onClose={() => setAdding(false)} />
      )}
    </div>
  );
}
