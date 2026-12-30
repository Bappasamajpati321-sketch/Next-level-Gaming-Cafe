import React, { useMemo, useState } from 'react';
import { Play, Search, UserPlus } from 'lucide-react';
import type { Customer } from '../types.ts';
import { formatDateTime, formatMoney } from '../lib/calc.ts';

interface CustomersViewProps {
  customers: Customer[];
  currencySymbol: string;
  onStartNewCustomer: () => void;
}

export function CustomersView({
  customers,
  currencySymbol,
  onStartNewCustomer,
}: CustomersViewProps) {
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');
    return customers
      .filter((c) => {
        if (!q) return true;
        if (c.name.toLowerCase().includes(q)) return true;
        if (c.phone && c.phone.toLowerCase().includes(q)) return true;
        if (qDigits && c.phone && c.phone.replace(/\D/g, '').includes(qDigits)) return true;
        return false;
      })
      .sort((a, b) => b.totalSpent - a.totalSpent);
  }, [customers, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-white">Customer Directory</h2>
          <p className="text-xs text-slate-400">
            Track returning players, visit frequency, and lifetime spending
          </p>
        </div>
        <button
          type="button"
          onClick={onStartNewCustomer}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 whitespace-nowrap"
        >
          <UserPlus className="h-4 w-4" />
          New Customer / Session
        </button>
      </div>

      <div className="relative w-full sm:w-80">
        <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search player name or phone..."
          className="w-full rounded-lg border border-slate-700 bg-[#111821] pl-9 pr-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
        />
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#111821]">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-800 text-xs text-slate-400">
              <th className="px-4 py-3 font-medium">Customer Name</th>
              <th className="px-4 py-3 font-medium">Phone</th>
              <th className="px-4 py-3 font-medium text-right">Visits</th>
              <th className="px-4 py-3 font-medium text-right">Total Spent</th>
              <th className="px-4 py-3 font-medium">Last Visit</th>
              <th className="px-4 py-3 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80 text-xs">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-12 text-center text-slate-400">
                  No customers saved yet. Customers are added automatically when you start a session.
                </td>
              </tr>
            ) : (
              filtered.map((c) => (
                <tr key={c.id} className="hover:bg-[#161F2B]/50">
                  <td className="px-4 py-3 font-medium text-white">{c.name}</td>
                  <td className="px-4 py-3 font-mono-num text-slate-300">{c.phone || '-'}</td>
                  <td className="px-4 py-3 text-right font-mono-num text-slate-200">{c.visits}</td>
                  <td className="px-4 py-3 text-right font-mono-num font-semibold text-emerald-400">
                    {formatMoney(c.totalSpent, currencySymbol)}
                  </td>
                  <td className="px-4 py-3 text-slate-400">{formatDateTime(c.lastVisitAt)}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={onStartNewCustomer}
                      className="inline-flex items-center gap-1 rounded border border-slate-700 bg-[#0B0F14] px-2.5 py-1 text-xs text-slate-200 hover:border-emerald-500 hover:text-emerald-300"
                    >
                      <Play className="h-3 w-3" />
                      Book
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
