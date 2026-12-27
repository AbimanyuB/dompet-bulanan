import { Pencil } from "lucide-react";
import { useState } from "react";
import {
  api, useSave, type Category, type CategoryInput, type Transaction, type TransactionInput,
} from "./api";
import { monthName, rupiah, shiftMonth, today } from "./format";
import {
  CategoryIcon, COLORS, ConfirmButton, Dialog, ErrorText, Field, Form, ICONS, MoneyInput,
} from "./ui";

export function IncomeDialog(props: { month: string; income: number; onClose: () => void }) {
  const [income, setIncome] = useState<number | null>(props.income || null);
  const save = useSave(
    () => api(`/months/${props.month}/income`, "PUT", { income: income ?? 0 }),
    props.onClose,
  );
  return (
    <Dialog title={`Pemasukan ${monthName(props.month)}`} busy={save.isPending} onClose={props.onClose}>
      <Form onSubmit={() => save.mutate(undefined)}>
        <Field label="Total pemasukan" hint="Gaji dan pemasukan lain, dipakai untuk menghitung tabungan.">
          <MoneyInput value={income} onChange={setIncome} autoFocus />
        </Field>
        <ErrorText error={save.error} />
        <button className="button primary" disabled={save.isPending}>
          Simpan pemasukan
        </button>
      </Form>
    </Dialog>
  );
}

