import { Pencil } from "lucide-react";
import { useState } from "react";
import { AmountRows, useAmountRows } from "./AmountRows";
import {
  api, useMonth, usePayday, useSave, type Category, type CategoryInput, type Deposit, type DepositInput, type Goal,
  type NamedAmount, type Pending, type Pocket, type Transaction, type TransactionInput,
} from "./api";
import { dayShort, monthName, monthOf, monthStart, rupiah, shiftMonth, today } from "./format";
import {
  CategoryIcon, COLORS, ConfirmButton, Dialog, ErrorText, Field, Form, ICONS, MoneyInput, Pager, usePager,
} from "./ui";

export function IncomeDialog(props: {
  month: string;
  sources: NamedAmount[];
  onClose: () => void;
}) {
  const [rows, setRows] = useAmountRows(
    props.sources.length > 0 ? props.sources : [{ name: "Gaji", amount: null }],
  );
  const total = rows.reduce((sum, row) => sum + (row.amount ?? 0), 0);
  const save = useSave(
    () =>
      api(`/months/${props.month}/income`, "PUT", {
        sources: rows.map(({ name, amount }) => ({ name, amount })),
      }),
    props.onClose,
  );
  return (
    <Dialog title={`Pemasukan ${monthName(props.month)}`} busy={save.isPending} onClose={props.onClose}>
      <Form onSubmit={() => save.mutate(undefined)}>
        <AmountRows
          legend="Sumber pemasukan"
          noun="pemasukan"
          placeholder="Contoh: Gaji"
          rows={rows}
          onChange={setRows}
        />
        <p aria-live="polite">
          Total <strong>{rupiah(total)}</strong>
        </p>
        <ErrorText error={save.error} />
        <button className="button primary" disabled={save.isPending}>
          Simpan pemasukan
        </button>
      </Form>
    </Dialog>
  );
}

