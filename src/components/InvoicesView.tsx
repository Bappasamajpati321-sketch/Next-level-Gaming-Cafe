import React, { useMemo, useState } from 'react';
import { Download, Printer, RotateCcw, Search } from 'lucide-react';
import type { Invoice, PaymentMethod } from '../types.ts';
import { formatDateTime, formatDurationShort, formatMoney, isSameLocalDay, roundMoney } from '../lib/calc.ts';

interface InvoicesViewProps {
  invoices: Invoice[];
  currencySymbol: string;
  onPrintInvoice: (invoice: Invoice) => void;
  onVoidInvoice: (invoiceId: string, reason: string) => void;
}

export function InvoicesView({
  invoices,
  currencySymbol,
  onPrintInvoice,
  onVoidInvoice,
}: InvoicesViewProps) {
  const [search, setSearch] = useState('');
  const [range, setRange] = useState<'today' | '7d' | '30d' | 'all'>('today');
  const [method, setMethod] = useState<'all' | PaymentMethod>('all');
  const [voidTarget, setVoidTarget] = useState<Invoice | null>(null);
  const [voidReason, setVoidReason] = useState('');

  const filtered = useMemo(() => {
    const now = Date.now();
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      const ts = new Date(inv.endedAt).getTime();
      if (range === 'today' && !isSameLocalDay(ts, now)) return false;
      if (range === '7d' && now - ts > 7 * 86_400_000) return false;
      if (range === '30d' && now - ts > 30 * 86_400_000) return false;
      if (method !== 'all' && inv.paymentMethod !== method) return false;
      if (
        q &&
        !inv.invoiceNumber.toLowerCase().includes(q) &&
        !inv.customerName.toLowerCase().includes(q) &&
        !(inv.stationName || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [invoices, search, range, method]);

  const summary = useMemo(() => {
    const paid = filtered.filter((i) => i.status === 'paid');
    let gaming = 0;
    let food = 0;
    let foodCost = 0;
    let discounts = 0;
    let tax = 0;
    let net = 0;
    for (const inv of paid) {
      gaming += inv.gamingSubtotal;
      food += inv.foodSubtotal;
      foodCost += inv.foodCostTotal;
      discounts += inv.discountAmount;
      tax += inv.taxAmount;
      net += inv.grandTotal;
    }
    return {
      count: paid.length,
      gaming: roundMoney(gaming),
      food: roundMoney(food),
      discounts: roundMoney(discounts),
      tax: roundMoney(tax),
      net: roundMoney(net),
      estProfit: roundMoney(gaming + (food - foodCost) - discounts),
    };
  }, [filtered]);

  function exportCsv() {
    const header = [
      'Invoice',
      'Date',
      'Type',
      'Customer',
      'Station',
      'DurationSec',
      'Gaming',
      'Food',
      'Discount',
      'Tax',
      'Total',
      'Payment',
      'Status',
    ];
    const rows = filtered.map((i) => [
      i.invoiceNumber,
      i.endedAt,
      i.type,
      `"${(i.customerName || '').replace(/"/g, '""')}"`,
      `"${(i.stationName || '').replace(/"/g, '""')}"`,
      i.durationSeconds,
      i.gamingSubtotal,
      i.foodSubtotal,
      i.discountAmount,
      i.taxAmount,
      i.grandTotal,
      i.paymentMethod,
      i.status,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `next-level-financial-logs-${range}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-white">Financial Logs & Invoices</h2>
          <p className="text-xs text-slate-400">
            Audit revenue, discounts, snack bar profit, and reprint any thermal receipt
          </p>
        </div>
        <button
          type="button"
          onClick={exportCsv}
          disabled={filtered.length === 0}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#111821] px-4 py-2 text-xs font-semibold text-slate-200 hover:border-emerald-500 disabled:opacity-40 whitespace-nowrap"
        >
          <Download className="h-4 w-4" />
          Export CSV
        </button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="rounded-xl border border-slate-800 bg-[#111821] p-3.5">
          <p className="text-[11px] text-slate-400">Net Revenue</p>
          <p className="font-mono-num text-lg font-semibold text-emerald-400 mt-0.5">
            {formatMoney(summary.net, currencySymbol)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111821] p-3.5">
          <p className="text-[11px] text-slate-400">Gaming Sales</p>
          <p className="font-mono-num text-lg font-semibold text-white mt-0.5">
            {formatMoney(summary.gaming, currencySymbol)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111821] p-3.5">
          <p className="text-[11px] text-slate-400">Food Sales</p>
          <p className="font-mono-num text-lg font-semibold text-white mt-0.5">
            {formatMoney(summary.food, currencySymbol)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111821] p-3.5">
          <p className="text-[11px] text-slate-400">Est. Gross Profit</p>
          <p className="font-mono-num text-lg font-semibold text-white mt-0.5">
            {formatMoney(summary.estProfit, currencySymbol)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111821] p-3.5">
          <p className="text-[11px] text-slate-400">Discounts</p>
          <p className="font-mono-num text-lg font-semibold text-amber-400 mt-0.5">
            -{formatMoney(summary.discounts, currencySymbol)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111821] p-3.5">
          <p className="text-[11px] text-slate-400">Paid Bills</p>
          <p className="font-mono-num text-lg font-semibold text-white mt-0.5">{summary.count}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search invoice, customer, table..."
            className="w-full rounded-lg border border-slate-700 bg-[#111821] pl-9 pr-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-[#111821] p-1 border border-slate-800">
            {[
              { id: 'today' as const, label: 'Today' },
              { id: '7d' as const, label: '7 Days' },
              { id: '30d' as const, label: '30 Days' },
              { id: 'all' as const, label: 'All' },
            ].map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setRange(r.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                  range === r.id ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          <select
            value={method}
            onChange={(e) => setMethod(e.target.value as 'all' | PaymentMethod)}
            className="rounded-lg border border-slate-700 bg-[#111821] px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
          >
            <option value="all">All Payments</option>
            <option value="cash">Cash</option>
            <option value="upi">UPI / Digital</option>
            <option value="card">Card</option>
            <option value="split">Split</option>
          </select>
        </div>
      </div>

      {/* Ledger Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#111821]">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-800 text-xs text-slate-400">
              <th className="px-4 py-3 font-medium">Invoice</th>
              <th className="px-4 py-3 font-medium">Date & Time</th>
              <th className="px-4 py-3 font-medium">Customer</th>
              <th className="px-4 py-3 font-medium">Station</th>
              <th className="px-4 py-3 font-medium text-right">Game</th>
              <th className="px-4 py-3 font-medium text-right">Food</th>
              <th className="px-4 py-3 font-medium text-right">Total</th>
              <th className="px-4 py-3 font-medium">Method</th>
              <th className="px-4 py-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80 text-xs">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-12 text-center text-slate-400">
                  No transactions found for the selected filters.
                </td>
              </tr>
            ) : (
              filtered.map((inv) => (
                <tr key={inv.id} className="hover:bg-[#161F2B]/50">
                  <td className="px-4 py-3 font-mono-num font-medium text-white whitespace-nowrap">
                    {inv.invoiceNumber}
                    {inv.status === 'voided' && (
                      <span className="ml-1.5 text-red-400 font-sans">Voided</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-400 whitespace-nowrap">
                    {formatDateTime(inv.endedAt)}
                  </td>
                  <td className="px-4 py-3 text-white">{inv.customerName}</td>
                  <td className="px-4 py-3 text-slate-300">
                    {inv.stationName || 'Food Counter'}
                    {inv.durationSeconds > 0 && (
                      <span className="text-slate-500"> · {formatDurationShort(inv.durationSeconds)}</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-num text-slate-300">
                    {formatMoney(inv.gamingSubtotal, currencySymbol)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-num text-slate-300">
                    {formatMoney(inv.foodSubtotal, currencySymbol)}
                  </td>
                  <td
                    className={`px-4 py-3 text-right font-mono-num font-semibold ${
                      inv.status === 'voided' ? 'text-slate-500 line-through' : 'text-emerald-400'
                    }`}
                  >
                    {formatMoney(inv.grandTotal, currencySymbol)}
                  </td>
                  <td className="px-4 py-3 text-slate-300 uppercase">{inv.paymentMethod}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onPrintInvoice(inv)}
                      className="rounded p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white mr-1"
                      title="Print thermal receipt"
                    >
                      <Printer className="h-4 w-4" />
                    </button>
                    {inv.status === 'paid' && (
                      <button
                        type="button"
                        onClick={() => {
                          setVoidTarget(inv);
                          setVoidReason('');
                        }}
                        className="rounded p-1.5 text-slate-400 hover:bg-red-500/15 hover:text-red-400"
                        title="Void / Refund invoice"
                      >
                        <RotateCcw className="h-4 w-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {voidTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-xl border border-slate-700 bg-[#111821] p-6 space-y-4">
            <h3 className="font-display text-lg font-semibold text-white">
              Void Invoice {voidTarget.invoiceNumber}?
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              This will mark the {formatMoney(voidTarget.grandTotal, currencySymbol)} transaction as voided
              and automatically restore any snack bar items back to inventory.
            </p>
            <input
              type="text"
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="Reason (e.g., billing mistake, refund)"
              className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-red-500 focus:outline-none"
            />
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setVoidTarget(null)}
                className="rounded-lg border border-slate-700 px-4 py-2 text-xs text-slate-200 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onVoidInvoice(voidTarget.id, voidReason.trim() || 'Voided by admin');
                  setVoidTarget(null);
                }}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500"
              >
                Confirm Void
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
