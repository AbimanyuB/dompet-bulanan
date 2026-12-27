import { useState } from "react";
import { useMonth, type Category, type Transaction } from "../api";
import { TransactionDialog } from "../dialogs";
import { dayName, monthName, rupiah } from "../format";
import { CategoryIcon, PageState } from "../ui";

export function Transactions({ month, categories }: { month: string; categories: Category[] }) {
  const query = useMonth(month);
  const [filter, setFilter] = useState(0);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const data = query.data;
  if (!data) return <PageState error={query.error} retry={() => query.refetch()} />;

  const shown = data.transactions.filter((t) => !filter || t.category_id === filter);
  const days = new Map<string, Transaction[]>();
  for (const transaction of shown)
    days.set(transaction.date, [...(days.get(transaction.date) ?? []), transaction]);
  const sum = (list: Transaction[]) => list.reduce((total, t) => total + t.amount, 0);

  return (
    <div className="page" inert={query.isPlaceholderData}>
      <div className="section-head">
        <div>
          <h1>Transaksi</h1>
          <p>
            {shown.length} pengeluaran, total {rupiah(sum(shown))}
          </p>
        </div>
        <label className="filter">
          <span className="visually-hidden">Saring kategori</span>
          <select value={filter} onChange={(event) => setFilter(Number(event.target.value))}>
            <option value={0}>Semua kategori</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {shown.length === 0 && (
        <div className="empty">
          <h3>Belum ada pengeluaran</h3>
          <p>
            Pengeluaran {monthName(month)} {filter ? "di kategori ini " : ""}akan muncul di sini
            setelah dicatat.
          </p>
        </div>
      )}

      {[...days].map(([date, list]) => (
        <section key={date} className="day">
          <header>
            <h2>{dayName(date)}</h2>
            <span>{rupiah(sum(list))}</span>
          </header>
          <ul>
            {list.map((transaction) => {
              const category = categories.find((c) => c.id === transaction.category_id);
              return (
                <li key={transaction.id}>
                  <button type="button" onClick={() => setEditing(transaction)}>
                    {category && <CategoryIcon category={category} />}
                    <span>
                      <strong>{transaction.note}</strong>
                      <small>{category?.name}</small>
                    </span>
                    <b>{rupiah(transaction.amount)}</b>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {editing && (
        <TransactionDialog
          month={month}
          categories={categories}
          current={editing}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
