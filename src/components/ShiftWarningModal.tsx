import React from 'react';
import { Clock, Printer, X } from 'lucide-react';
import type { Invoice, ShiftRecord } from '../types.ts';
import { computeShiftStats, formatDurationHMS, formatMoney } from '../lib/calc.ts';

interface ShiftWarningModalProps {
  shift: ShiftRecord;
  invoices: Invoice[];
  activeSessionsCount: number;
  nowMs: number;
  currencySymbol: string;
  onExtendShift: (minutes: number) => void;
  onPrintSummary: () => void;
  onCloseShift: () => void;
  onDismiss: () => void;
}

export function ShiftWarningModal({
  shift,
  invoices,
  activeSessionsCount,
  nowMs,
  currencySymbol,
  onExtendShift,
  onPrintSummary,
  onCloseShift,
  onDismiss,
}: ShiftWarningModalProps) {
  const stats = computeShiftStats(shift, invoices);
  const remainingSec = Math.max(0, Math.floor((shift.plannedEndAt - nowMs) / 1000));

  return (
    <div className="fixed inset-0 z-[55] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg overflow-hidden rounded-xl border border-amber-500/50 bg-[#111821] shadow-2xl">
        <div className="bg-amber-500/15 border-b border-amber-500/30 px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-amber-500/20 text-amber-400">
              <Clock className="h-6 w-6" />
            </div>
            <div>
              <h3 className="font-display text-lg font-semibold text-white">
                Shift Ending Soon · Quick Summary
              </h3>
              <p className="font-mono-num text-xs text-amber-200">
                {remainingSec > 0
                  ? `${formatDurationHMS(remainingSec)} remaining in ${shift.label}`
                  : `${shift.label} scheduled end reached`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss shift warning"
            className="rounded-lg p-1.5 text-amber-200 hover:bg-amber-500/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="rounded-lg border border-slate-800 bg-[#0B0F14] p-3">
              <p className="text-[11px] text-slate-400">Net Sales</p>
              <p className="font-mono-num text-base font-semibold text-emerald-400 mt-0.5">
                {formatMoney(stats.netRevenue, currencySymbol)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#0B0F14] p-3">
              <p className="text-[11px] text-slate-400">Gaming</p>
              <p className="font-mono-num text-base font-semibold text-white mt-0.5">
                {formatMoney(stats.gamingRevenue, currencySymbol)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#0B0F14] p-3">
              <p className="text-[11px] text-slate-400">Food Bar</p>
              <p className="font-mono-num text-base font-semibold text-white mt-0.5">
                {formatMoney(stats.foodRevenue, currencySymbol)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#0B0F14] p-3">
              <p className="text-[11px] text-slate-400">Invoices</p>
              <p className="font-mono-num text-base font-semibold text-white mt-0.5">
                {stats.invoiceCount}
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#0B0F14] p-3">
              <p className="text-[11px] text-slate-400">Expected Cash</p>
              <p className="font-mono-num text-base font-semibold text-white mt-0.5">
                {formatMoney(stats.expectedCash, currencySymbol)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#0B0F14] p-3">
              <p className="text-[11px] text-slate-400">Digital / Card</p>
              <p className="font-mono-num text-base font-semibold text-white mt-0.5">
                {formatMoney(stats.upiCollected + stats.cardCollected, currencySymbol)}
              </p>
            </div>
          </div>

          {activeSessionsCount > 0 && (
            <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
              {activeSessionsCount} active table{activeSessionsCount === 1 ? '' : 's'} still running. Consider settling or extending this shift.
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onExtendShift(30)}
              className="flex-1 rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs font-medium text-white hover:border-slate-500 whitespace-nowrap"
            >
              Extend +30m
            </button>
            <button
              type="button"
              onClick={() => onExtendShift(60)}
              className="flex-1 rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs font-medium text-white hover:border-slate-500 whitespace-nowrap"
            >
              Extend +1h
            </button>
            <button
              type="button"
              onClick={onPrintSummary}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-700 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-600 whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Report
            </button>
          </div>

          <button
            type="button"
            onClick={onCloseShift}
            className="w-full rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-500"
          >
            Go to Shift Close & Cash Reconciliation
          </button>
        </div>
      </div>
    </div>
  );
}
