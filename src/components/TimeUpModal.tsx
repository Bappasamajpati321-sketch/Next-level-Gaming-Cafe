import React, { useEffect, useState } from 'react';
import { AlarmClock, Play, PlusCircle, Receipt, Volume2, VolumeX } from 'lucide-react';
import type { ActiveSession } from '../types.ts';
import {
  calculateFoodTotals,
  calculateLivePlayingMoney,
  formatDurationHMS,
  formatMoney,
  getActiveElapsedMs,
  roundMoney,
} from '../lib/calc.ts';
import { startTimeUpAlarmLoop, stopTimeUpAlarmLoop } from '../lib/sound.ts';

interface TimeUpModalProps {
  session: ActiveSession;
  nowMs: number;
  currencySymbol: string;
  soundEnabled: boolean;
  onExtend: (sessionId: string, minutes: number) => void;
  onContinueOvertime: (sessionId: string) => void;
  onCheckout: (sessionId: string) => void;
}

export function TimeUpModal({
  session,
  nowMs,
  currencySymbol,
  soundEnabled,
  onExtend,
  onContinueOvertime,
  onCheckout,
}: TimeUpModalProps) {
  const [muted, setMuted] = useState(false);

  // Repeat the loud alarm sound continuously until dismissed, extended, settled, or muted.
  useEffect(() => {
    if (!soundEnabled || muted) {
      stopTimeUpAlarmLoop();
      return;
    }
    startTimeUpAlarmLoop();
    return () => stopTimeUpAlarmLoop();
  }, [soundEnabled, muted, session.id]);

  const elapsedSec = Math.floor(getActiveElapsedMs(session, nowMs) / 1000);
  const gamingBill = calculateLivePlayingMoney(session, nowMs);
  const foodBill = calculateFoodTotals(session.foodOrders).subtotal;
  const total = roundMoney(gamingBill + foodBill);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md overflow-hidden rounded-xl border border-red-500/60 bg-[#111821] shadow-[0_0_40px_-8px_rgba(239,68,68,0.55)]">
        <div className="bg-red-500/20 border-b border-red-500/35 px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-red-500/25 text-red-400">
              <AlarmClock className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-xl font-semibold text-white">Player Time Up</h3>
              <p className="text-xs text-red-200 truncate">
                {session.stationName} · {session.customerName}
              </p>
            </div>
          </div>

          {soundEnabled && (
            <button
              type="button"
              onClick={() => setMuted((prev) => !prev)}
              aria-label={muted ? 'Unmute alarm' : 'Mute alarm'}
              title={muted ? 'Unmute alarm' : 'Silence loud alarm'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/40 bg-red-500/15 px-2.5 py-1.5 text-xs font-medium text-red-100 hover:bg-red-500/30 shrink-0"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              {muted ? 'Muted' : 'Mute'}
            </button>
          )}
        </div>

        <div className="p-6 space-y-5">
          <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-800 bg-[#0B0F14] p-4">
            <div>
              <p className="text-xs text-slate-400">Played Time</p>
              <p className="font-mono-num text-lg font-semibold text-white mt-0.5">
                {formatDurationHMS(elapsedSec)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Playing Total</p>
              <p className="font-mono-num text-lg font-semibold text-emerald-400 mt-0.5">
                {formatMoney(total, currencySymbol)}
              </p>
            </div>
            <div className="text-xs text-slate-400">
              Time Bill:{' '}
              <span className="font-mono-num text-slate-200">
                {formatMoney(gamingBill, currencySymbol)}
              </span>
            </div>
            <div className="text-xs text-slate-400">
              Food:{' '}
              <span className="font-mono-num text-slate-200">
                {formatMoney(foodBill, currencySymbol)}
              </span>
            </div>
          </div>

          <div>
            <p className="text-xs text-slate-400 mb-2">Extend Playing Time</p>
            <div className="grid grid-cols-3 gap-2">
              {[15, 30, 60].map((min) => (
                <button
                  key={min}
                  type="button"
                  onClick={() => {
                    stopTimeUpAlarmLoop();
                    onExtend(session.id, min);
                  }}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-700 bg-[#0B0F14] py-2 text-xs font-medium text-white hover:border-emerald-500 hover:text-emerald-300"
                >
                  <PlusCircle className="h-3.5 w-3.5" />
                  +{min}m
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => {
                stopTimeUpAlarmLoop();
                onCheckout(session.id);
              }}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500"
            >
              <Receipt className="h-4 w-4" />
              Settle & Print Receipt
            </button>
            <button
              type="button"
              onClick={() => {
                stopTimeUpAlarmLoop();
                onContinueOvertime(session.id);
              }}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-transparent px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <Play className="h-4 w-4" />
              Continue Counting Overtime
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
