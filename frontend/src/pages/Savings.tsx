import { CircleCheck, Circle, PiggyBank, Plus } from "lucide-react";
import { useState } from "react";
import { useGoals, useMonth, type Deposit, type Goal } from "../api";
import { DepositDialog, GoalDialog } from "../dialogs";
import { dayFull, dayShort, monthName, percent, rupiah, today } from "../format";
import { Dialog, Meter, Pager, PageState, usePager, useView, ViewToggle } from "../ui";

type Open = { kind: "add" } | { kind: "edit"; goal: Goal } | { kind: "deposit"; goal: Goal; deposit?: Deposit; withdrawal: boolean };

/** What to do next: the monthly amount that reaches the target on time, if there is a date. */
function plan(goal: Goal): string {
  const missing = goal.target - goal.saved;
  if (missing <= 0) return "Target tercapai";
  if (!goal.target_date) return `Kurang ${rupiah(missing)}`;
  if (goal.target_date < today()) return `Lewat tanggal target, kurang ${rupiah(missing)}`;
  const [year = 0, month = 0] = goal.target_date.split("-").map(Number);
  const now = new Date();
  const months = Math.max(1, (year - now.getFullYear()) * 12 + month - now.getMonth() - 1);
  return `Setor ${rupiah(Math.ceil(missing / months))} per bulan sampai ${dayFull(goal.target_date)}`;
}

function nextMilestone(goal: Goal): string {
  const next = goal.milestones.find((milestone) => milestone.amount > goal.saved);
  if (next) return `Berikutnya: ${next.name}, ${rupiah(next.amount)}`;
  return goal.milestones.length > 0 ? "Semua milestone tercapai" : "Belum ada milestone";
}

function GoalMeter({ goal }: { goal: Goal }) {
  return (
    <span className="goal-meter">
      <Meter spent={Math.min(goal.saved, goal.target)} budget={goal.target} label={`${goal.name} terkumpul`} />
      {goal.milestones
        .filter((milestone) => milestone.amount < goal.target)
        .map((milestone, index) => (
          <i key={index} style={{ left: `${(milestone.amount / goal.target) * 100}%` }} />
        ))}
    </span>
  );
}

