import React, { useMemo, useState } from 'react';
import {
  Clock,
  Coffee,
  Minus,
  Pause,
  Play,
  Plus,
  PlusCircle,
  Printer,
  Receipt,
  UserPlus,
  UtensilsCrossed,
} from 'lucide-react';
import type { ActiveSession, CafeState, GameStation, Invoice, NavTab } from '../types.ts';
import {
  calculateFoodTotals,
  calculateLivePlayingMoney,
  formatDurationHMS,
  formatMoney,
  formatTimeStamp,
  getActiveElapsedMs,
  getRemainingMs,
  isSameLocalDay,
  roundMoney,
} from '../lib/calc.ts';
import { resolveStationImage } from '../lib/image.ts';

interface DashboardViewProps {
  state: CafeState;
  nowMs: number;
  onNavigate: (tab: NavTab) => void;
  onQuickStart: (station: GameStation) => void;
  onTogglePause: (sessionId: string) => void;
  onExtendTime: (sessionId: string, minutes: number) => void;
  onAdjustFrames: (sessionId: string, delta: number) => void;
  onOpenAddFood: (session: ActiveSession) => void;
  onOpenCheckout: (session: ActiveSession) => void;
  onPrintInvoice: (invoice: Invoice) => void;
  onOpenShiftSummary: () => void;
}

