import {
  Baby, BookOpen, Car, ChevronLeft, ChevronRight, Clapperboard, Coffee, Gift, HeartPulse, House, PawPrint, Plane,
  LayoutGrid, ReceiptText, Shirt, Table2, ShoppingCart, Tag, TriangleAlert, Utensils, Wallet, X, type LucideIcon,
} from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { Category } from "./api";
import { groupDigits } from "./format";

export const ICONS: Record<string, { icon: LucideIcon; label: string }> = {
  utensils: { icon: Utensils, label: "Makan" },
  cart: { icon: ShoppingCart, label: "Belanja" },
  car: { icon: Car, label: "Kendaraan" },
  home: { icon: House, label: "Rumah" },
  receipt: { icon: ReceiptText, label: "Tagihan" },
  heart: { icon: HeartPulse, label: "Kesehatan" },
  film: { icon: Clapperboard, label: "Hiburan" },
  tag: { icon: Tag, label: "Umum" },
  baby: { icon: Baby, label: "Anak" },
  book: { icon: BookOpen, label: "Pendidikan" },
  coffee: { icon: Coffee, label: "Kopi" },
  gift: { icon: Gift, label: "Hadiah" },
  plane: { icon: Plane, label: "Liburan" },
  shirt: { icon: Shirt, label: "Pakaian" },
  paw: { icon: PawPrint, label: "Peliharaan" },
  wallet: { icon: Wallet, label: "Keuangan" },
};

export const COLORS: Record<string, string> = {
  peach: "Persik",
  mint: "Mint",
  sky: "Biru langit",
  lilac: "Lila",
  butter: "Mentega",
  rose: "Mawar",
  aqua: "Akua",
  sand: "Pasir",
};

export function CategoryIcon({ category }: { category: Pick<Category, "icon" | "color"> }) {
  const Icon = ICONS[category.icon]?.icon ?? Tag;
  return (
    <span className="chip" data-color={category.color} aria-hidden="true">
      <Icon size={20} />
    </span>
  );
}

/** Share of a budget used. The state is always spelled out in text beside it. */
export function Meter({ spent, budget, label }: { spent: number; budget: number; label: string }) {
  const ratio = budget > 0 ? spent / budget : spent > 0 ? 1 : 0;
  const state = spent > budget ? "over" : ratio >= 0.85 ? "near" : "ok";
  return (
    <div
      className="meter"
      data-state={state}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.min(100, Math.round(ratio * 100))}
    >
      <span style={{ transform: `scaleX(${Math.min(1, ratio)})` }} />
    </div>
  );
}

/**
 * A phone keyboard covers the bottom of the page without resizing it. Lift the dialog above
 * it, and bring the field being filled in into view.
 */
function keepAboveKeyboard(dialog: HTMLDialogElement): () => void {
  const screen = window.visualViewport;
  if (!screen) return () => {};
  let covered = 0;
  const showField = () => {
    const field = document.activeElement;
    if (covered > 0 && field?.matches("input, select") && dialog.contains(field))
      (field.closest(".field") ?? field).scrollIntoView({ block: "center" });
  };
  const fit = () => {
    if (screen.scale > 1.01) return; // zoomed in by hand, not a keyboard
    const page = document.documentElement.clientHeight;
    covered = Math.max(0, Math.round(page - screen.height - screen.offsetTop));
    dialog.style.setProperty("--covered", `${covered}px`);
    dialog.style.setProperty("--visible", `${Math.round(screen.height)}px`);
    showField();
  };
  fit();
  screen.addEventListener("resize", fit);
  screen.addEventListener("scroll", fit);
  dialog.addEventListener("focusin", showField);
  return () => {
    screen.removeEventListener("resize", fit);
    screen.removeEventListener("scroll", fit);
    dialog.removeEventListener("focusin", showField);
  };
}

