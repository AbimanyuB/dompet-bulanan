import { Copy, Pencil, Plus, Shapes, TriangleAlert } from "lucide-react";
import { useState } from "react";
import {
  api, useMonth, useSave, type BudgetItem, type Category, type Pocket, type Transaction,
} from "../api";
import {
  CategoriesDialog, DuplicateDialog, IncomeDialog, PocketDialog, TransactionDialog,
} from "../dialogs";
import { dayShort, monthName, percent, rupiah, shiftMonth } from "../format";
import {
  CategoryIcon, Dialog, ErrorText, Meter, Pager, PageState, usePager, useView, ViewToggle,
} from "../ui";

type Row = BudgetItem & { pocket: Pocket; remaining: number };
type Open =
  | { kind: "income" | "add" | "duplicate" | "categories" }
  | { kind: "pocket"; row: Row }
  | { kind: "spend"; pocketId: number }
  | { kind: "transaction"; transaction: Transaction };

export function Budget(props: {
  month: string;
  setMonth: (month: string) => void;
  categories: Category[];
  pockets: Pocket[];
}) {
  const { month, categories, pockets } = props;
  const query = useMonth(month);
  const [view, setView] = useView();
  const [open, setOpen] = useState<Open | null>(null);
  const [detailId, setDetailId] = useState<number | null>(null);
  // Browser Back must not carry an open dialog, and what was typed, to another month.
  const [shownMonth, setShownMonth] = useState(month);
  if (shownMonth !== month) {
    setShownMonth(month);
    setOpen(null);
    setDetailId(null);
  }
  const close = () => setOpen(null);
  const previous = shiftMonth(month, -1);
  const copyPrevious = useSave((target: string) =>
    api(`/months/${shiftMonth(target, -1)}/duplicate`, "POST", { target }),
  );

  const data = query.data;
  // `pockets` is already in display order: by category, then by name.
  const rows = pockets.flatMap<Row>((pocket) => {
    const item = data?.items.find((i) => i.pocket_id === pocket.id);
    return item ? [{ ...item, pocket, remaining: item.budget - item.spent }] : [];
  });
  const pager = usePager(rows, 12, month);
  if (!data) return <PageState error={query.error} retry={() => query.refetch()} />;

  const left = data.total_budget - data.total_spent;
  const hasBudget = rows.some((row) => row.budgeted);
  const detailRow = rows.find((row) => row.pocket_id === detailId);
  const showDetail = (row: Row) => setDetailId(row.pocket_id);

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
            <dt>{data.finished ? "Sisa untuk ditabung" : "Bisa ditabung"}</dt>
            <dd>{rupiah(data.savings)}</dd>
          </div>
        </dl>
      </section>

      <div className="section-head">
        <h2>Kantong</h2>
        <div>
          <button type="button" className="button" onClick={() => setOpen({ kind: "categories" })}>
            <Shapes size={18} aria-hidden="true" />
            Kategori
          </button>
          {hasBudget && (
            <button type="button" className="button" onClick={() => setOpen({ kind: "duplicate" })}>
              <Copy size={18} aria-hidden="true" />
              Duplikat
            </button>
          )}
          <button
            type="button"
            className="button"
            disabled={categories.length === 0}
            onClick={() => setOpen({ kind: "add" })}
          >
            <Plus size={18} aria-hidden="true" />
            Kantong
          </button>
        </div>
      </div>

      {!hasBudget && (
        <div className="empty">
          <h3>Belum ada kantong untuk {monthName(month)}</h3>
          <p>Salin rencana bulan lalu supaya tidak mengisi dari awal, atau buat satu per satu.</p>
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

      {rows.length > 0 && <ViewToggle view={view} onChange={setView} />}
      {rows.length > 0 &&
        (view === "card" ? (
          <ul className="card-list">
            {pager.shown.map((row) => (
              <li key={row.pocket_id}>
                <button type="button" className="item-card" onClick={() => showDetail(row)}>
                  <CategoryIcon category={row.pocket.category} />
                  <span className="item-name">
                    <strong>{row.pocket.name}</strong>
                    <small>{row.pocket.category.name}</small>
                  </span>
                  <Remaining row={row} />
                  <Meter
                    spent={row.spent}
                    budget={row.budget}
                    label={`${row.pocket.name} terpakai`}
                  />
                  <small className="wide">{usage(row)}</small>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="list-table">
            <table>
              <thead>
                <tr>
                  <th scope="col">Kantong</th>
                  <th scope="col" className="text extra">Kategori</th>
                  <th scope="col" className="extra">Budget</th>
                  <th scope="col">Terpakai</th>
                  <th scope="col">Sisa</th>
                  <th scope="col" className="extra">Pemakaian</th>
                </tr>
              </thead>
              <tbody>
                {pager.shown.map((row) => (
                  <tr key={row.pocket_id}>
                    <td>
                      <button type="button" className="row-button" onClick={() => showDetail(row)}>
                        {row.pocket.name}
                        <small className="brief">{row.pocket.category.name}</small>
                      </button>
                    </td>
                    <td className="text extra">{row.pocket.category.name}</td>
                    <td className="extra">{row.budgeted ? rupiah(row.budget) : "Tanpa budget"}</td>
                    <td>{rupiah(row.spent)}</td>
                    <td data-over={row.remaining < 0 || undefined}>{rupiah(row.remaining)}</td>
                    <td className="extra">
                      <Meter
                        spent={row.spent}
                        budget={row.budget}
                        label={`${row.pocket.name} terpakai`}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      <Pager {...pager} />

      {detailRow && (
        <PocketDetail
          row={detailRow}
          transactions={data.transactions.filter((t) => t.pocket_id === detailRow.pocket_id)}
          onOpen={setOpen}
          onClose={() => setDetailId(null)}
        />
      )}
      {open?.kind === "income" && (
        <IncomeDialog month={month} income={data.income} onClose={close} />
      )}
      {open?.kind === "add" && (
        <PocketDialog month={month} categories={categories} onClose={close} />
      )}
      {open?.kind === "pocket" && (
        <PocketDialog
          month={month}
          categories={categories}
          current={{
            pocket: open.row.pocket,
            amount: open.row.budget,
            budgeted: open.row.budgeted,
          }}
          onClose={close}
        />
      )}
      {open?.kind === "spend" && (
        <TransactionDialog
          month={month}
          pockets={pockets}
          pocketId={open.pocketId}
          onClose={close}
        />
      )}
      {open?.kind === "transaction" && (
        <TransactionDialog
          month={month}
          pockets={pockets}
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

const usage = (row: Row) =>
  row.budgeted
    ? `Terpakai ${rupiah(row.spent)} dari ${rupiah(row.budget)}`
    : `Terpakai ${rupiah(row.spent)}, tanpa budget`;

function Remaining({ row }: { row: Row }) {
  const over = row.remaining < 0;
  return (
    <span className="item-side" data-over={over || undefined}>
      <small>
        {over && <TriangleAlert size={14} aria-hidden="true" />}
        {over ? "Lewat" : "Sisa"}
      </small>
      <strong>{rupiah(Math.abs(row.remaining))}</strong>
    </span>
  );
}

function PocketDetail(props: {
  row: Row;
  transactions: Transaction[];
  onOpen: (dialog: Open) => void;
  onClose: () => void;
}) {
  const { row, transactions, onOpen } = props;
  const pager = usePager(transactions, 5);
  return (
    <Dialog title={row.pocket.name} busy={false} onClose={props.onClose}>
      <div className="detail-head">
        <CategoryIcon category={row.pocket.category} />
        <span className="item-name">
          <strong>{row.pocket.category.name}</strong>
          <small>{usage(row)}</small>
        </span>
        <Remaining row={row} />
        <Meter spent={row.spent} budget={row.budget} label="Terpakai" />
      </div>
      {transactions.length === 0 ? (
        <p className="empty-note">Belum ada pengeluaran dari kantong ini.</p>
      ) : (
        <ul className={pager.pages > 1 ? "mini-list detail-list" : "mini-list"}>
          {pager.shown.map((transaction) => (
            <li key={transaction.id}>
              <button type="button" onClick={() => onOpen({ kind: "transaction", transaction })}>
                <time dateTime={transaction.date}>{dayShort(transaction.date)}</time>
                <span>{transaction.note}</span>
                <b>{rupiah(transaction.amount)}</b>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Pager {...pager} />
      <div className="actions">
        <button type="button" className="button" onClick={() => onOpen({ kind: "pocket", row })}>
          {row.budgeted ? "Ubah kantong" : "Beri budget"}
        </button>
        <button
          type="button"
          className="button primary"
          onClick={() => onOpen({ kind: "spend", pocketId: row.pocket_id })}
        >
          Catat pengeluaran
        </button>
      </div>
    </Dialog>
  );
}
