import { Plus, X } from "lucide-react";
import { useState } from "react";
import { MoneyInput } from "./ui";

export type AmountRow = { key: number; name: string; amount: number | null };

/** Rows of a name and an amount, for example income sources or milestones. */
export function useAmountRows(initial: { name: string; amount: number | null }[]) {
  return useState<AmountRow[]>(() => initial.map((row, key) => ({ key, ...row })));
}

export function AmountRows(props: {
  legend: string;
  noun: string;
  placeholder: string;
  rows: AmountRow[];
  onChange: (rows: AmountRow[]) => void;
}) {
  const { noun, rows, onChange } = props;
  const change = (key: number, update: Partial<AmountRow>) =>
    onChange(rows.map((row) => (row.key === key ? { ...row, ...update } : row)));
  return (
    <fieldset className="amount-rows">
      <legend>{props.legend}</legend>
      {rows.map((row, index) => (
        <div key={row.key}>
          <input
            required
            maxLength={40}
            autoComplete="off"
            aria-label={`Nama ${noun} ${index + 1}`}
            placeholder={props.placeholder}
            value={row.name}
            onChange={(event) => change(row.key, { name: event.target.value })}
          />
          <MoneyInput
            label={`Jumlah ${noun} ${index + 1}`}
            value={row.amount}
            onChange={(amount) => change(row.key, { amount })}
          />
          <button
            type="button"
            className="icon-button"
            aria-label={`Hapus ${noun} ${index + 1}`}
            onClick={() => onChange(rows.filter((other) => other !== row))}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      ))}
      <button
        type="button"
        className="button"
        disabled={rows.length >= 20}
        onClick={() =>
          onChange([
            ...rows,
            { key: Math.max(-1, ...rows.map((row) => row.key)) + 1, name: "", amount: null },
          ])
        }
      >
        <Plus size={18} aria-hidden="true" />
        Tambah {noun}
      </button>
    </fieldset>
  );
}
