import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { api, type User } from "./api";
import { Brand, ThemeToggle, type Theme } from "./App";
import { ErrorText } from "./ui";

type GoogleId = {
  initialize(options: {
    client_id: string;
    callback: (response: { credential: string }) => void;
  }): void;
  renderButton(parent: HTMLElement, options: Record<string, string | number>): void;
};
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

function loadGoogle(): Promise<GoogleId> {
  if (window.google) return Promise.resolve(window.google.accounts.id);
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.onload = () => resolve(window.google!.accounts.id);
    script.onerror = () => {
      script.remove();
      reject(new Error("Tombol Google gagal dimuat. Cek koneksi lalu muat ulang halaman."));
    };
    document.head.append(script);
  });
}

export function Login({ theme, onToggleTheme }: { theme: Theme; onToggleTheme: () => void }) {
  const client = useQueryClient();
  const button = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<Error | null>(null);
  const setup = useQuery({
    queryKey: ["google"],
    queryFn: async () => {
      const [google, config] = await Promise.all([
        loadGoogle(),
        api<{ google_client_id: string }>("/config"),
      ]);
      google.initialize({
        client_id: config.google_client_id,
        callback: ({ credential }) => {
          setError(null);
          api<User>("/auth/google", "POST", { credential }).then(
            (user) => client.setQueryData(["me"], user),
            setError,
          );
        },
      });
      return google;
    },
    staleTime: Infinity,
  });

  useEffect(() => {
    if (!setup.data || !button.current) return;
    button.current.replaceChildren();
    setup.data.renderButton(button.current, {
      theme: theme === "dark" ? "filled_black" : "outline",
      size: "large",
      shape: "pill",
      text: "signin_with",
      locale: "id",
      width: 280,
    });
  }, [setup.data, theme]);

  return (
    <main className="login">
      <div className="login-card">
        <Brand />
        <h1>Tahu sisa uang bulan ini, tanpa menebak.</h1>
        <p>Susun budget per kategori, catat pengeluaran, dan lihat berapa yang bisa ditabung.</p>
        <div className="google" ref={button} />
        <ErrorText error={error ?? setup.error} />
        <small>Hanya akun Google yang terdaftar yang bisa masuk.</small>
      </div>
      <ThemeToggle theme={theme} onToggle={onToggleTheme} />
    </main>
  );
}
