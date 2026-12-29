import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { api, usePayday, useSave } from "./api";
import { dayShort, monthEnd, monthName, monthOf, monthStart, shiftMonth, today } from "./format";
import { DaySelect } from "./RecurringDialog";
import { Dialog, ErrorText, Field, Form } from "./ui";

const FIRST_YEAR = 2000;
const LAST_YEAR = 2099;
const YEARS = Array.from({ length: LAST_YEAR - FIRST_YEAR + 1 }, (_, index) => FIRST_YEAR + index);

/** Steps one month at a time, or opens a grid to jump to any month and year. */
export function MonthPicker(props: { month: string; onChange: (month: string) => void }) {
  const { month, onChange } = props;
  const [open, setOpen] = useState(false);
  const [settingPayday, setSettingPayday] = useState(false);
  const payday = usePayday();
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
        <span aria-live="polite">
          {monthName(month)}
          {payday !== 1 && (
            <small>
              {dayShort(monthStart(month, payday))} sampai {dayShort(monthEnd(month, payday))}
            </small>
          )}
        </span>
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
          onSetPayday={() => {
            setOpen(false);
            setSettingPayday(true);
          }}
        />
      )}
      {settingPayday && <PaydayDialog month={month} onClose={() => setSettingPayday(false)} />}
    </div>
  );
}

function PaydayDialog({ month, onClose }: { month: string; onClose: () => void }) {
  const [payday, setPayday] = useState(usePayday());
  const save = useSave(() => api("/settings", "PUT", { payday }), onClose);
  const nextStart = monthStart(shiftMonth(month, 1), payday);
  return (
    <Dialog title="Tanggal gajian" busy={save.isPending} onClose={onClose}>
      <Form onSubmit={() => save.mutate(undefined)}>
        <Field label="Bulan dimulai tiap tanggal">
          <DaySelect value={payday} last={28} onChange={setPayday} />
        </Field>
        <p>
          {monthName(month)} berjalan dari <strong>{dayShort(monthStart(month, payday))}</strong>{" "}
          sampai sebelum <strong>{dayShort(nextStart)}</strong>.
        </p>
        <p className="note">
          Berlaku untuk semua bulan dan kedua akun. Pengeluaran dikelompokkan ulang menurut
          tanggalnya; budget tiap bulan tetap.
        </p>
        <ErrorText error={save.error} />
        <button className="button primary" disabled={save.isPending}>
          Simpan tanggal gajian
        </button>
      </Form>
    </Dialog>
  );
}

function MonthDialog(props: {
  month: string;
  onSetPayday: () => void;
  onPick: (month: string) => void;
  onClose: () => void;
}) {
  const [year, setYear] = useState(Number(props.month.slice(0, 4)));
  const payday = usePayday();
  const thisMonth = monthOf(today(), payday);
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
      <button type="button" className="button quiet" onClick={props.onSetPayday}>
        Bulan mulai tanggal {payday}. Ubah tanggal gajian
      </button>
    </Dialog>
  );
}
