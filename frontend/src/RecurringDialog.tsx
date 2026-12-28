import { useState } from "react";
import { api, useRecurring, useSave, type Pocket, type Recurring, type RecurringInput } from "./api";
import { PocketOptions } from "./dialogs";
import { rupiah, today } from "./format";
import { CategoryIcon, ConfirmButton, Dialog, ErrorText, Field, Form, MoneyInput, PageState } from "./ui";

/** Expenses that return every month: a list, and one form to add or change them. */
export function RecurringDialog({ pockets, onClose }: { pockets: Pocket[]; onClose: () => void }) {
  const query = useRecurring();
  const blank: RecurringInput = {
    day: Number(today().slice(8)),
    pocket_id: pockets[0]?.id ?? 0,
    amount: 0,
    note: "",
  };
  const [editing, setEditing] = useState<Recurring | null>(null);
  const [form, setForm] = useState(blank);
  const edit = (item: Recurring | null) => {
    setEditing(item);
    setForm(item ?? blank);
    save.reset();
    remove.reset();
  };
  const url = editing ? `/recurring/${editing.id}` : "/recurring";
  const save = useSave(
    () => api(url, editing ? "PUT" : "POST", form),
    () => edit(null),
  );
  const remove = useSave(
    () => api(url, "DELETE"),
    () => edit(null),
  );

  return (
    <Dialog title="Pengeluaran rutin" busy={save.isPending || remove.isPending} onClose={onClose}>
      <p>Tiap bulan, saat tanggalnya tiba, kamu tinggal menekan catat di halaman Budget.</p>
      {!query.data ? (
        <PageState error={query.error} retry={() => query.refetch()} />
      ) : (
        query.data.length > 0 && (
          <ul className="rows">
            {query.data.map((item) => {
              const pocket = pockets.find((p) => p.id === item.pocket_id);
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-pressed={editing?.id === item.id}
                    onClick={() => edit(editing?.id === item.id ? null : item)}
                  >
                    {pocket && <CategoryIcon category={pocket.category} />}
                    <span>
                      <strong>{item.note}</strong>
                      <small>
                        Tiap tanggal {item.day}, {pocket?.name}
                      </small>
                    </span>
                    <b>{rupiah(item.amount)}</b>
                  </button>
                </li>
              );
            })}
          </ul>
        )
      )}
      {pockets.length === 0 ? (
        <p>Buat kantong dulu di halaman Budget.</p>
      ) : (
        <Form onSubmit={() => save.mutate(undefined)}>
          <h3>{editing ? `Ubah ${editing.note}` : "Tambah pengeluaran rutin"}</h3>
          <Field label="Untuk apa?">
            <input
              required
              maxLength={120}
              autoComplete="off"
              placeholder="Contoh: Wifi"
              value={form.note}
              onChange={(event) => setForm({ ...form, note: event.target.value })}
            />
          </Field>
          <Field label="Jumlah">
            <MoneyInput
              value={form.amount || null}
              onChange={(amount) => setForm({ ...form, amount: amount ?? 0 })}
            />
          </Field>
          <div className="field-pair">
            <Field label="Kantong">
              <select
                value={form.pocket_id}
                onChange={(event) => setForm({ ...form, pocket_id: Number(event.target.value) })}
              >
                <PocketOptions pockets={pockets} />
              </select>
            </Field>
            <Field label="Tiap tanggal">
              <DaySelect value={form.day} last={31} onChange={(day) => setForm({ ...form, day })} />
            </Field>
          </div>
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
              {editing ? "Simpan rutin" : "Tambah rutin"}
            </button>
          </div>
        </Form>
      )}
    </Dialog>
  );
}

export function DaySelect(props: { value: number; last: number; onChange: (day: number) => void }) {
  return (
    <select value={props.value} onChange={(event) => props.onChange(Number(event.target.value))}>
      {Array.from({ length: props.last }, (_, index) => (
        <option key={index}>{index + 1}</option>
      ))}
    </select>
  );
}
