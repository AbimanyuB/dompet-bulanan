import { ChevronDown, Copy, Pencil, Plus, Shapes, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { api, useMonth, useSave, type BudgetItem, type Category, type Transaction } from "../api";
import {
  BudgetDialog, CategoriesDialog, DuplicateDialog, IncomeDialog, TransactionDialog,
} from "../dialogs";
import { dayShort, monthName, percent, rupiah, shiftMonth } from "../format";
import { CategoryIcon, ErrorText, Meter, PageState } from "../ui";

type Open =
  | { kind: "income" | "add" | "duplicate" | "categories" }
  | { kind: "budget"; item: BudgetItem }
  | { kind: "spend"; categoryId: number }
  | { kind: "transaction"; transaction: Transaction };

export function Budget(props: {
  month: string;
  setMonth: (month: string) => void;
  categories: Category[];
}) {
  const { month, categories } = props;
  const query = useMonth(month);
  // Tied to its month: browser Back must not carry a dialog's values to another month.
  const [opened, setOpened] = useState<{ month: string; dialog: Open } | null>(null);
  const open = opened?.month === month ? opened.dialog : null;
  const setOpen = (dialog: Open | null) => setOpened(dialog && { month, dialog });
  const close = () => setOpen(null);
  const previous = shiftMonth(month, -1);
  const copyPrevious = useSave((target: string) =>
    api(`/months/${shiftMonth(target, -1)}/duplicate`, "POST", { target }),
  );

  const data = query.data;
  if (!data) return <PageState error={query.error} retry={() => query.refetch()} />;

  const left = data.total_budget - data.total_spent;
  const budgeted = new Set(data.items.filter((i) => i.budgeted).map((i) => i.category_id));
  const unbudgeted = categories.filter((category) => !budgeted.has(category.id));

  return (
    <div className="page" inert={query.isPlaceholderData}>
      <h1 className="visually-hidden">Budget {monthName(month)}</h1>

      <section className="summary" aria-label="Ringkasan">
        <div className="summary-main">
          <p>{left < 0 ? "Lewat budget" : "Sisa budget"}</p>
          <strong className="hero-figure">{rupiah(Math.abs(left))}</strong>
          <Meter spent={data.total_spent} budget={data.total_budget} label="Budget terpakai" />
          <p>
            Terpakai {rupiah(data.total_spent)} dari {rupiah(data.total_budget)} (
            {percent(data.total_spent, data.total_budget)})
          </p>
        </div>
        <dl>
          <div>
            <dt>Pemasukan</dt>
            <dd>
              {rupiah(data.income)}
              <button
                type="button"
                className="icon-button"
                aria-label="Ubah pemasukan"
                onClick={() => setOpen({ kind: "income" })}
              >
                <Pencil size={16} aria-hidden="true" />
              </button>
            </dd>
          </div>
          <div>
            <dt>Total budget</dt>
            <dd>{rupiah(data.total_budget)}</dd>
          </div>
          <div>
            <dt>{data.finished ? "Berhasil ditabung" : "Bisa ditabung"}</dt>
            <dd>{rupiah(data.savings)}</dd>
          </div>
        </dl>
      </section>

      <div className="section-head">
        <h2>Per kategori</h2>
        <div>
          <button type="button" className="button" onClick={() => setOpen({ kind: "categories" })}>
            <Shapes size={18} aria-hidden="true" />
            Kategori
          </button>
          {budgeted.size > 0 && (
            <button type="button" className="button" onClick={() => setOpen({ kind: "duplicate" })}>
              <Copy size={18} aria-hidden="true" />
              Duplikat
            </button>
          )}
          <button type="button" className="button" aria-label="Tambah budget" onClick={() => setOpen({ kind: "add" })}>
            <Plus size={18} aria-hidden="true" />
            Tambah
          </button>
        </div>
      </div>

      {budgeted.size === 0 && (
        <div className="empty">
          <h3>Belum ada budget untuk {monthName(month)}</h3>
          <p>Salin rencana bulan lalu supaya tidak mengisi dari awal, atau tambah satu per satu.</p>
          <ErrorText error={copyPrevious.variables === month ? copyPrevious.error : null} />
          <button
            type="button"
            className="button primary"
            disabled={copyPrevious.isPending}
            onClick={() => copyPrevious.mutate(month)}
          >
            <Copy size={18} aria-hidden="true" />
            Salin dari {monthName(previous)}
          </button>
        </div>
      )}

      <ul className="budget-list">
        {data.items.map((item) => {
          const category = categories.find((c) => c.id === item.category_id);
          if (!category) return null;
          const remaining = item.budget - item.spent;
          const transactions = data.transactions.filter((t) => t.category_id === category.id);
          return (
            <li key={category.id}>
              <details>
                <summary>
                  <CategoryIcon category={category} />
                  <span className="budget-name">
                    <strong>{category.name}</strong>
                    <small>
                      {rupiah(item.spent)}{" "}
                      {item.budgeted ? `dari ${rupiah(item.budget)}` : "tanpa budget"}
                    </small>
                  </span>
                  <span className="budget-left" data-over={remaining < 0 || undefined}>
                    <small>
                      {remaining < 0 && <TriangleAlert size={14} aria-hidden="true" />}
                      {remaining < 0 ? "Lewat" : "Sisa"}
                    </small>
                    <strong>{rupiah(Math.abs(remaining))}</strong>
                  </span>
                  <ChevronDown className="chevron" size={18} aria-hidden="true" />
                  <Meter spent={item.spent} budget={item.budget} label={`${category.name} terpakai`} />
                </summary>
                <div className="budget-detail">
                  {transactions.length === 0 ? (
                    <p>Belum ada pengeluaran di kategori ini.</p>
                  ) : (
                    <ul className="mini-list">
                      {transactions.map((transaction) => (
                        <li key={transaction.id}>
                          <button
                            type="button"
                            onClick={() => setOpen({ kind: "transaction", transaction })}
                          >
                            <time dateTime={transaction.date}>{dayShort(transaction.date)}</time>
                            <span>{transaction.note}</span>
                            <b>{rupiah(transaction.amount)}</b>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="actions">
                    <button
                      type="button"
                      className="button"
                      onClick={() => setOpen({ kind: "budget", item })}
                    >
                      {item.budgeted ? "Ubah budget" : "Beri budget"}
                    </button>
                    <button
                      type="button"
                      className="button"
                      onClick={() => setOpen({ kind: "spend", categoryId: category.id })}
                    >
                      Catat pengeluaran
                    </button>
                  </div>
                </div>
              </details>
            </li>
          );
        })}
      </ul>

      {open?.kind === "income" && (
        <IncomeDialog month={month} income={data.income} onClose={close} />
      )}
      {open?.kind === "add" && (
        <BudgetDialog month={month} categories={unbudgeted} onClose={close} />
      )}
      {open?.kind === "budget" && (
        <BudgetDialog
          month={month}
          categories={categories}
          current={
            open.item.budgeted
              ? { category_id: open.item.category_id, amount: open.item.budget }
              : undefined
          }
          initialCategoryId={open.item.category_id}
          onClose={close}
        />
      )}
      {open?.kind === "spend" && (
        <TransactionDialog
          month={month}
          categories={categories}
          categoryId={open.categoryId}
          onClose={close}
        />
      )}
      {open?.kind === "transaction" && (
        <TransactionDialog
          month={month}
          categories={categories}
          current={open.transaction}
          onClose={close}
        />
      )}
      {open?.kind === "duplicate" && (
        <DuplicateDialog
          month={month}
          total={data.total_budget}
          onClose={close}
          onDone={(target) => {
            close();
            props.setMonth(target);
          }}
        />
      )}
      {open?.kind === "categories" && (
        <CategoriesDialog categories={categories} onClose={close} />
      )}
    </div>
  );
}
