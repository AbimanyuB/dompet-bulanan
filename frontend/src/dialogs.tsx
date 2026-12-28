import { Pencil, Plus, X } from "lucide-react";
import { useState } from "react";
import {
  api, useSave, type Category, type CategoryInput, type Deposit, type DepositInput, type Goal, type Pocket, type Transaction, type TransactionInput,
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
  const remove = useSave(() => api(url, "DELETE"), props.onClose);

  return (
    <Dialog
      title={current ? "Ubah kantong" : "Kantong baru"}
      busy={save.isPending || remove.isPending}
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
        <ErrorText error={save.error ?? remove.error} />
        <div className="actions">
          {current?.budgeted && (
            <ConfirmButton
              label="Hapus dari bulan ini"
              confirmLabel="Ya, hapus"
              disabled={remove.isPending}
              onConfirm={() => remove.mutate(undefined)}
            />
          )}
          <button className="button primary" disabled={save.isPending}>
            Simpan kantong
          </button>
        </div>
      </Form>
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
  onClose: () => void;
}) {
  const [form, setForm] = useState<TransactionInput>(
    props.current ?? {
      date: today().startsWith(props.month) ? today() : `${props.month}-01`,
      pocket_id: props.pocketId ?? props.pockets[0]?.id ?? 0,
      amount: 0,
      note: "",
    },
  );
  const update = (change: Partial<TransactionInput>) => setForm({ ...form, ...change });
  const url = props.current ? `/transactions/${props.current.id}` : "/transactions";
  const save = useSave(() => api(url, props.current ? "PUT" : "POST", form), props.onClose);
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

function DateField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Field label="Tanggal">
      <input
        type="date"
        required
        min="2000-01-01"
        max="2099-12-31"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
}

type MilestoneDraft = { key: number; name: string; amount: number | null };

export function GoalDialog(props: { current?: Goal; onClose: () => void; onDeleted?: () => void }) {
  const { current } = props;
  const [name, setName] = useState(current?.name ?? "");
  const [target, setTarget] = useState<number | null>(current?.target ?? null);
  const [date, setDate] = useState(current?.target_date ?? "");
  const [milestones, setMilestones] = useState<MilestoneDraft[]>(
    () => current?.milestones.map((milestone, key) => ({ key, ...milestone })) ?? [],
  );
  const change = (key: number, update: Partial<MilestoneDraft>) =>
    setMilestones(milestones.map((m) => (m.key === key ? { ...m, ...update } : m)));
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
        <fieldset className="milestone-fields">
          <legend>Milestone</legend>
          {milestones.map((milestone, index) => (
            <div key={milestone.key}>
              <input
                required
                maxLength={40}
                autoComplete="off"
                aria-label={`Nama milestone ${index + 1}`}
                placeholder="Contoh: 3 bulan gaji"
                value={milestone.name}
                onChange={(event) => change(milestone.key, { name: event.target.value })}
              />
              <MoneyInput
                label={`Jumlah milestone ${index + 1}`}
                value={milestone.amount}
                onChange={(amount) => change(milestone.key, { amount })}
              />
              <button
                type="button"
                className="icon-button"
                aria-label={`Hapus milestone ${index + 1}`}
                onClick={() => setMilestones(milestones.filter((m) => m !== milestone))}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
          ))}
          <button
            type="button"
            className="button"
            disabled={milestones.length >= 20}
            onClick={() =>
              setMilestones([
                ...milestones,
                { key: Math.max(-1, ...milestones.map((m) => m.key)) + 1, name: "", amount: null },
              ])
            }
          >
            <Plus size={18} aria-hidden="true" />
            Tambah milestone
          </button>
        </fieldset>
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
                  ? `Hapus beserta ${current.deposits.length} setoran`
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

export function DepositDialog(props: { goal: Goal; current?: Deposit; onClose: () => void }) {
  const [form, setForm] = useState<DepositInput>(
    props.current ?? { date: today(), amount: 0, note: "Setoran" },
  );
  const url = props.current ? `/deposits/${props.current.id}` : `/goals/${props.goal.id}/deposits`;
  const save = useSave(() => api(url, props.current ? "PUT" : "POST", form), props.onClose);
  const remove = useSave(() => api(url, "DELETE"), props.onClose);
  return (
    <Dialog
      title={props.current ? "Ubah setoran" : `Setor ke ${props.goal.name}`}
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
        <DateField value={form.date} onChange={(date) => setForm({ ...form, date })} />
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
            Simpan setoran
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
