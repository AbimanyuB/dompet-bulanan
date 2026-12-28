import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { monthName, shiftMonth, today } from "./format";
import { Dialog } from "./ui";

const FIRST_YEAR = 2000;
const LAST_YEAR = 2099;
const YEARS = Array.from({ length: LAST_YEAR - FIRST_YEAR + 1 }, (_, index) => FIRST_YEAR + index);

/** Steps one month at a time, or opens a grid to jump to any month and year. */
export function MonthPicker(props: { month: string; onChange: (month: string) => void }) {
  const { month, onChange } = props;
  const [open, setOpen] = useState(false);
  return (
    <div className="month-switch">
      <button
        type="button"
        className="icon-button"
        aria-label="Bulan sebelumnya"
        disabled={month === `${FIRST_YEAR}-01`}
        onClick={() => onChange(shiftMonth(month, -1))}
      >
        <ChevronLeft size={20} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="month-button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <span className="visually-hidden">Pilih bulan, sekarang </span>
        <span aria-live="polite">{monthName(month)}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label="Bulan berikutnya"
        disabled={month === `${LAST_YEAR}-12`}
        onClick={() => onChange(shiftMonth(month, 1))}
      >
        <ChevronRight size={20} aria-hidden="true" />
      </button>
      {open && (
        <MonthDialog
          month={month}
          onClose={() => setOpen(false)}
          onPick={(next) => {
            setOpen(false);
            if (next !== month) onChange(next);
          }}
        />
      )}
    </div>
  );
}

function MonthDialog(props: {
  month: string;
  onPick: (month: string) => void;
  onClose: () => void;
}) {
  const [year, setYear] = useState(Number(props.month.slice(0, 4)));
  const thisMonth = today().slice(0, 7);
  return (
    <Dialog title="Pilih bulan" busy={false} onClose={props.onClose}>
      <div className="year-switch">
        <button
          type="button"
          className="icon-button"
          aria-label="Tahun sebelumnya"
          disabled={year === FIRST_YEAR}
          onClick={() => setYear(year - 1)}
        >
          <ChevronLeft size={20} aria-hidden="true" />
        </button>
        <select
          aria-label="Tahun"
          value={year}
          onChange={(event) => setYear(Number(event.target.value))}
        >
          {YEARS.map((option) => (
            <option key={option}>{option}</option>
          ))}
        </select>
        <button
          type="button"
          className="icon-button"
          aria-label="Tahun berikutnya"
          disabled={year === LAST_YEAR}
          onClick={() => setYear(year + 1)}
        >
          <ChevronRight size={20} aria-hidden="true" />
        </button>
      </div>
      <div className="month-grid">
        {Array.from({ length: 12 }, (_, index) => {
          const key = `${year}-${String(index + 1).padStart(2, "0")}`;
          return (
            <button
              key={key}
              type="button"
              aria-label={monthName(key)}
              aria-pressed={key === props.month}
              data-now={key === thisMonth || undefined}
              data-autofocus={key === props.month || undefined}
              onClick={() => props.onPick(key)}
            >
              {monthName(key, "short")}
            </button>
          );
        })}
      </div>
      <button type="button" className="button" onClick={() => props.onPick(thisMonth)}>
        Ke bulan ini
      </button>
    </Dialog>
  );
}
