import { useState } from "react";
import { api, useSave, type BudgetItem, type Pocket } from "./api";
import { PocketOptions } from "./dialogs";
import { rupiah } from "./format";
import { Dialog, ErrorText, Field, Form, MoneyInput } from "./ui";

/** Moves budget between pockets. An overspent pocket starts as the receiver. */
export function TransferDialog(props: {
  month: string;
  pocketId: number;
  pockets: Pocket[];
  items: BudgetItem[];
  onClose: () => void;
}) {
  const { items, pocketId } = props;
  const left = (id: number) => {
    const item = items.find((i) => i.pocket_id === id);
    return item ? item.budget - item.spent : 0;
  };
  const others = items.filter((item) => item.budget > 0 && item.pocket_id !== pocketId);
  const richest = [...others].sort((a, b) => left(b.pocket_id) - left(a.pocket_id))[0];
  const receiving = left(pocketId) < 0 || !items.find((i) => i.pocket_id === pocketId)?.budget;
  const [from, setFrom] = useState(receiving ? (richest?.pocket_id ?? 0) : pocketId);
  const [to, setTo] = useState(
    receiving ? pocketId : (props.pockets.find((p) => p.id !== pocketId)?.id ?? 0),
  );
  const [amount, setAmount] = useState<number | null>(
    left(pocketId) < 0 ? -left(pocketId) : null,
  );
  const save = useSave(
    () =>
      api(`/months/${props.month}/transfer`, "POST", { from_id: from, to_id: to, amount }),
    props.onClose,
  );
  const sources = props.pockets.filter((p) => items.some((i) => i.pocket_id === p.id && i.budget > 0));
  const after = left(from) - (amount ?? 0);

  return (
    <Dialog title="Pindah uang" busy={save.isPending} onClose={props.onClose}>
      {sources.length === 0 || props.pockets.length < 2 ? (
        <p>Perlu minimal dua kantong, dan salah satunya punya budget.</p>
      ) : (
        <Form onSubmit={() => save.mutate(undefined)}>
          <Field label="Dari kantong">
            <select value={from} onChange={(event) => setFrom(Number(event.target.value))}>
              <PocketOptions pockets={sources} />
            </select>
          </Field>
          <Field label="Ke kantong">
            <select value={to} onChange={(event) => setTo(Number(event.target.value))}>
              <PocketOptions pockets={props.pockets} />
            </select>
          </Field>
          <Field label="Jumlah">
            <MoneyInput value={amount} onChange={setAmount} autoFocus />
          </Field>
          <p className="note" aria-live="polite" data-over={after < 0 || undefined}>
            {after < 0
              ? `Kantong asal jadi lewat ${rupiah(-after)}.`
              : `Sisa kantong asal jadi ${rupiah(after)}. Total budget tidak berubah.`}
          </p>
          <ErrorText error={from === to ? new Error("Pilih dua kantong yang berbeda.") : save.error} />
          <button className="button primary" disabled={save.isPending || from === to}>
            Pindahkan
          </button>
        </Form>
      )}
    </Dialog>
  );
}