export function Dialog({
  title,
  busy,
  onClose: close,
  children,
}: {
  title: string;
  busy: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // Stay open while saving, so a failure is always shown next to what was typed.
  const onClose = () => {
    if (!busy) close();
  };
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    const stopFitting = keepAboveKeyboard(dialog);
    return () => {
      stopFitting();
      dialog.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => event.target === ref.current && onClose()}
    >
      <div className="dialog-body">
        <header className="dialog-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="icon-button" onClick={onClose} disabled={busy} aria-label="Tutup">
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function MoneyInput({
  value,
  onChange,
  autoFocus,
  label,
}: {
  value: number | null;
  onChange: (value: number | null) => void;
  autoFocus?: boolean;
  /** Only needed when the input is not inside a Field. */
  label?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const digitsAfterCaret = useRef(0);
  const text = value === null ? "" : groupDigits(value);
  const parse = (input: string) => {
    const digits = input.replace(/\D/g, "").slice(0, 12);
    onChange(digits ? Number(digits) : null);
  };
  // Adding separators moves the caret to the end; put it back between the same digits.
  useLayoutEffect(() => {
    if (document.activeElement !== ref.current) return;
    let position = text.length;
    for (let left = digitsAfterCaret.current; left > 0 && position > 0; position--)
      if (/\d/.test(text[position - 1]!)) left--;
    ref.current?.setSelectionRange(position, position);
  }, [text]);
  return (
    <span className="money">
      <span aria-hidden="true">Rp</span>
      <input
        inputMode="numeric"
        autoComplete="off"
        placeholder="0"
        aria-label={label}
        required
        data-autofocus={autoFocus || undefined}
        ref={ref}
        value={text}
        onChange={({ target }) => {
          const after = target.value.slice(target.selectionStart ?? target.value.length);
          digitsAfterCaret.current = after.replace(/\D/g, "").length;
          parse(target.value);
        }}
        onPaste={(event) => {
          // "Rp150.000,00" is 150 thousand: drop the cents, not just the separator.
          event.preventDefault();
          digitsAfterCaret.current = 0;
          parse(event.clipboardData.getData("text").trim().replace(/[.,]\d{1,2}$/, ""));
        }}
      />
    </span>
  );
}

export function ErrorText({ error }: { error: Error | null }) {
  if (!error) return null;
  return (
    <p className="error" role="alert">
      <TriangleAlert size={16} aria-hidden="true" />
      {error.message}
    </p>
  );
}

/** Asks once more in place, so a stray tap never deletes anything. */
export function ConfirmButton({
  label,
  confirmLabel,
  onConfirm,
  disabled,
}: {
  label: string;
  confirmLabel: string;
  onConfirm: () => void;
  disabled?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <button
      type="button"
      className="button danger"
      disabled={disabled}
      onBlur={() => setAsking(false)}
      onClick={() => (asking ? onConfirm() : setAsking(true))}
    >
      {asking ? confirmLabel : label}
    </button>
  );
}

export function Form({ onSubmit, children }: { onSubmit: () => void; children: ReactNode }) {
  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      {children}
    </form>
  );
}

export function PageState({ error, retry }: { error: Error | null; retry: () => void }) {
  if (!error)
    return (
      <div className="loading" role="status">
        <span className="visually-hidden">Memuat…</span>
        <i />
        <i />
        <i />
      </div>
    );
  return (
    <div className="empty">
      <ErrorText error={error} />
      <button type="button" className="button" onClick={retry}>
        Coba lagi
      </button>
    </div>
  );
}

export type View = "card" | "table";

/** Card or table, remembered on this device for every list. */
export function useView() {
  const [view, setView] = useState<View>(() =>
    localStorage.getItem("view") === "table" ? "table" : "card",
  );
  const change = (next: View) => {
    localStorage.setItem("view", next);
    setView(next);
  };
  return [view, change] as const;
}

export function ViewToggle({ view, onChange }: { view: View; onChange: (view: View) => void }) {
  return (
    <div className="view-toggle" role="group" aria-label="Tampilan daftar">
      <button type="button" aria-pressed={view === "card"} onClick={() => onChange("card")}>
        <LayoutGrid size={18} aria-hidden="true" />
        <span>Card</span>
      </button>
      <button type="button" aria-pressed={view === "table"} onClick={() => onChange("table")}>
        <Table2 size={18} aria-hidden="true" />
        <span>Tabel</span>
      </button>
    </div>
  );
}

/** One page of a list. Going to another month or filter (`resetKey`) starts at page one. */
export function usePager<Item>(items: Item[], size: number, resetKey: string | number = "") {
  const [state, setState] = useState({ key: resetKey, page: 0 });
  const pages = Math.max(1, Math.ceil(items.length / size));
  const page = Math.min(state.key === resetKey ? state.page : 0, pages - 1);
  return {
    shown: items.slice(page * size, (page + 1) * size),
    page,
    pages,
    go: (next: number) => setState({ key: resetKey, page: next }),
  };
}

export function Pager({ page, pages, go }: { page: number; pages: number; go: (page: number) => void }) {
  if (pages === 1) return null;
  return (
    <nav className="pager" aria-label="Halaman daftar">
      <button
        type="button"
        className="icon-button"
        aria-label="Halaman sebelumnya"
        disabled={page === 0}
        onClick={() => go(page - 1)}
      >
        <ChevronLeft size={20} aria-hidden="true" />
      </button>
      <span aria-live="polite">
        {page + 1} dari {pages}
      </span>
      <button
        type="button"
        className="icon-button"
        aria-label="Halaman selanjutnya"
        disabled={page === pages - 1}
        onClick={() => go(page + 1)}
      >
        <ChevronRight size={20} aria-hidden="true" />
      </button>
    </nav>
  );
}
