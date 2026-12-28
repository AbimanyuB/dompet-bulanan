import { ArrowDown, ArrowUp, Equal } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { api, useMonth, useAnalytics, useSave, type Pocket, type Recommendation, type TrendPoint } from "../api";
import { monthName, percent, rupiah, rupiahShort } from "../format";
import { CategoryIcon, ErrorText, PageState } from "../ui";

/** Splits a month's income into spent, set aside but unspent, and savings. */
function split(point: { income: number; spent: number; savings: number }) {
  const savings = Math.max(0, point.savings);
  return [
    { key: "spent", label: "Pengeluaran", value: point.spent },
    { key: "reserved", label: "Sisa budget", value: Math.max(0, point.income - point.spent - savings) },
    { key: "savings", label: "Tabungan", value: savings },
  ].filter((part) => part.value > 0);
}

function Legend({ reserved }: { reserved: boolean }) {
  return (
    <ul className="legend" aria-hidden="true">
      <li data-series="spent">Pengeluaran</li>
      {reserved && <li data-series="reserved">Sisa budget</li>}
      <li data-series="savings">Tabungan</li>
    </ul>
  );
}

export function Analytics({ month, pockets }: { month: string; pockets: Pocket[] }) {
  const monthQuery = useMonth(month);
  const query = useAnalytics(month);
  const data = query.data;
  const current = monthQuery.data;
  if (!data || !current)
    return (
      <PageState
        error={query.error ?? monthQuery.error}
        retry={() => {
          query.refetch();
          monthQuery.refetch();
        }}
      />
    );

  const parts = split({ income: current.income, spent: current.total_spent, savings: current.savings });
  const whole = parts.reduce((total, part) => total + part.value, 0);
  const byCategory = new Map<string, number>();
  for (const item of current.items) {
    const name = pockets.find((pocket) => pocket.id === item.pocket_id)?.category.name;
    if (name && item.spent > 0) byCategory.set(name, (byCategory.get(name) ?? 0) + item.spent);
  }
  const spending = [...byCategory]
    .map(([name, spent]) => ({ name, spent }))
    .sort((a, b) => b.spent - a.spent);
  const top = spending[0]?.spent ?? 1;

  return (
    <div className="page" inert={query.isPlaceholderData || monthQuery.isPlaceholderData}>
      <h1>Analitik {monthName(month)}</h1>

      <section className="card">
        <dl className="stats">
          <div>
            <dt>Total budget</dt>
            <dd>{rupiah(current.total_budget)}</dd>
            <dd className="note">{percent(current.total_budget, current.income)} dari pemasukan</dd>
          </div>
          <div>
            <dt>Pengeluaran</dt>
            <dd>{rupiah(current.total_spent)}</dd>
            <dd className="note">{percent(current.total_spent, current.income)} dari pemasukan</dd>
          </div>
          <div>
            <dt>{current.finished ? "Sisa untuk ditabung" : "Bisa ditabung"}</dt>
            <dd>{rupiah(current.available)}</dd>
            <dd className="note">
              {current.finished ? "Pemasukan dikurangi pengeluaran" : "Jika semua sisa budget terpakai"}
              {current.deposited > 0 && `, setelah disetor ${rupiah(current.deposited)}`}
            </dd>
          </div>
        </dl>
        {current.income > 0 ? (
          <>
            <div className="split" role="img" aria-label={parts.map((p) => `${p.label} ${rupiah(p.value)}`).join(", ")}>
              {parts.map((part) => (
                <span
                  key={part.key}
                  data-series={part.key}
                  style={{ flexGrow: part.value }}
                  title={`${part.label}: ${rupiah(part.value)}`}
                >
                  {part.value / whole >= 0.12 && percent(part.value, whole)}
                </span>
              ))}
            </div>
            <Legend reserved={parts.some((p) => p.key === "reserved")} />
          </>
        ) : (
          <p>Isi pemasukan bulan ini di halaman Budget untuk melihat berapa yang bisa ditabung.</p>
        )}
      </section>

      <Trend points={data.trend} />

      <section className="card">
        <h2>Pengeluaran per kategori</h2>
        {spending.length === 0 ? (
          <p>Belum ada pengeluaran bulan ini.</p>
        ) : (
          <ul className="bars">
            {spending.map((item) => (
                <li key={item.name}>
                  <span>{item.name}</span>
                  <span className="bar">
                    <i style={{ width: `${(item.spent / top) * 100}%` }} />
                  </span>
                  <b>{rupiah(item.spent)}</b>
                  <small>{percent(item.spent, current.total_spent)}</small>
                </li>
            ))}
          </ul>
        )}
      </section>

      <Recommendations key={month} month={month} data={data.recommendation} pockets={pockets} />
    </div>
  );
}

