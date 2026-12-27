import {
  ChartColumn, ChevronLeft, ChevronRight, LogOut, Moon, Plus, ReceiptText, Sun, WalletCards,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Navigate, NavLink, Route, Routes, useSearchParams } from "react-router-dom";
import { api, useCategories, useMe } from "./api";
import { TransactionDialog } from "./dialogs";
import { monthName, shiftMonth, today } from "./format";
import { Login } from "./Login";
import { Analytics } from "./pages/Analytics";
import { Budget } from "./pages/Budget";
import { Transactions } from "./pages/Transactions";
import { PageState } from "./ui";

export type Theme = "light" | "dark";

const PAGES = [
  { path: "/", label: "Budget", icon: WalletCards },
  { path: "/transaksi", label: "Transaksi", icon: ReceiptText },
  { path: "/analitik", label: "Analitik", icon: ChartColumn },
];

function useTheme() {
  const [theme, setTheme] = useState(document.documentElement.dataset.theme as Theme);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", getComputedStyle(document.body).backgroundColor);
  }, [theme]);
  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    localStorage.setItem("theme", next);
    setTheme(next);
  };
  return [theme, toggle] as const;
}

export function Brand() {
  return (
    <span className="brand">
      <img src="/favicon.svg" alt="" width={32} height={32} />
      Cukup
    </span>
  );
}

export function ThemeToggle({ theme, onToggle }: { theme: Theme; onToggle: () => void }) {
  const Icon = theme === "dark" ? Sun : Moon;
  const label = theme === "dark" ? "Pakai mode terang" : "Pakai mode gelap";
  return (
    <button type="button" className="icon-button" onClick={onToggle} aria-label={label} title={label}>
      <Icon size={20} aria-hidden="true" />
    </button>
  );
}

export function App() {
  const [theme, toggleTheme] = useTheme();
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
  if (!me.data) return <Login theme={theme} onToggleTheme={toggleTheme} />;
  return <Shell theme={theme} onToggleTheme={toggleTheme} name={me.data.name} />;
}

function Shell(props: { theme: Theme; onToggleTheme: () => void; name: string }) {
  const [params, setParams] = useSearchParams();
  const requested = params.get("bulan") ?? "";
  const month = /^20\d{2}-(0[1-9]|1[0-2])$/.test(requested) ? requested : today().slice(0, 7);
  const setMonth = (next: string) => setParams({ bulan: next });
  const [adding, setAdding] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);
  const categories = useCategories();
  const client = useQueryClient();
  const list = categories.data ?? [];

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
            disabled={list.length === 0}
            onClick={() => setAdding(true)}
          >
            <Plus size={20} aria-hidden="true" />
            <span>Catat pengeluaran</span>
          </button>
          <ThemeToggle theme={props.theme} onToggle={props.onToggleTheme} />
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
        {categories.data ? (
          <Routes>
            <Route path="/" element={<Budget month={month} setMonth={setMonth} categories={list} />} />
            <Route path="/transaksi" element={<Transactions month={month} categories={list} />} />
            <Route path="/analitik" element={<Analytics month={month} categories={list} />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        ) : (
          <PageState error={categories.error} retry={() => categories.refetch()} />
        )}
      </main>

      {adding && (
        <TransactionDialog month={month} categories={list} onClose={() => setAdding(false)} />
      )}
    </div>
  );
}
