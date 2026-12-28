import { useState } from "react";
import { useMonth, type Pocket, type Transaction } from "../api";
import { TransactionDialog } from "../dialogs";
import { dayName, dayShort, monthName, rupiah } from "../format";
import { CategoryIcon, Pager, PageState, usePager, useView, ViewToggle } from "../ui";

/** The filter is "" for everything, "c3" for a category or "p5" for a pocket. */
const matches = (filter: string, pocket: Pocket | undefined) =>
  !filter || filter === `c${pocket?.category.id}` || filter === `p${pocket?.id}`;

export function Transactions({ month, pockets }: { month: string; pockets: Pocket[] }) {
  const query = useMonth(month);
  const [filter, setFilter] = useState("");
  const [view, setView] = useView();
  const [editing, setEditing] = useState<Transaction | null>(null);
  const pocketOf = (t: Transaction) => pockets.find((pocket) => pocket.id === t.pocket_id);
  const found = (query.data?.transactions ?? []).filter((t) => matches(filter, pocketOf(t)));
  const pager = usePager(found, 20, month + filter);
  if (!query.data) return <PageState error={query.error} retry={() => query.refetch()} />;

  const days = new Map<string, Transaction[]>();
  for (const transaction of pager.shown)
    days.set(transaction.date, [...(days.get(transaction.date) ?? []), transaction]);
  const sum = (list: Transaction[]) => list.reduce((total, t) => total + t.amount, 0);
  const categories = [...new Set(pockets.map((pocket) => pocket.category))];

  return (
    <div className="page" inert={query.isPlaceholderData}>
      <div className="section-head">
        <div>
          <h1>Transaksi</h1>
          <p>
            {found.length} pengeluaran, total {rupiah(sum(found))}
          </p>
        </div>
        <label className="filter">
          <span className="visually-hidden">Saring kantong</span>
          <select value={filter} onChange={(event) => setFilter(event.target.value)}>
            <option value="">Semua kantong</option>
            {categories.map((category) => (
              <optgroup key={category.id} label={category.name}>
                <option value={`c${category.id}`}>Semua {category.name}</option>
                {pockets
                  .filter((pocket) => pocket.category === category)
                  .map((pocket) => (
                    <option key={pocket.id} value={`p${pocket.id}`}>
                      {pocket.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
      </div>

      {found.length === 0 ? (
        <div className="empty">
          <h3>Belum ada pengeluaran</h3>
          <p>
            Pengeluaran {monthName(month)} {filter ? "di pilihan ini " : ""}akan muncul di sini
            setelah dicatat.
          </p>
        </div>
      ) : (
        <ViewToggle view={view} onChange={setView} />
      )}

      {found.length > 0 && view === "table" && (
        <div className="list-table">
          <table>
            <thead>
              <tr>
                <th scope="col">Untuk</th>
                <th scope="col" className="text extra">Kantong</th>
                <th scope="col" className="text extra">Kategori</th>
                <th scope="col">Tanggal</th>
                <th scope="col">Jumlah</th>
              </tr>
            </thead>
            <tbody>
              {pager.shown.map((transaction) => {
                const pocket = pocketOf(transaction);
                return (
                  <tr key={transaction.id}>
                    <td>
                      <button
                        type="button"
                        className="row-button"
                        onClick={() => setEditing(transaction)}
                      >
                        {transaction.note}
                        <small className="brief">{pocket?.name}</small>
                      </button>
                    </td>
                    <td className="text extra">{pocket?.name}</td>
                    <td className="text extra">{pocket?.category.name}</td>
                    <td>{dayShort(transaction.date)}</td>
                    <td>{rupiah(transaction.amount)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {view === "card" &&
        [...days].map(([date, list]) => (
          <section key={date} className="day">
            <header>
              <h2>{dayName(date)}</h2>
              {/* The whole day, even when it continues on another page. */}
              <span>{rupiah(sum(found.filter((t) => t.date === date)))}</span>
            </header>
            <ul>
              {list.map((transaction) => {
                const pocket = pocketOf(transaction);
                return (
                  <li key={transaction.id}>
                    <button type="button" onClick={() => setEditing(transaction)}>
                      {pocket && <CategoryIcon category={pocket.category} />}
                      <span>
                        <strong>{transaction.note}</strong>
                        <small>{pocket?.name}</small>
                      </span>
                      <b>{rupiah(transaction.amount)}</b>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      <Pager {...pager} />

      {editing && (
        <TransactionDialog
          month={month}
          pockets={pockets}
          current={editing}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
