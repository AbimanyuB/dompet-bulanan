import { CalendarClock, CircleCheck, Copy, Pencil, Plus, Shapes, TriangleAlert } from "lucide-react";
import { useState } from "react";
import {
  api, useMonth, useSave, type BudgetItem, type Category, type MonthData, type Pending, type Pocket, type Transaction,
} from "../api";
import {
  CategoriesDialog, DuplicateDialog, IncomeDialog, PocketDialog, RemovePocketDialog, TransactionDialog,
} from "../dialogs";
import { dayShort, daysUntil, monthName, percent, rupiah, shiftMonth, today } from "../format";
import { InstallHint } from "../InstallHint";
import { TransferDialog } from "../TransferDialog";
import {
  CategoryIcon, Dialog, ErrorText, Meter, Pager, PageState, usePager, useView, ViewToggle,
} from "../ui";

type Row = BudgetItem & { pocket: Pocket; remaining: number; pace: string | null };
type Open =
  | { kind: "income" | "add" | "duplicate" | "categories" }
  | { kind: "pocket" | "remove"; row: Row }
  | { kind: "spend" | "transfer"; pocketId: number }
  | { kind: "pending"; pending: Pending }
  | { kind: "transaction"; transaction: Transaction };

const CONDITIONS: Record<string, { label: string; test: (row: Row) => boolean }> = {
  over: { label: "Lewat budget", test: (row) => row.remaining < 0 },
  low: {
    label: "Sisa 15% atau kurang",
    test: (row) => row.budget > 0 && row.remaining >= 0 && row.spent >= row.budget * 0.85,
  },
  unused: { label: "Belum dipakai", test: (row) => row.spent === 0 },
};

/** The filter is "" for everything, a key of CONDITIONS, or "c3" for a category. */
function matches(row: Row, text: string, filter: string): boolean {
  const { name, category } = row.pocket;
  return (
    `${name} ${category.name}`.toLowerCase().includes(text.trim().toLowerCase()) &&
    (!filter || (CONDITIONS[filter]?.test(row) ?? filter === `c${category.id}`))
  );
}