export function Savings({ month }: { month: string }) {
  const query = useGoals();
  const monthData = useMonth(month).data;
  const [view, setView] = useView();
  const [detailId, setDetailId] = useState<number | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const goals = query.data ?? [];
  const pager = usePager(goals, 8);
  if (!query.data) return <PageState error={query.error} retry={() => query.refetch()} />;

  const total = goals.reduce((sum, goal) => sum + goal.saved, 0);
  const target = goals.reduce((sum, goal) => sum + goal.target, 0);
  const detail = goals.find((goal) => goal.id === detailId);

  return (
    <div className="page">
      <h1 className="visually-hidden">Tabungan</h1>
      <section className="summary" aria-label="Ringkasan tabungan">
        <div className="summary-main">
          <p>Total tabungan</p>
          <strong className="hero-figure">{rupiah(total)}</strong>
          <p>
            {goals.length > 0
              ? `${percent(total, target)} dari semua target (${rupiah(target)})`
              : "Terpisah dari budget, jadi setoran tidak dihitung sebagai pengeluaran."}
          </p>
        </div>
        <dl>
          <div>
            <dt>Disetor {monthName(month)}</dt>
            <dd>{monthData?.month === month ? rupiah(monthData.deposited) : "…"}</dd>
          </div>
          <div>
            <dt>Masih bisa ditabung</dt>
            <dd>{monthData?.month === month ? rupiah(monthData.available) : "…"}</dd>
          </div>
        </dl>
      </section>

      <div className="section-head">
        <h2>Tujuan menabung</h2>
        <div>
          <button type="button" className="button" onClick={() => setOpen({ kind: "add" })}>
            <Plus size={18} aria-hidden="true" />
            Tabungan
          </button>
        </div>
      </div>

      {goals.length === 0 ? (
        <div className="empty">
          <h3>Belum ada tabungan</h3>
          <p>Buat satu tujuan dengan target, lalu bagi jadi milestone supaya terasa dekat.</p>
          <button type="button" className="button primary" onClick={() => setOpen({ kind: "add" })}>
            <Plus size={18} aria-hidden="true" />
            Buat tabungan pertama
          </button>
        </div>
      ) : (
        <ViewToggle view={view} onChange={setView} />
      )}

      {goals.length > 0 &&
        (view === "card" ? (
          <ul className="card-list">
            {pager.shown.map((goal) => (
              <li key={goal.id}>
                <button type="button" className="item-card" onClick={() => setDetailId(goal.id)}>
                  <GoalIcon />
                  <span className="item-name">
                    <strong>{goal.name}</strong>
                    <small>dari {rupiah(goal.target)}</small>
                  </span>
                  <span className="item-side">
                    <small>{percent(goal.saved, goal.target)}</small>
                    <strong>{rupiah(goal.saved)}</strong>
                  </span>
                  <GoalMeter goal={goal} />
                  <small className="wide">
                    {nextMilestone(goal)}
                    <br />
                    {plan(goal)}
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
                  <th scope="col">Tabungan</th>
                  <th scope="col">Terkumpul</th>
                  <th scope="col">Target</th>
                  <th scope="col" className="extra">Progres</th>
                  <th scope="col" className="text extra">Milestone</th>
                </tr>
              </thead>
              <tbody>
                {pager.shown.map((goal) => (
                  <tr key={goal.id}>
                    <td>
                      <button type="button" className="row-button" onClick={() => setDetailId(goal.id)}>
                        {goal.name}
                      </button>
                    </td>
                    <td>{rupiah(goal.saved)}</td>
                    <td>{rupiah(goal.target)}</td>
                    <td className="extra">{percent(goal.saved, goal.target)}</td>
                    <td className="text extra">{nextMilestone(goal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      <Pager {...pager} />

      {detail && <GoalDetail goal={detail} onOpen={setOpen} onClose={() => setDetailId(null)} />}
      {open?.kind === "add" && <GoalDialog onClose={() => setOpen(null)} />}
      {open?.kind === "edit" && (
        <GoalDialog
          current={open.goal}
          onClose={() => setOpen(null)}
          onDeleted={() => {
            setOpen(null);
            setDetailId(null);
          }}
        />
      )}
      {open?.kind === "deposit" && (
        <DepositDialog
          goal={open.goal}
          current={open.deposit}
          withdrawal={open.withdrawal}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

function GoalIcon() {
  return (
    <span className="chip" data-color="butter" aria-hidden="true">
      <PiggyBank size={20} />
    </span>
  );
}

function GoalDetail(props: { goal: Goal; onOpen: (dialog: Open) => void; onClose: () => void }) {
  const { goal, onOpen } = props;
  const pager = usePager(goal.deposits, 5);
  return (
    <Dialog title={goal.name} busy={false} onClose={props.onClose}>
      <div className="detail-head">
        <GoalIcon />
        <span className="item-name">
          <strong>{rupiah(goal.saved)}</strong>
          <small>dari {rupiah(goal.target)}</small>
        </span>
        <strong>{percent(goal.saved, goal.target)}</strong>
        <GoalMeter goal={goal} />
      </div>
      <p>{plan(goal)}</p>
      {goal.milestones.length > 0 && (
        <section>
          <h3>Milestone</h3>
          <ul className="milestones">
            {goal.milestones.map((milestone, index) => {
              const done = goal.saved >= milestone.amount;
              const Icon = done ? CircleCheck : Circle;
              return (
                <li key={index} data-done={done || undefined}>
                  <Icon size={20} aria-hidden="true" />
                  <span>
                    {milestone.name}
                    <span className="visually-hidden">{done ? ", tercapai" : ", belum"}</span>
                  </span>
                  <b>{rupiah(milestone.amount)}</b>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <section>
        <h3>Riwayat</h3>
        {goal.deposits.length === 0 ? (
          <p className="empty-note">Belum ada setoran.</p>
        ) : (
          <ul className={pager.pages > 1 ? "mini-list detail-list" : "mini-list"}>
            {pager.shown.map((deposit) => (
              <li key={deposit.id}>
                <button type="button" onClick={() => onOpen({ kind: "deposit", goal, deposit, withdrawal: deposit.withdrawal })}>
                  <time dateTime={deposit.date}>{dayShort(deposit.date)}</time>
                  <span>{deposit.note}</span>
                  <b>{rupiah(deposit.withdrawal ? -deposit.amount : deposit.amount)}</b>
                </button>
              </li>
            ))}
          </ul>
        )}
        <Pager {...pager} />
      </section>
      <div className="actions">
        <button type="button" className="button" onClick={() => onOpen({ kind: "edit", goal })}>
          Ubah target
        </button>
        {goal.saved > 0 && (
          <button
            type="button"
            className="button"
            onClick={() => onOpen({ kind: "deposit", goal, withdrawal: true })}
          >
            Ambil
          </button>
        )}
        <button
          type="button"
          className="button primary"
          onClick={() => onOpen({ kind: "deposit", goal, withdrawal: false })}
        >
          Setor
        </button>
      </div>
    </Dialog>
  );
}