export function BudgetDialog(props: {
  month: string;
  categories: Category[];
  current?: { category_id: number; amount: number };
  initialCategoryId?: number;
  onClose: () => void;
}) {
  const [categoryId, setCategoryId] = useState(
    props.current?.category_id ?? props.initialCategoryId ?? props.categories[0]?.id ?? 0,
  );
  const [amount, setAmount] = useState<number | null>(props.current?.amount || null);
  const url = `/months/${props.month}/budgets/${categoryId}`;
  const save = useSave(() => api(url, "PUT", { amount: amount ?? 0 }), props.onClose);
  const remove = useSave(() => api(url, "DELETE"), props.onClose);

  return (
    <Dialog title={props.current ? "Ubah budget" : "Tambah budget"} busy={save.isPending || remove.isPending} onClose={props.onClose}>
      {props.categories.length === 0 ? (
        <p>Semua kategori sudah punya budget bulan ini. Buat kategori baru lewat tombol Kategori.</p>
      ) : (
        <Form onSubmit={() => save.mutate(undefined)}>
          <Field label="Kategori">
            <select
              value={categoryId}
              disabled={!!props.current}
              onChange={(event) => setCategoryId(Number(event.target.value))}
            >
              {props.categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={`Budget ${monthName(props.month)}`}>
            <MoneyInput value={amount} onChange={setAmount} autoFocus />
          </Field>
          <ErrorText error={save.error ?? remove.error} />
          <div className="actions">
            {props.current && (
              <ConfirmButton
                label="Hapus budget"
                confirmLabel="Ya, hapus"
                disabled={remove.isPending}
                onConfirm={() => remove.mutate(undefined)}
              />
            )}
            <button className="button primary" disabled={save.isPending}>
              Simpan budget
            </button>
          </div>
        </Form>
      )}
    </Dialog>
  );
}

export function TransactionDialog(props: {
  month: string;
  categories: Category[];
  current?: Transaction;
  categoryId?: number;
  onClose: () => void;
}) {
  const [form, setForm] = useState<TransactionInput>(
    props.current ?? {
      date: today().startsWith(props.month) ? today() : `${props.month}-01`,
      category_id: props.categoryId ?? props.categories[0]?.id ?? 0,
      amount: 0,
      note: "",
    },
  );
  const update = (change: Partial<TransactionInput>) => setForm({ ...form, ...change });
  const url = props.current ? `/transactions/${props.current.id}` : "/transactions";
  const save = useSave(() => api(url, props.current ? "PUT" : "POST", form), props.onClose);
  const remove = useSave(() => api(url, "DELETE"), props.onClose);

  return (
    <Dialog title={props.current ? "Ubah pengeluaran" : "Catat pengeluaran"} busy={save.isPending || remove.isPending} onClose={props.onClose}>
      <Form onSubmit={() => save.mutate(undefined)}>
        <Field label="Jumlah">
          <MoneyInput
            value={form.amount || null}
            onChange={(amount) => update({ amount: amount ?? 0 })}
            autoFocus
          />
        </Field>
        <Field label="Dipakai untuk apa?">
          <input
            required
            maxLength={120}
            autoComplete="off"
            placeholder="Contoh: belanja sayur mingguan"
            value={form.note}
            onChange={(event) => update({ note: event.target.value })}
          />
        </Field>
        <div className="field-pair">
          <Field label="Kategori">
            <select
              value={form.category_id}
              onChange={(event) => update({ category_id: Number(event.target.value) })}
            >
              {props.categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Tanggal">
            <input
              type="date"
              required
              min="2000-01-01"
              max="2099-12-31"
              value={form.date}
              onChange={(event) => update({ date: event.target.value })}
            />
          </Field>
        </div>
        <ErrorText error={save.error ?? remove.error} />
        <div className="actions">
          {props.current && (
            <ConfirmButton
              label="Hapus"
              confirmLabel="Ya, hapus"
              disabled={remove.isPending}
              onConfirm={() => remove.mutate(undefined)}
            />
          )}
          <button className="button primary" disabled={save.isPending}>
            Simpan pengeluaran
          </button>
        </div>
      </Form>
    </Dialog>
  );
}

export function DuplicateDialog(props: {
  month: string;
  total: number;
  onClose: () => void;
  onDone: (target: string) => void;
}) {
  const [target, setTarget] = useState(shiftMonth(props.month, 1));
  const save = useSave(
    (overwrite: boolean) =>
      api(`/months/${props.month}/duplicate`, "POST", { target, overwrite }),
    () => props.onDone(target),
  );
  const occupied = save.error && "status" in save.error && save.error.status === 428;
  const targets = Array.from({ length: 12 }, (_, index) => shiftMonth(props.month, index + 1));

  return (
    <Dialog title="Duplikat budget" busy={save.isPending} onClose={props.onClose}>
      <Form onSubmit={() => save.mutate(false)}>
        <p>
          Pemasukan dan semua budget {monthName(props.month)} ({rupiah(props.total)}) akan disalin.
          Transaksi tidak ikut.
        </p>
        <Field label="Salin ke bulan">
          <select
            value={target}
            data-autofocus
            onChange={(event) => {
              setTarget(event.target.value);
              save.reset();
            }}
          >
            {targets.map((month) => (
              <option key={month} value={month}>
                {monthName(month)}
              </option>
            ))}
          </select>
        </Field>
        <ErrorText error={save.error} />
        {occupied ? (
          <button
            type="button"
            className="button danger"
            disabled={save.isPending}
            onClick={() => save.mutate(true)}
          >
            Timpa budget {monthName(target)}
          </button>
        ) : (
          <button className="button primary" disabled={save.isPending}>
            Duplikat budget
          </button>
        )}
      </Form>
    </Dialog>
  );
}

const BLANK: CategoryInput = { name: "", icon: "tag", color: "mint" };

export function CategoriesDialog(props: { categories: Category[]; onClose: () => void }) {
  const [editing, setEditing] = useState<Category | null>(null);
  const [form, setForm] = useState<CategoryInput>(BLANK);
  const edit = (category: Category | null) => {
    setEditing(category);
    setForm(category ?? BLANK);
    save.reset();
    remove.reset();
  };
  const url = editing ? `/categories/${editing.id}` : "/categories";
  const save = useSave(
    () => api(url, editing ? "PUT" : "POST", form),
    () => edit(null),
  );
  const remove = useSave(
    () => api(url, "DELETE"),
    () => edit(null),
  );

  return (
    <Dialog title="Kategori" busy={save.isPending || remove.isPending} onClose={props.onClose}>
      <ul className="category-list">
        {props.categories.map((category) => (
          <li key={category.id}>
            <button
              type="button"
              aria-pressed={editing?.id === category.id}
              onClick={() => edit(editing?.id === category.id ? null : category)}
            >
              <CategoryIcon category={category} />
              <span>{category.name}</span>
              <Pencil size={16} aria-hidden="true" />
              <span className="visually-hidden">Ubah</span>
            </button>
          </li>
        ))}
      </ul>
      <Form onSubmit={() => save.mutate(undefined)}>
        <h3>{editing ? `Ubah ${editing.name}` : "Kategori baru"}</h3>
        <Field label="Nama">
          <input
            required
            maxLength={40}
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
          />
        </Field>
        <fieldset className="picker">
          <legend>Ikon</legend>
          {Object.entries(ICONS).map(([key, { icon: Icon, label }]) => (
            <label key={key} title={label}>
              <input
                type="radio"
                name="icon"
                checked={form.icon === key}
                onChange={() => setForm({ ...form, icon: key })}
              />
              <span className="chip" data-color={form.color}>
                <Icon size={20} aria-hidden="true" />
              </span>
              <span className="visually-hidden">{label}</span>
            </label>
          ))}
        </fieldset>
        <fieldset className="picker">
          <legend>Warna</legend>
          {Object.entries(COLORS).map(([key, label]) => (
            <label key={key} title={label}>
              <input
                type="radio"
                name="color"
                checked={form.color === key}
                onChange={() => setForm({ ...form, color: key })}
              />
              <span className="chip" data-color={key} />
              <span className="visually-hidden">{label}</span>
            </label>
          ))}
        </fieldset>
        <ErrorText error={save.error ?? remove.error} />
        <div className="actions">
          {editing && (
            <ConfirmButton
              label="Hapus"
              confirmLabel="Ya, hapus"
              disabled={remove.isPending}
              onConfirm={() => remove.mutate(undefined)}
            />
          )}
          <button className="button primary" disabled={save.isPending}>
            {editing ? "Simpan kategori" : "Tambah kategori"}
          </button>
        </div>
      </Form>
    </Dialog>
  );
}