export function Budget(props: {
  month: string;
  setMonth: (month: string) => void;
  categories: Category[];
  pockets: Pocket[];
}) {
  const { month, categories, pockets } = props;
  const query = useMonth(month);
  const [view, setView] = useView();
  const [text, setText] = useState("");
  const [filter, setFilter] = useState("");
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

  const previousData = useMonth(previous).data;

  const data = query.data;
  // `pockets` is already in display order: by category, then by name.
  const rows = pockets.flatMap<Row>((pocket) => {
    const item = data?.items.find((i) => i.pocket_id === pocket.id);
    if (!data || !item) return [];
    const remaining = item.budget - item.spent;
    return [{ ...item, pocket, remaining, pace: pace(data, pocket.id, remaining) }];
  });
  const shown = rows.filter((row) => matches(row, text, filter));
  const finding = text.trim() !== "" || filter !== "";
  if (!data) return <PageState error={query.error} retry={() => query.refetch()} />;

  const left = data.total_budget - data.total_spent;
  const hasBudget = rows.some((row) => row.budgeted);
  // Unknown until the previous month has loaded, so neither suggestion flashes by.
  const copyable =
    previousData?.month === previous ? previousData.items.some((item) => item.budgeted) : null;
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
          {data.deposited !== 0 && (
            <div>
              <dt>{data.deposited > 0 ? "Sudah disetor ke tabungan" : "Diambil dari tabungan"}</dt>
              <dd>{rupiah(Math.abs(data.deposited))}</dd>
            </div>
          )}
          <div>
            <dt>{data.finished ? "Sisa untuk ditabung" : "Bisa ditabung"}</dt>
            <dd>{rupiah(data.available)}</dd>
          </div>
        </dl>
      </section>

      <InstallHint />
      {copyable === false && data.current && <FirstSteps data={data} onOpen={setOpen} />}
      <DueExpenses data={data} pockets={pockets} onOpen={setOpen} />
      {data.current && <Warnings data={data} rows={rows} onPick={showDetail} />}

      <div className="section-head">
        <h2>Kantong</h2>
        {rows.length > 0 && <ViewToggle view={view} onChange={setView} />}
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

      {!hasBudget && copyable === false && !data.current && (
        <div className="empty">
          <h3>Belum ada kantong untuk {monthName(month)}</h3>
          <p>Tekan + Kantong untuk mulai membagi budget bulan ini.</p>
        </div>
      )}
      {!hasBudget && copyable && (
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

      {rows.length > 0 && (
        <section className="pocket-list" aria-label="Daftar kantong" data-finding={finding || undefined}>
          <div className="filters pocket-filters">
            <label>
              <span className="visually-hidden">Cari kantong atau kategori</span>
              <input
                type="search"
                maxLength={60}
                placeholder="Cari kantong"
                value={text}
                onChange={(event) => setText(event.target.value)}
                // Leaves room for the results above a phone keyboard.
                onFocus={(event) => event.target.closest(".pocket-list")?.scrollIntoView()}
              />
            </label>
            <label className="filter">
              <span className="visually-hidden">Saring kantong</span>
              <select value={filter} onChange={(event) => setFilter(event.target.value)}>
                <option value="">Semua</option>
                <optgroup label="Kondisi">
                  {Object.entries(CONDITIONS).map(([key, { label }]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Kategori">
                  {categories.map((category) => (
                    <option key={category.id} value={`c${category.id}`}>
                      {category.name}
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>
            <p className="note" role="status">
              {finding && `${shown.length} dari ${rows.length} kantong`}
            </p>
          </div>
          {shown.length === 0 && (
            <div className="empty">
              <h3>Tidak ada kantong yang cocok</h3>
              <button
                type="button"
                className="button"
                onClick={() => {
                  setText("");
                  setFilter("");
                }}
              >
                Tampilkan semua kantong
              </button>
            </div>
          )}
          {shown.length > 0 &&
            (view === "card" ? (
              <ul className="card-list">
                {shown.map((row) => (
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
                      <small className="wide">
                        {usage(row)}
                        {row.pace && (
                          <>
                            <br />
                            {row.pace}
                          </>
                        )}
                      </small>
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
                    {shown.map((row) => (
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
        </section>
      )}

      {detailRow && (
        <PocketDetail
          row={detailRow}
          transactions={data.transactions.filter((t) => t.pocket_id === detailRow.pocket_id)}
          onOpen={setOpen}
          onClose={() => setDetailId(null)}
        />
      )}
      {open?.kind === "income" && (
        <IncomeDialog month={month} sources={data.sources} onClose={close} />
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
      {open?.kind === "remove" && (
        <RemovePocketDialog
          month={month}
          pocket={open.row.pocket}
          transactions={data.transactions.filter((t) => t.pocket_id === open.row.pocket_id)}
          onClose={close}
          onRemoved={() => {
            close();
            setDetailId(null);
          }}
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
      {open?.kind === "pending" && (
        <TransactionDialog month={month} pockets={pockets} pending={open.pending} onClose={close} />
      )}
      {open?.kind === "transfer" && (
        <TransferDialog
          month={month}
          pocketId={open.pocketId}
          pockets={pockets}
          items={data.items}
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

/** What is safe to spend per week, after setting aside monthly expenses still to come. */
function pace(data: MonthData, pocketId: number, remaining: number): string | null {
  if (!data.current) return null;
  const reserved = data.pending
    .filter((item) => item.pocket_id === pocketId)
    .reduce((sum, item) => sum + item.amount, 0);
  const free = remaining - reserved;
  const days = daysUntil(data.end);
  const amount = days > 7 ? Math.floor((free / days) * 7 / 1000) * 1000 : free;
  if (amount <= 0) return null;
  return days > 7
    ? `Aman ${rupiah(amount)} per minggu`
    : `Aman ${rupiah(amount)} sampai ${dayShort(data.end)}`;
}

/** Shown while there is no earlier month to build on, until each step is done once. */
function FirstSteps({ data, onOpen }: { data: MonthData; onOpen: (dialog: Open) => void }) {
  const pocket = data.items.find((item) => item.budgeted);
  const steps: { label: string; hint: string; done: boolean; open: Open | null }[] = [
    {
      label: "Isi pemasukan",
      hint: "Gaji dan uang lain yang masuk bulan ini.",
      done: data.income > 0,
      open: { kind: "income" },
    },
    {
      label: "Buat kantong",
      hint: "Misalnya Masak mingguan di kategori Makan & minum.",
      done: !!pocket,
      open: { kind: "add" },
    },
    {
      label: "Catat pengeluaran pertama",
      hint: "Sisa kantongnya langsung berkurang.",
      done: data.transactions.length > 0,
      open: pocket ? { kind: "spend", pocketId: pocket.pocket_id } : null,
    },
  ];
  const next = steps.find((step) => !step.done);
  if (!next) return null;
  return (
    <section className="notice" aria-labelledby="first-steps">
      <h2 id="first-steps">Mulai dalam 3 langkah</h2>
      <ol className="steps">
        {steps.map((step, index) => (
          <li key={step.label} data-done={step.done || undefined}>
            {step.done ? (
              <CircleCheck size={24} aria-hidden="true" />
            ) : (
              <span className="step-number" aria-hidden="true">
                {index + 1}
              </span>
            )}
            <span>
              <strong>{step.label}</strong>
              {step.done ? <small>Selesai</small> : <small>{step.hint}</small>}
            </span>
            {step === next && step.open && (
              <button
                type="button"
                className="button primary"
                aria-label={step.label}
                onClick={() => step.open && onOpen(step.open)}
              >
                Mulai
              </button>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

function DueExpenses(props: {
  data: MonthData;
  pockets: Pocket[];
  onOpen: (dialog: Open) => void;
}) {
  const due = props.data.pending.filter((item) => item.date <= today());
  const recordAll = useSave(() => api("/recurring/record", "POST"));
  if (due.length === 0) return null;
  return (
    <section className="notice" aria-label="Pengeluaran rutin">
      <h2>
        <CalendarClock size={20} aria-hidden="true" />
        {due.length} pengeluaran rutin menunggu dicatat
      </h2>
      <ul className="mini-list">
        {due.map((item) => (
          <li key={item.id}>
            <button type="button" onClick={() => props.onOpen({ kind: "pending", pending: item })}>
              <time dateTime={item.date}>{dayShort(item.date)}</time>
              <span>
                {item.note}
                <small>{props.pockets.find((p) => p.id === item.pocket_id)?.name}</small>
              </span>
              <b>{rupiah(item.amount)}</b>
            </button>
          </li>
        ))}
      </ul>
      <ErrorText error={recordAll.error} />
      <button
        type="button"
        className="button primary"
        disabled={recordAll.isPending}
        onClick={() => recordAll.mutate(undefined)}
      >
        Catat semua
      </button>
    </section>
  );
}

/** Pockets that are over, or nearly empty while much of the month is still to come. */
function Warnings(props: { data: MonthData; rows: Row[]; onPick: (row: Row) => void }) {
  const { start, end, transactions } = props.data;
  const daysLeft = daysUntil(end);
  const elapsed = 1 - daysLeft / (daysLeft - daysUntil(start) + 1);
  const early = (row: Row) => row.spent >= row.budget * Math.max(0.85, elapsed);
  // A pocket that only pays monthly bills is meant to run out.
  const onlyBills = (row: Row) =>
    transactions.every((t) => t.pocket_id !== row.pocket_id || t.recurring_id !== null);
  const warned = props.rows.filter(
    (row) =>
      row.budgeted &&
      (row.remaining < 0 ||
        (row.remaining > 0 && early(row) && !onlyBills(row))),
  );
  if (warned.length === 0) return null;
  return (
    <section className="notice" aria-label="Kantong yang perlu diperhatikan">
      <h2>
        <TriangleAlert size={20} aria-hidden="true" />
        Perlu diperhatikan
      </h2>
      <ul className="tags">
        {warned.map((row) => (
          <li key={row.pocket_id}>
            <button type="button" className="button" onClick={() => props.onPick(row)}>
              {row.pocket.name}{" "}
              {row.remaining < 0 ? `lewat ${rupiah(-row.remaining)}` : `sisa ${rupiah(row.remaining)}`}
            </button>
          </li>
        ))}
      </ul>
    </section>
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
      {row.pace && <p>{row.pace}</p>}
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
        <button
          type="button"
          className="button danger"
          onClick={() => onOpen({ kind: "remove", row })}
        >
          Hapus
        </button>
        <button type="button" className="button" onClick={() => onOpen({ kind: "pocket", row })}>
          {row.budgeted ? "Ubah kantong" : "Beri budget"}
        </button>
        <button
          type="button"
          className="button"
          onClick={() => onOpen({ kind: "transfer", pocketId: row.pocket_id })}
        >
          Pindah uang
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