export const DashboardView = React.memo(function DashboardView({
  state,
  nowMs,
  onNavigate,
  onQuickStart,
  onTogglePause,
  onExtendTime,
  onAdjustFrames,
  onOpenAddFood,
  onOpenCheckout,
  onPrintInvoice,
  onOpenShiftSummary,
}: DashboardViewProps) {
  const [filterMode, setFilterMode] = useState<'all' | 'active' | 'available'>('all');
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const cur = state.settings.currencySymbol;

  const sessionByStation = useMemo(() => {
    const map = new Map<string, ActiveSession>();
    for (const s of state.activeSessions) map.set(s.stationId, s);
    return map;
  }, [state.activeSessions]);

  // Real-time KPI calculations
  const metrics = useMemo(() => {
    let runningTotal = 0;
    for (const s of state.activeSessions) {
      runningTotal += calculateLivePlayingMoney(s, nowMs) + calculateFoodTotals(s.foodOrders).subtotal;
    }
    const todayInvoices = state.invoices.filter((i) => i.status === 'paid' && isSameLocalDay(i.endedAt, nowMs));
    let todayRevenue = 0;
    let todayGaming = 0;
    let todayFood = 0;
    for (const inv of todayInvoices) {
      todayRevenue += inv.grandTotal;
      todayGaming += inv.gamingSubtotal;
      todayFood += inv.foodSubtotal;
    }
    const lowStockCount = state.foodItems.filter((f) => f.active && f.stock <= f.lowStockThreshold).length;
    return {
      runningTotal: roundMoney(runningTotal),
      todayRevenue: roundMoney(todayRevenue),
      todayGaming: roundMoney(todayGaming),
      todayFood: roundMoney(todayFood),
      todayBillsCount: todayInvoices.length,
      lowStockCount,
    };
  }, [state.activeSessions, state.invoices, state.foodItems, nowMs]);

  // Hourly revenue chart data for today (last 12 active hours window)
  const hourlyBars = useMemo(() => {
    const currentHour = new Date(nowMs).getHours();
    const startHour = Math.max(0, currentHour - 9);
    const buckets: Array<{ hour: number; label: string; gaming: number; food: number; total: number }> = [];
    for (let h = startHour; h <= currentHour; h++) {
      const label = `${String(h).padStart(2, '0')}:00`;
      buckets.push({ hour: h, label, gaming: 0, food: 0, total: 0 });
    }
    for (const inv of state.invoices) {
      if (inv.status !== 'paid' || !isSameLocalDay(inv.endedAt, nowMs)) continue;
      const h = new Date(inv.endedAt).getHours();
      const bucket = buckets.find((b) => b.hour === h);
      if (bucket) {
        bucket.gaming += inv.gamingSubtotal;
        bucket.food += inv.foodSubtotal;
        bucket.total += inv.grandTotal;
      }
    }
    const maxTotal = Math.max(100, ...buckets.map((b) => b.total));
    return { buckets, maxTotal };
  }, [state.invoices, nowMs]);

  const filteredGames = useMemo(() => {
    return state.games.filter((g) => {
      const hasSession = sessionByStation.has(g.id);
      if (filterMode === 'active') return hasSession;
      if (filterMode === 'available') return !hasSession && g.status === 'available';
      return true;
    });
  }, [state.games, sessionByStation, filterMode]);

  const shiftRemainingSec = state.activeShift
    ? Math.max(0, Math.floor((state.activeShift.plannedEndAt - nowMs) / 1000))
    : null;
  const shiftNearEnd =
    shiftRemainingSec != null && shiftRemainingSec <= state.settings.shiftWarningMinutes * 60;

  const recentInvoices = state.invoices.slice(0, 6);

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rgb-kpi-box" style={{ animationDelay: '0s' }}>
          <div className="rgb-kpi-inner h-full p-4">
            <p className="text-xs text-slate-400">Active Tables</p>
            <p className="font-mono-num mt-1.5 text-2xl font-semibold text-white">
              {state.activeSessions.length}
              <span className="text-sm font-normal text-slate-500"> / {state.games.length}</span>
            </p>
            <p className="mt-1 text-xs text-slate-500">Live running sessions</p>
          </div>
        </div>

        <div className="rgb-kpi-box" style={{ animationDelay: '-2.8s' }}>
          <div className="rgb-kpi-inner relative overflow-hidden h-full p-4">
            <span aria-hidden="true" className="rgb-bar absolute inset-x-0 top-0 h-[2px] opacity-95" />
            <p className="text-xs text-slate-400">Unbilled Live Tab</p>
            <p className="font-mono-num mt-1.5 text-2xl font-semibold rgb-text">
              {formatMoney(metrics.runningTotal, cur)}
            </p>
            <p className="mt-1 text-xs text-slate-500">Accruing in real time</p>
          </div>
        </div>

        <div className="rgb-kpi-box" style={{ animationDelay: '-5.6s' }}>
          <div className="rgb-kpi-inner h-full p-4">
            <p className="text-xs text-slate-400">Today Collected</p>
            <p className="font-mono-num mt-1.5 text-2xl font-semibold text-white">
              {formatMoney(metrics.todayRevenue, cur)}
            </p>
            <p className="mt-1 text-xs text-slate-500">{metrics.todayBillsCount} settled bills</p>
          </div>
        </div>

        <div className="rgb-kpi-box" style={{ animationDelay: '-8.4s' }}>
          <div className="rgb-kpi-inner h-full p-4">
            <p className="text-xs text-slate-400">Gaming / Food Split</p>
            <p className="font-mono-num mt-1.5 text-lg font-semibold text-white">
              {formatMoney(metrics.todayGaming, cur)}
            </p>
            <p className="font-mono-num mt-1 text-xs text-slate-400">
              Food: {formatMoney(metrics.todayFood, cur)}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenShiftSummary}
          style={{ animationDelay: '-11.2s' }}
          className={`col-span-2 lg:col-span-1 text-left ${
            shiftNearEnd
              ? 'rgb-floor-box-warning'
              : 'rgb-kpi-box'
          }`}
        >
          <div className={`h-full p-4 ${shiftNearEnd ? 'rounded-[12px] bg-[#19140C]' : 'rgb-kpi-inner'}`}>
            <p className="text-xs text-slate-400 flex items-center justify-between gap-2">
              <span>Shift Timer</span>
              <Clock className={`h-3.5 w-3.5 ${shiftNearEnd ? 'text-amber-400' : 'text-sky-400/80'}`} />
            </p>
            <p
              className={`font-mono-num mt-1.5 text-2xl font-semibold ${
                shiftNearEnd ? 'text-amber-400' : 'text-white'
              }`}
            >
              {shiftRemainingSec != null ? formatDurationHMS(shiftRemainingSec) : 'No Shift'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {metrics.lowStockCount > 0 ? `${metrics.lowStockCount} low stock items` : 'Inventory healthy'}
            </p>
          </div>
        </button>
      </div>

      {/* Floor Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div className="flex items-center gap-4">
          <h2 className="font-display text-xl font-semibold text-white">Live Floor & Stations</h2>
          <div className="flex items-center gap-1 rounded-lg bg-[#111821] p-1 border border-slate-800">
            {[
              { id: 'all' as const, label: `All (${state.games.length})` },
              { id: 'active' as const, label: `Active (${state.activeSessions.length})` },
              {
                id: 'available' as const,
                label: `Free (${state.games.filter((g) => g.status === 'available' && !sessionByStation.has(g.id)).length})`,
              },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  filterMode === tab.id
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('inventory')}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#111821] px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-slate-600 whitespace-nowrap"
          >
            <Coffee className="h-3.5 w-3.5 text-slate-400" />
            Snack Bar
          </button>
          <button
            type="button"
            onClick={() => onNavigate('new-customer')}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 whitespace-nowrap"
          >
            <UserPlus className="h-3.5 w-3.5" />
            New Customer / Session
          </button>
        </div>
      </div>

      {/* Tables & Gaming Stations Grid */}
      {filteredGames.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-[#111821] py-16 text-center">
          <p className="text-sm text-slate-400">No stations match this view.</p>
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className="mt-3 text-xs font-medium text-emerald-400 hover:text-emerald-300"
          >
            Show all stations
          </button>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredGames.map((station, idx) => {
            const session = sessionByStation.get(station.id);
            const imgSrc = resolveStationImage(station);
            const imgKey = `${station.id}:${imgSrc}`;
            const elapsedSec = session ? Math.floor(getActiveElapsedMs(session, nowMs) / 1000) : 0;
            const remainingMs = session ? getRemainingMs(session, nowMs) : null;
            const isOvertime = remainingMs != null && remainingMs <= 0;
            const isNearEnd = remainingMs != null && remainingMs > 0 && remainingMs <= state.settings.preWarningMinutes * 60_000;
            const gamingBill = session ? calculateLivePlayingMoney(session, nowMs) : 0;
            const foodBill = session ? calculateFoodTotals(session.foodOrders).subtotal : 0;
            const liveTotal = roundMoney(gamingBill + foodBill);
            const ratePerMinute = session ? roundMoney(session.rateSnapshot.hourlyRate / 60) : 0;

            const outerTone = session
              ? isOvertime
                ? 'rgb-floor-box-overtime'
                : isNearEnd
                  ? 'rgb-floor-box-warning'
                  : 'rgb-floor-box rgb-floor-box-active'
              : station.status === 'maintenance'
                ? 'rgb-floor-box-maintenance'
                : 'rgb-floor-box';

            const animDelay = `-${(idx * 1.6).toFixed(1)}s`;

            return (
              <div
                key={station.id}
                className={outerTone}
                style={{ animationDelay: animDelay }}
              >
                <div className="rgb-floor-inner relative flex h-full flex-col overflow-hidden">
                  {/* Top razor-sharp RGB LED rail */}
                  {station.status !== 'maintenance' && !isOvertime && !isNearEnd && (
                    <span
                      aria-hidden="true"
                      style={{ animationDelay: animDelay }}
                      className={`rgb-bar absolute inset-x-0 top-0 z-10 ${session ? 'h-[3px] opacity-100' : 'h-[2px] opacity-70'}`}
                    />
                  )}
                  {/* Ambient RGB corner bounce over banner */}
                  {station.status !== 'maintenance' && !isOvertime && (
                    <span aria-hidden="true" className="rgb-corner-glow pointer-events-none absolute inset-x-0 top-0 z-[1] h-32" />
                  )}

                  {/* Header banner image with measured dark scrim */}
                  <div className="relative h-28 overflow-hidden bg-[#0B0F14]">
                    {!brokenImages[imgKey] ? (
                      <img
                        src={imgSrc}
                        alt={station.name}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        onError={() => setBrokenImages((prev) => ({ ...prev, [imgKey]: true }))}
                        className={`h-full w-full object-cover transition-transform duration-500 ${
                          station.status === 'maintenance' ? 'grayscale opacity-50' : ''
                        }`}
                      />
                    ) : (
                      <div className="h-full w-full bg-gradient-to-br from-[#0F2027] via-[#111821] to-[#1E1B36]" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#101721] via-[#101721]/60 to-transparent" />
                    <div className="absolute inset-x-4 bottom-3 z-10 flex items-end justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="font-display text-lg font-semibold text-white truncate">
                          {station.name}
                        </h3>
                        <p className="text-xs text-slate-300">
                          {station.consoleType || station.category} · {formatMoney(station.hourlyRate, cur)}/hr
                        </p>
                      </div>
                      <span
                        className={`text-xs font-semibold shrink-0 inline-flex items-center gap-1.5 ${
                          session
                            ? isOvertime
                              ? 'text-red-400'
                              : isNearEnd
                                ? 'text-amber-300'
                                : session.isPaused
                                  ? 'text-amber-300'
                                  : 'text-cyan-300'
                            : station.status === 'maintenance'
                              ? 'text-slate-400'
                              : 'text-emerald-300/90'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`h-1.5 w-1.5 rounded-full ${
                            session
                              ? isOvertime
                                ? 'bg-red-400 animate-pulse'
                                : isNearEnd
                                  ? 'bg-amber-400 animate-pulse'
                                  : session.isPaused
                                    ? 'bg-amber-300'
                                    : 'bg-cyan-400 shadow-[0_0_8px_#22d3ee]'
                              : station.status === 'maintenance'
                                ? 'bg-slate-500'
                                : 'bg-emerald-400 shadow-[0_0_6px_#34d399]'
                          }`}
                        />
                        {session
                          ? isOvertime
                            ? 'Time Up'
                            : session.isPaused
                              ? 'Paused'
                              : isNearEnd
                                ? 'Ending Soon'
                                : 'Playing'
                          : station.status === 'maintenance'
                            ? 'Maintenance'
                            : 'Available'}
                      </span>
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="flex flex-1 flex-col justify-between p-4 gap-4">
                  {session ? (
                    <>
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-white truncate">{session.customerName}</span>
                          <span className="text-slate-400 shrink-0">
                            {session.pricingMode === 'package' && session.rateSnapshot.packageLabel
                              ? session.rateSnapshot.packageLabel
                              : session.pricingMode === 'per_frame'
                                ? 'Per Frame'
                                : session.plannedDurationMinutes
                                  ? `${session.plannedDurationMinutes}m timer`
                                  : 'Open Timer'}
                          </span>
                        </div>

                        <div className="flex items-end justify-between gap-3 border-t border-slate-800/90 pt-3">
                          <div>
                            <p className="text-[11px] text-slate-400">
                              {remainingMs != null ? (isOvertime ? 'Overtime' : 'Remaining') : 'Playing Time'}
                            </p>
                            <p
                              className={`font-mono-num text-2xl font-semibold tracking-tight ${
                                isOvertime
                                  ? 'text-red-400'
                                  : isNearEnd
                                    ? 'text-amber-300'
                                    : 'text-white'
                              }`}
                            >
                              {remainingMs != null
                                ? formatDurationHMS(Math.abs(remainingMs) / 1000)
                                : formatDurationHMS(elapsedSec)}
                            </p>
                            {remainingMs != null && (
                              <p className="font-mono-num text-[10px] text-slate-500 mt-0.5">
                                Played: {formatDurationHMS(elapsedSec)}
                              </p>
                            )}
                          </div>

                          <div className="text-right">
                            <p className="text-[11px] text-slate-400">Live Playing Bill</p>
                            <p className={`font-mono-num text-2xl font-semibold ${isOvertime ? 'text-red-400' : 'rgb-text'}`}>
                              {formatMoney(liveTotal, cur)}
                            </p>
                            {session.pricingMode !== 'per_frame' && (
                              <p className="font-mono-num text-[10px] text-slate-500 mt-0.5">
                                {formatMoney(ratePerMinute, cur)}/min
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-xs text-slate-400">
                          <span>
                            Time Money:{' '}
                            <span className="font-mono-num text-slate-200">{formatMoney(gamingBill, cur)}</span>
                          </span>
                          <span>
                            Food: <span className="font-mono-num text-slate-200">{formatMoney(foodBill, cur)}</span>
                          </span>
                        </div>
                        {session.rateSnapshot.minimumCharge > gamingBill &&
                          session.pricingMode !== 'package' && (
                            <p className="text-[10px] text-slate-500 -mt-1.5">
                              Live time shown · Min bill {formatMoney(session.rateSnapshot.minimumCharge, cur)} option at checkout
                            </p>
                          )}

                        {session.pricingMode === 'per_frame' && (
                          <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#0B0F14] px-3 py-1.5 text-xs">
                            <span className="text-slate-300">Frames Played</span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => onAdjustFrames(session.id, -1)}
                                className="rounded border border-slate-700 p-1 text-slate-300 hover:bg-slate-800"
                                aria-label="Decrease frame count"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <span className="font-mono-num w-6 text-center font-semibold text-white">
                                {session.framesCount}
                              </span>
                              <button
                                type="button"
                                onClick={() => onAdjustFrames(session.id, 1)}
                                className="rounded border border-slate-700 p-1 text-slate-300 hover:bg-slate-800"
                                aria-label="Increase frame count"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-4 gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onTogglePause(session.id)}
                          title={session.isPaused ? 'Resume timer' : 'Pause timer'}
                          className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-700 bg-[#0B0F14] py-2 text-xs font-medium text-slate-200 hover:border-slate-500"
                        >
                          {session.isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => onExtendTime(session.id, 15)}
                          title="Add 15 minutes"
                          className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-700 bg-[#0B0F14] py-2 text-xs font-medium text-slate-200 hover:border-slate-500"
                        >
                          <PlusCircle className="h-3.5 w-3.5" />
                          <span>15m</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenAddFood(session)}
                          title="Add food or drinks"
                          className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-700 bg-[#0B0F14] py-2 text-xs font-medium text-slate-200 hover:border-emerald-500 hover:text-emerald-300"
                        >
                          <UtensilsCrossed className="h-3.5 w-3.5" />
                          <span>Food</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenCheckout(session)}
                          className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                        >
                          <Receipt className="h-3.5 w-3.5" />
                          <span>Bill</span>
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="space-y-2 text-xs text-slate-400">
                        <p className="line-clamp-2">{station.description || 'Ready for next player.'}</p>
                        <p className="font-mono-num text-slate-300">
                          Frame: {formatMoney(station.perFrameRate, cur)} · Min: {formatMoney(station.minimumCharge, cur)}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={station.status === 'maintenance'}
                        onClick={() => onQuickStart(station)}
                        className={`w-full inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white transition-all disabled:opacity-40 ${
                          station.status === 'maintenance'
                            ? 'bg-slate-800 border border-slate-700'
                            : 'rgb-btn-glow bg-[#0E141C] border border-white/15 hover:bg-[#131C28]'
                        }`}
                      >
                        <Play className={`h-4 w-4 ${station.status === 'maintenance' ? '' : 'text-cyan-400'}`} />
                        {station.status === 'maintenance' ? 'Under Maintenance' : 'Start Session'}
                      </button>
                    </>
                  )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Real-Time Analytics & Recent Bills Split */}
      <div className="grid lg:grid-cols-12 gap-4 items-stretch">
        {/* Hourly Revenue SVG Chart */}
        <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#111821] p-5 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
            <div>
              <h3 className="font-display text-base font-semibold text-white">Today's Revenue by Hour</h3>
              <p className="text-xs text-slate-400">Gaming sessions vs. snack bar sales</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-400">
              <span>
                <span className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-500 mr-1.5 align-middle" />
                Gaming
              </span>
              <span>
                <span className="inline-block h-2.5 w-2.5 rounded-sm bg-amber-500 mr-1.5 align-middle" />
                Food
              </span>
            </div>
          </div>

          <div className="grid grid-cols-10 gap-2 items-end h-44 pt-2 border-b border-slate-800 pb-2">
            {hourlyBars.buckets.map((b) => {
              const gPct = (b.gaming / hourlyBars.maxTotal) * 100;
              const fPct = (b.food / hourlyBars.maxTotal) * 100;
              return (
                <div key={b.hour} className="flex flex-col items-center justify-end h-full group">
                  <div className="relative flex flex-col justify-end w-full max-w-[28px] h-full rounded-t overflow-hidden bg-slate-800/40">
                    {fPct > 0 && (
                      <div
                        style={{ height: `${Math.max(4, fPct)}%` }}
                        title={`${b.label} Food: ${formatMoney(b.food, cur)}`}
                        className="w-full bg-amber-500/90 transition-all"
                      />
                    )}
                    {gPct > 0 && (
                      <div
                        style={{ height: `${Math.max(4, gPct)}%` }}
                        title={`${b.label} Gaming: ${formatMoney(b.gaming, cur)}`}
                        className="w-full bg-emerald-500/90 transition-all"
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-10 gap-2 pt-2 text-center">
            {hourlyBars.buckets.map((b) => (
              <span key={b.hour} className="font-mono-num text-[10px] text-slate-500">
                {String(b.hour).padStart(2, '0')}h
              </span>
            ))}
          </div>
        </div>

        {/* Recent Invoices */}
        <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#111821] p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-base font-semibold text-white">Recent Transactions</h3>
            <button
              type="button"
              onClick={() => onNavigate('invoices')}
              className="text-xs font-medium text-emerald-400 hover:text-emerald-300"
            >
              View All
            </button>
          </div>

          {recentInvoices.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-10 text-center text-xs text-slate-400">
              <p>Completed invoices will appear here immediately.</p>
              <button
                type="button"
                onClick={() => onNavigate('new-customer')}
                className="mt-3 text-emerald-400 font-medium hover:text-emerald-300"
              >
                Start First Session
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {recentInvoices.map((inv) => (
                <div key={inv.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">
                      {inv.customerName}{' '}
                      {inv.status === 'voided' && (
                        <span className="text-xs font-normal text-red-400">(Voided)</span>
                      )}
                    </p>
                    <p className="text-xs text-slate-400 truncate">
                      {inv.stationName || 'Food Counter'} · {formatTimeStamp(inv.endedAt)} · {inv.paymentMethod.toUpperCase()}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono-num text-sm font-semibold text-white">
                      {formatMoney(inv.grandTotal, cur)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onPrintInvoice(inv)}
                      title="Print receipt"
                      className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                    >
                      <Printer className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