export function PocketDialog(props: {
  month: string;
  categories: Category[];
  current?: { pocket: Pocket; amount: number; budgeted: boolean };
  onClose: () => void;
}) {
  const { current } = props;
  const [form, setForm] = useState({
    name: current?.pocket.name ?? "",
    category_id: current?.pocket.category.id ?? props.categories[0]?.id ?? 0,
    amount: current?.budgeted ? current.amount : null,
  });
  const url = `/months/${props.month}/pockets${current ? `/${current.pocket.id}` : ""}`;
  const save = useSave(
    () => api(url, current ? "PUT" : "POST", { ...form, amount: form.amount ?? 0 }),
    props.onClose,
  );

  return (
    <Dialog
      title={current ? "Ubah kantong" : "Kantong baru"}
      busy={save.isPending}
      onClose={props.onClose}
    >
      <Form onSubmit={() => save.mutate(undefined)}>
        <Field
          label="Nama kantong"
          hint={current && "Perubahan nama dan kategori berlaku di semua bulan."}
        >
          <input
            required
            maxLength={40}
            autoComplete="off"
            placeholder="Contoh: Masak mingguan"
            data-autofocus={!current || undefined}
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
          />
        </Field>
        <Field label="Kategori">
          <select
            value={form.category_id}
            onChange={(event) => setForm({ ...form, category_id: Number(event.target.value) })}
          >
            {props.categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={`Budget ${monthName(props.month)}`}>
          <MoneyInput
            value={form.amount}
            onChange={(amount) => setForm({ ...form, amount })}
            autoFocus={!!current}
          />
        </Field>
        <ErrorText error={save.error} />
        <button className="button primary" disabled={save.isPending}>
          Simpan kantong
        </button>
      </Form>
    </Dialog>
  );
}

/** Shows every transaction that goes with the pocket before anything is deleted. */
export function RemovePocketDialog(props: {
  month: string;
  pocket: Pocket;
  transactions: Transaction[];
  onClose: () => void;
  onRemoved: () => void;
}) {
  const { month, pocket, transactions } = props;
  const count = transactions.length;
  const pager = usePager(transactions, 5);
  const remove = useSave(
    () => api(`/months/${month}/pockets/${pocket.id}?transactions=${count}`, "DELETE"),
    props.onRemoved,
  );
  return (
    <Dialog title={`Hapus ${pocket.name}?`} busy={remove.isPending} onClose={props.onClose}>
      <p>
        Kantong ini dihapus dari <strong>{monthName(month)}</strong>. Bulan lain tidak berubah.
      </p>
      {count > 0 && (
        <section>
          <p data-over>
            {count} transaksi ini, total{" "}
            <strong>{rupiah(transactions.reduce((sum, t) => sum + t.amount, 0))}</strong>, ikut
            terhapus permanen:
          </p>
          <ul className={pager.pages > 1 ? "mini-list plain detail-list" : "mini-list plain"}>
            {pager.shown.map((transaction) => (
              <li key={transaction.id}>
                <time dateTime={transaction.date}>{dayShort(transaction.date)}</time>
                <span>{transaction.note}</span>
                <b>{rupiah(transaction.amount)}</b>
              </li>
            ))}
          </ul>
          <Pager {...pager} />
        </section>
      )}
      <ErrorText error={remove.error} />
      <div className="actions">
        <button
          type="button"
          className="button"
          data-autofocus
          disabled={remove.isPending}
          onClick={props.onClose}
        >
          Batal
        </button>
        <button
          type="button"
          className="button danger"
          disabled={remove.isPending}
          onClick={() => remove.mutate(undefined)}
        >
          {count > 0 ? `Hapus kantong dan ${count} transaksi` : "Hapus kantong"}
        </button>
      </div>
    </Dialog>
  );
}

/** Pockets grouped under their categories. */
export function PocketOptions({ pockets }: { pockets: Pocket[] }) {
  const categories = [...new Set(pockets.map((pocket) => pocket.category))];
  return categories.map((category) => (
    <optgroup key={category.id} label={category.name}>
      {pockets
        .filter((pocket) => pocket.category === category)
        .map((pocket) => (
          <option key={pocket.id} value={pocket.id}>
            {pocket.name}
          </option>
        ))}
    </optgroup>
  ));
}

export function TransactionDialog(props: {
  month: string;
  pockets: Pocket[];
  current?: Transaction;
  pocketId?: number;
  /** Records this monthly expense, whose details can still be changed. */
  pending?: Pending;
  onClose: () => void;
}) {
  const { current, pending, pockets } = props;
  const payday = usePayday();
  const [form, setForm] = useState<TransactionInput>(
    current ?? {
      date:
        pending?.date ??
        (monthOf(today(), payday) === props.month ? today() : monthStart(props.month, payday)),
      pocket_id: pending?.pocket_id ?? props.pocketId ?? lastPocket(pockets),
      amount: pending?.amount ?? 0,
      note: pending?.note ?? "",
    },
  );
  const update = (change: Partial<TransactionInput>) => setForm({ ...form, ...change });
  const url = current ? `/transactions/${current.id}` : "/transactions";
  const save = useSave(
    () => api(url, current ? "PUT" : "POST", pending ? { ...form, recurring_id: pending.id } : form),
    () => {
      if (!current && !pending) localStorage.setItem("pocket", String(form.pocket_id));
      props.onClose();
    },
  );
  const remove = useSave(() => api(url, "DELETE"), props.onClose);

  return (
    <Dialog
      title={props.current ? "Ubah pengeluaran" : "Catat pengeluaran"}
      busy={save.isPending || remove.isPending}
      onClose={props.onClose}
    >
      {props.pockets.length === 0 ? (
        <p>Belum ada kantong. Buat kantong dulu di halaman Budget, lalu catat pengeluarannya.</p>
      ) : (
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
              placeholder="Contoh: belanja sayur"
              value={form.note}
              onChange={(event) => update({ note: event.target.value })}
            />
          </Field>
          <div className="field-pair">
            <Field label="Kantong">
              <select
                value={form.pocket_id}
                onChange={(event) => update({ pocket_id: Number(event.target.value) })}
              >
                <PocketOptions pockets={props.pockets} />
              </select>
            </Field>
            <DateField value={form.date} onChange={(date) => update({ date })} />
          </div>
          <BudgetAfter form={form} current={current} month={form.date ? monthOf(form.date, payday) : props.month} />
          {current?.recorded_by && <p className="note">Dicatat oleh {current.recorded_by}</p>}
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
      )}
    </Dialog>
  );
}

/** The pocket used last on this device, so everyday expenses need one choice less. */
function lastPocket(pockets: Pocket[]): number {
  const last = Number(localStorage.getItem("pocket"));
  return pockets.some((pocket) => pocket.id === last) ? last : (pockets[0]?.id ?? 0);
}

/** Warns before saving, while the amount can still be reconsidered. */
function BudgetAfter(props: { form: TransactionInput; current?: Transaction; month: string }) {
  const { form, current, month } = props;
  const data = useMonth(month).data;
  const item = data?.items.find((i) => i.pocket_id === form.pocket_id);
  if (data?.month !== month || !item?.budgeted) return null;
  const alreadyCounted =
    current?.pocket_id === form.pocket_id && data.transactions.some((t) => t.id === current.id)
      ? current.amount
      : 0;
  const left = item.budget - item.spent + alreadyCounted - form.amount;
  return (
    <p className="note" aria-live="polite" data-over={left < 0 || undefined}>
      {left < 0 ? `Kantong ini jadi lewat ${rupiah(-left)}.` : `Sisa kantong jadi ${rupiah(left)}.`}
    </p>
  );
}

function DateField(props: { value: string; hint?: string; onChange: (value: string) => void }) {
  return (
    <Field label="Tanggal" hint={props.hint}>
      <input
        type="date"
        required
        min="2000-01-01"
        max="2099-12-31"
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
      />
    </Field>
  );
}

export function GoalDialog(props: { current?: Goal; onClose: () => void; onDeleted?: () => void }) {
  const { current } = props;
  const [name, setName] = useState(current?.name ?? "");
  const [target, setTarget] = useState<number | null>(current?.target ?? null);
  const [date, setDate] = useState(current?.target_date ?? "");
  const [milestones, setMilestones] = useAmountRows(current?.milestones ?? []);
  const tooHigh = milestones.some((m) => (m.amount ?? 0) > (target ?? 0));

  const url = current ? `/goals/${current.id}` : "/goals";
  const save = useSave(
    () =>
      api(url, current ? "PUT" : "POST", {
        name,
        target,
        target_date: date || null,
        milestones: milestones.map(({ name, amount }) => ({ name, amount })),
      }),
    props.onClose,
  );
  const remove = useSave(() => api(url, "DELETE"), props.onDeleted);

  return (
    <Dialog
      title={current ? "Ubah tabungan" : "Tabungan baru"}
      busy={save.isPending || remove.isPending}
      onClose={props.onClose}
    >
      <Form onSubmit={() => !tooHigh && save.mutate(undefined)}>
        <Field label="Menabung untuk apa?">
          <input
            required
            maxLength={40}
            autoComplete="off"
            placeholder="Contoh: Dana darurat"
            data-autofocus
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field label="Target">
          <MoneyInput value={target} onChange={setTarget} />
        </Field>
        <Field label="Tanggal target (opsional)" hint="Dipakai untuk menghitung setoran per bulan.">
          <input
            type="date"
            min="2000-01-01"
            max="2099-12-31"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </Field>
        <AmountRows
          legend="Milestone"
          noun="milestone"
          placeholder="Contoh: 3 bulan gaji"
          rows={milestones}
          onChange={setMilestones}
        />
        <ErrorText
          error={
            tooHigh
              ? new Error("Jumlah milestone tidak boleh melebihi target.")
              : (save.error ?? remove.error)
          }
        />
        <div className="actions">
          {current && (
            <ConfirmButton
              label="Hapus"
              confirmLabel={
                current.deposits.length > 0
                  ? `Hapus beserta ${current.deposits.length} riwayat`
                  : "Ya, hapus"
              }
              disabled={remove.isPending}
              onConfirm={() => remove.mutate(undefined)}
            />
          )}
          <button className="button primary" disabled={save.isPending || tooHigh}>
            Simpan tabungan
          </button>
        </div>
      </Form>
    </Dialog>
  );
}

/** What a month can still save, before and after a deposit being entered or edited. */
function savingsLimit(
  available: number,
  current: Deposit | undefined,
  month: string,
  payday: number,
  amount: number,
) {
  const counted = current && monthOf(current.date, payday) === month ? current.amount : 0;
  const before = available + counted;
  return { saved: available, before, after: before - amount };
}

export function DepositDialog(props: {
  goal: Goal;
  current?: Deposit;
  withdrawal: boolean;
  onClose: () => void;
}) {
  const { withdrawal } = props;
  const [form, setForm] = useState<DepositInput>(
    props.current ?? {
      date: today(),
      amount: 0,
      note: withdrawal ? "Penarikan" : "Setoran",
      withdrawal,
    },
  );
  const payday = usePayday();
  const month = monthOf(form.date || today(), payday);
  const data = useMonth(month).data;
  // Same rule as the server: past months without income predate the app and have no limit.
  const limit =
    withdrawal || data?.month !== month || (data.finished && data.income === 0)
      ? null
      : savingsLimit(data.available, props.current, month, payday, form.amount);
  const tooMuch = !!limit && limit.after < 0 && limit.after < limit.saved;
  const url = props.current ? `/deposits/${props.current.id}` : `/goals/${props.goal.id}/deposits`;
  const save = useSave(() => api(url, props.current ? "PUT" : "POST", form), props.onClose);
  const remove = useSave(() => api(url, "DELETE"), props.onClose);
  return (
    <Dialog
      title={
        props.current
          ? withdrawal ? "Ubah penarikan" : "Ubah setoran"
          : `${withdrawal ? "Ambil dari" : "Setor ke"} ${props.goal.name}`
      }
      busy={save.isPending || remove.isPending}
      onClose={props.onClose}
    >
      <Form onSubmit={() => save.mutate(undefined)}>
        <Field label="Jumlah">
          <MoneyInput
            value={form.amount || null}
            onChange={(amount) => setForm({ ...form, amount: amount ?? 0 })}
            autoFocus
          />
        </Field>
        <Field label="Catatan">
          <input
            required
            maxLength={120}
            autoComplete="off"
            value={form.note}
            onChange={(event) => setForm({ ...form, note: event.target.value })}
          />
        </Field>
        <DateField
          value={form.date}
          hint={
            withdrawal
              ? `Terkumpul sekarang ${rupiah(props.goal.saved)}.`
              : "Untuk saldo yang sudah ada, pilih tanggal sebelum bulan pertama kamu memakai aplikasi ini."
          }
          onChange={(date) => setForm({ ...form, date })}
        />
        {limit && (
          <p className="note" aria-live="polite" data-over={tooMuch || undefined}>
            {tooMuch
              ? `Melebihi uang yang bisa ditabung di ${monthName(month)}, yaitu ${rupiah(Math.max(0, limit.before))}.`
              : `Bisa ditabung di ${monthName(month)}: ${rupiah(limit.before)}, jadi ${rupiah(limit.after)}.`}
          </p>
        )}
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
          <button className="button primary" disabled={save.isPending || tooMuch}>
            {withdrawal ? "Simpan penarikan" : "Simpan setoran"}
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
          Pemasukan dan semua kantong {monthName(props.month)} ({rupiah(props.total)}) akan disalin.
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
            <button type="button" className="button" onClick={() => edit(null)}>
              Batal
            </button>
          )}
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