function Trend({ points }: { points: TrendPoint[] }) {
  const heights = points.map((p) => split(p).reduce((total, part) => total + part.value, 0));
  const highest = Math.max(...heights);
  if (highest === 0) return null;
  // A round axis maximum with a single midline, for example 0 / 10 jt / 20 jt.
  const magnitude = 10 ** Math.floor(Math.log10(highest));
  const max = [1, 1.5, 2, 3, 4, 5, 6, 8, 10].find((step) => step * magnitude >= highest)! * magnitude;
  const hasReserved = points.some((p) => split(p).some((part) => part.key === "reserved"));

  return (
    <section className="card">
      <h2>Enam bulan terakhir</h2>
      <Legend reserved={hasReserved} />
      <div className="trend">
        <div className="axis" aria-hidden="true">
          <span>{rupiahShort(max)}</span>
          <span>{rupiahShort(max / 2)}</span>
          <span>0</span>
        </div>
        <ul>
          {points.map((point) => (
            <li key={point.month} tabIndex={0}>
              <div className="column">
                {split(point)
                  .reverse()
                  .map((part) => (
                    <span
                      key={part.key}
                      data-series={part.key}
                      style={{ height: `${(part.value / max) * 100}%` }}
                    />
                  ))}
              </div>
              <span className="tick">{monthName(point.month, "short")}</span>
              <div className="tooltip" role="tooltip">
                <strong>{monthName(point.month)}</strong>
                <span data-series="spent">
                  <b>{rupiah(point.spent)}</b> pengeluaran
                </span>
                <span data-series="savings">
                  <b>{rupiah(point.savings)}</b> tabungan
                </span>
                <span>
                  <b>{rupiah(point.budget)}</b> budget
                </span>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <details className="table-view">
        <summary>Lihat sebagai tabel</summary>
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Tabel enam bulan">
          <table>
            <thead>
              <tr>
                <th scope="col">Bulan</th>
                <th scope="col">Pemasukan</th>
                <th scope="col">Budget</th>
                <th scope="col">Pengeluaran</th>
                <th scope="col">Tabungan</th>
              </tr>
            </thead>
            <tbody>
              {points.map((point) => (
                <tr key={point.month}>
                  <th scope="row">{monthName(point.month)}</th>
                  <td>{rupiah(point.income)}</td>
                  <td>{rupiah(point.budget)}</td>
                  <td>{rupiah(point.spent)}</td>
                  <td>{rupiah(point.savings)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

const ACTIONS = {
  increase: { icon: ArrowUp, label: "Naikkan" },
  decrease: { icon: ArrowDown, label: "Turunkan" },
  keep: { icon: Equal, label: "Tetap" },
};

function ApplyRecommendation({ month, target }: { month: string; target: string }) {
  const navigate = useNavigate();
  const save = useSave(
    (overwrite: boolean) => api(`/months/${month}/apply-recommendation`, "POST", { overwrite }),
    () => navigate(`/?bulan=${target}`),
  );
  const occupied = save.error && "status" in save.error && save.error.status === 428;
  return (
    <>
      <ErrorText
        error={occupied ? new Error(`${monthName(target)} sudah punya budget.`) : save.error}
      />
      <button
        type="button"
        className={occupied ? "button danger" : "button primary"}
        disabled={save.isPending}
        onClick={() => save.mutate(!!occupied)}
      >
        {occupied ? `Timpa budget ${monthName(target)}` : `Pakai untuk ${monthName(target)}`}
      </button>
    </>
  );
}

function Recommendations(props: { month: string; data: Recommendation; pockets: Pocket[] }) {
  const { data, pockets } = props;
  return (
    <section className="card">
      <h2>Rekomendasi untuk {monthName(data.target_month)}</h2>
      {data.items.length === 0 ? (
        <p>Isi budget atau catat pengeluaran bulan ini dulu untuk mendapat rekomendasi.</p>
      ) : (
        <>
          <p className="advice">
            Dengan total budget <strong>{rupiah(data.total_suggested)}</strong>
            {data.income === 0 ? (
              "."
            ) : data.projected_savings < 0 ? (
              <>
                , pengeluaran akan melebihi pemasukan{" "}
                <strong>{rupiah(-data.projected_savings)}</strong>. Pangkas kantong terbesar dulu.
              </>
            ) : (
              <>
                , perkiraan tabungan <strong>{rupiah(data.projected_savings)}</strong> (
                {percent(data.projected_savings, data.income)} dari pemasukan).{" "}
                {data.savings_gap > 0
                  ? `Pangkas ${rupiah(data.savings_gap)} lagi untuk mencapai target menabung 20%.`
                  : "Target menabung 20% tercapai."}
              </>
            )}
          </p>
          <ul className="recommendations">
            {data.items.map((item) => {
              const pocket = pockets.find((p) => p.id === item.pocket_id);
              const { icon: Icon, label } = ACTIONS[item.action];
              return (
                <li key={item.pocket_id}>
                  {pocket && <CategoryIcon category={pocket.category} />}
                  <span>
                    <strong>{pocket?.name}</strong>
                    <small>{item.reason}</small>
                  </span>
                  <span className="suggestion">
                    <small>
                      <Icon size={14} aria-hidden="true" /> {label}
                    </small>
                    <strong>{rupiah(item.suggested)}</strong>
                    {item.action !== "keep" && <small>dari {rupiah(item.budget)}</small>}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="note">
            {data.months_used.length > 0
              ? `Dihitung dari rata-rata ${data.months_used.map((m) => monthName(m)).join(", ")} ditambah cadangan 5%.`
              : "Belum ada bulan yang selesai, jadi saran masih mengikuti budget sekarang."}
            {data.in_progress && " Bulan ini belum selesai, jadi hanya bisa menaikkan saran."}
          </p>
          <ApplyRecommendation month={props.month} target={data.target_month} />
        </>
      )}
    </section>
  );
}
