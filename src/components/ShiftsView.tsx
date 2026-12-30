import React, { useState } from 'react';
import { Clock, Play, Printer, StopCircle } from 'lucide-react';
import type { CafeSettings, Invoice, ShiftRecord } from '../types.ts';
import { computeShiftStats, formatDateTime, formatDurationHMS, formatMoney, roundMoney } from '../lib/calc.ts';

interface ShiftsViewProps {
  activeShift: ShiftRecord | null;
  shifts: ShiftRecord[];
  invoices: Invoice[];
  settings: CafeSettings;
  nowMs: number;
  activeSessionsCount: number;
  onStartShift: (openingFloat: number, durationMinutes: number, label: string) => void;
  onExtendShift: (minutes: number) => void;
  onCloseShift: (countedCash: number, notes: string) => void;
  onPrintShiftReport: (report: ShiftRecord) => void;
}

export function ShiftsView({
  activeShift,
  shifts,
  invoices,
  settings,
  nowMs,
  activeSessionsCount,
  onStartShift,
  onExtendShift,
  onCloseShift,
  onPrintShiftReport,
}: ShiftsViewProps) {
  const cur = settings.currencySymbol;
  const [newFloat, setNewFloat] = useState(String(settings.defaultOpeningFloat));
  const [newDurationHrs, setNewDurationHrs] = useState(String(Math.round(settings.shiftDurationMinutes / 60)));
  const [newLabel, setNewLabel] = useState(`Shift ${new Date().toLocaleDateString([], { month: 'short', day: 'numeric' })}`);
  const [countedCash, setCountedCash] = useState('');
  const [closeNotes, setCloseNotes] = useState('');

  const liveStats = activeShift ? computeShiftStats(activeShift, invoices) : null;
  const remainingSec = activeShift ? Math.max(0, Math.floor((activeShift.plannedEndAt - nowMs) / 1000)) : 0;
  const variance =
    liveStats && countedCash !== '' ? roundMoney((Number(countedCash) || 0) - liveStats.expectedCash) : null;

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-800 pb-4">
        <h2 className="font-display text-xl font-semibold text-white">Shift Reports & Cash Drawer</h2>
        <p className="text-xs text-slate-400">
          Automatic quick summary popup triggers {settings.shiftWarningMinutes} minutes before shift end
        </p>
      </div>

      {activeShift && liveStats ? (
        <div className="rounded-xl border border-slate-800 bg-[#111821] p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h3 className="font-display text-lg font-semibold text-white flex items-center gap-2">
                <Clock className="h-5 w-5 text-emerald-400" />
                {activeShift.label} (Active)
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                Started {formatDateTime(activeShift.startedAt)} · Scheduled end{' '}
                {formatDateTime(activeShift.plannedEndAt)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="text-right mr-2">
                <p className="text-[11px] text-slate-400">Remaining</p>
                <p
                  className={`font-mono-num text-xl font-semibold ${
                    remainingSec <= settings.shiftWarningMinutes * 60 ? 'text-amber-400' : 'text-white'
                  }`}
                >
                  {formatDurationHMS(remainingSec)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onExtendShift(30)}
                className="rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs text-slate-200 hover:border-slate-500"
              >
                +30m
              </button>
              <button
                type="button"
                onClick={() => onPrintShiftReport({ ...activeShift, ...liveStats })}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-600"
              >
                <Printer className="h-3.5 w-3.5" />
                Print Snapshot
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="rounded-lg border border-slate-800 bg-[#0B0F14] p-4">
              <p className="text-xs text-slate-400">Net Shift Sales</p>
              <p className="font-mono-num text-xl font-semibold text-emerald-400 mt-1">
                {formatMoney(liveStats.netRevenue, cur)}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">{liveStats.invoiceCount} paid invoices</p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#0B0F14] p-4">
              <p className="text-xs text-slate-400">Gaming / Food</p>
              <p className="font-mono-num text-base font-semibold text-white mt-1">
                {formatMoney(liveStats.gamingRevenue, cur)}
              </p>
              <p className="font-mono-num text-[11px] text-slate-400 mt-1">
                Food: {formatMoney(liveStats.foodRevenue, cur)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#0B0F14] p-4">
              <p className="text-xs text-slate-400">Expected Drawer Cash</p>
              <p className="font-mono-num text-xl font-semibold text-white mt-1">
                {formatMoney(liveStats.expectedCash, cur)}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                Float {formatMoney(activeShift.openingFloat, cur)} + Cash {formatMoney(liveStats.cashCollected, cur)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#0B0F14] p-4">
              <p className="text-xs text-slate-400">UPI & Card Collected</p>
              <p className="font-mono-num text-xl font-semibold text-white mt-1">
                {formatMoney(liveStats.upiCollected + liveStats.cardCollected, cur)}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                UPI {formatMoney(liveStats.upiCollected, cur)} · Card {formatMoney(liveStats.cardCollected, cur)}
              </p>
            </div>
          </div>

          {/* Close Shift Reconciliation Form */}
          <div className="border-t border-slate-800 pt-5 grid md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-3">
              <label className="block text-xs text-slate-400 mb-1.5">Counted Drawer Cash ({cur})</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={countedCash}
                onChange={(e) => setCountedCash(e.target.value)}
                placeholder={String(liveStats.expectedCash)}
                className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="md:col-span-5">
              <label className="block text-xs text-slate-400 mb-1.5">Shift Closing Notes</label>
              <input
                type="text"
                value={closeNotes}
                onChange={(e) => setCloseNotes(e.target.value)}
                placeholder="Any expenses, cash drops, or handoff notes..."
                className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="md:col-span-4 flex items-center justify-end gap-3">
              {variance != null && (
                <span
                  className={`font-mono-num text-xs font-semibold ${
                    variance === 0 ? 'text-emerald-400' : variance < 0 ? 'text-red-400' : 'text-amber-400'
                  }`}
                >
                  Var: {variance > 0 ? '+' : ''}{formatMoney(variance, cur)}
                </span>
              )}
              <button
                type="button"
                onClick={() => {
                  const finalCount = countedCash === '' ? liveStats.expectedCash : Math.max(0, Number(countedCash) || 0);
                  onCloseShift(finalCount, closeNotes.trim());
                  setCountedCash('');
                  setCloseNotes('');
                }}
                className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-500 whitespace-nowrap"
              >
                <StopCircle className="h-4 w-4" />
                End Shift & Save
              </button>
            </div>
          </div>

          {activeSessionsCount > 0 && (
            <p className="text-xs text-amber-300">
              Note: {activeSessionsCount} player session{activeSessionsCount === 1 ? ' is' : 's are'} still running. Closing this shift won't stop them—their invoices will roll into your next shift.
            </p>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-800 bg-[#111821] p-6 space-y-4">
          <h3 className="font-display text-base font-semibold text-white">Open a New Shift</h3>
          <div className="grid sm:grid-cols-4 gap-4 items-end">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Shift Label</label>
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Opening Cash Float ({cur})</label>
              <input
                type="number"
                min={0}
                value={newFloat}
                onChange={(e) => setNewFloat(e.target.value)}
                className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Duration (Hours)</label>
              <input
                type="number"
                min={1}
                max={24}
                value={newDurationHrs}
                onChange={(e) => setNewDurationHrs(e.target.value)}
                className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() =>
                onStartShift(
                  Math.max(0, Number(newFloat) || 0),
                  Math.max(15, (Number(newDurationHrs) || 8) * 60),
                  newLabel.trim() || 'New Shift',
                )
              }
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500"
            >
              <Play className="h-4 w-4" />
              Start Shift
            </button>
          </div>
        </div>
      )}

      {/* Closed Shift Archive */}
      <div className="space-y-3">
        <h3 className="font-display text-base font-semibold text-white">Closed Shift History</h3>
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#111821]">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-xs text-slate-400">
                <th className="px-4 py-3 font-medium">Shift</th>
                <th className="px-4 py-3 font-medium">Closed At</th>
                <th className="px-4 py-3 font-medium text-right">Invoices</th>
                <th className="px-4 py-3 font-medium text-right">Net Sales</th>
                <th className="px-4 py-3 font-medium text-right">Expected Cash</th>
                <th className="px-4 py-3 font-medium text-right">Counted Cash</th>
                <th className="px-4 py-3 font-medium text-right">Variance</th>
                <th className="px-4 py-3 font-medium text-right">Report</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 text-xs">
              {shifts.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    No closed shift reports saved yet.
                  </td>
                </tr>
              ) : (
                shifts.map((s) => (
                  <tr key={s.id} className="hover:bg-[#161F2B]/50">
                    <td className="px-4 py-3 font-medium text-white">{s.label}</td>
                    <td className="px-4 py-3 text-slate-400">{s.endedAt ? formatDateTime(s.endedAt) : '-'}</td>
                    <td className="px-4 py-3 text-right font-mono-num text-slate-200">{s.invoiceCount}</td>
                    <td className="px-4 py-3 text-right font-mono-num text-emerald-400 font-semibold">
                      {formatMoney(s.netRevenue, cur)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-slate-300">
                      {formatMoney(s.expectedCash, cur)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-slate-200">
                      {formatMoney(s.countedCash ?? 0, cur)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono-num font-medium ${
                        (s.variance ?? 0) === 0
                          ? 'text-emerald-400'
                          : (s.variance ?? 0) < 0
                            ? 'text-red-400'
                            : 'text-amber-400'
                      }`}
                    >
                      {formatMoney(s.variance ?? 0, cur)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onPrintShiftReport(s)}
                        className="rounded p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
                        title="Print shift report"
                      >
                        <Printer className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
