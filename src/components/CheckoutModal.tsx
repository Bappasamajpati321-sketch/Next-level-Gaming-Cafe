import React, { useMemo, useState } from 'react';
import { Banknote, CheckCircle2, CreditCard, Printer, Smartphone, Split, X } from 'lucide-react';
import type { ActiveSession, CafeSettings, PaymentMethod } from '../types.ts';
import {
  calculateInvoiceTotals,
  calculateLivePlayingMoney,
  calculateSessionGamingCharge,
  formatDurationHMS,
  formatMoney,
  getActiveElapsedMs,
  roundMoney,
} from '../lib/calc.ts';

interface CheckoutModalProps {
  session: ActiveSession;
  nowMs: number;
  settings: CafeSettings;
  onComplete: (params: {
    sessionId: string;
    gamingSubtotal: number;
    durationSeconds: number;
    discountType: 'flat' | 'percent';
    discountValue: number;
    paymentMethod: PaymentMethod;
    splitCash: number;
    splitDigital: number;
    amountTendered: number;
    printAfter: boolean;
    notes: string;
  }) => void;
  onClose: () => void;
}

export function CheckoutModal({ session, nowMs, settings, onComplete, onClose }: CheckoutModalProps) {
  const elapsedSeconds = Math.floor(getActiveElapsedMs(session, nowMs) / 1000);
  const exactPlayingMoney = calculateLivePlayingMoney(session, nowMs);
  const roundedOrMinCharge = calculateSessionGamingCharge(session, nowMs);

  const [manualGaming, setManualGaming] = useState<string>(String(exactPlayingMoney));
  const [discountType, setDiscountType] = useState<'flat' | 'percent'>('flat');
  const [discountValue, setDiscountValue] = useState<string>('0');
  const [taxEnabled, setTaxEnabled] = useState<boolean>(settings.taxEnabled);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [amountTendered, setAmountTendered] = useState<string>('');
  const [splitCash, setSplitCash] = useState<string>('0');
  const [notes, setNotes] = useState<string>(session.notes || '');

  const parsedGaming = Math.max(0, Number(manualGaming) || 0);
  const totals = useMemo(
    () =>
      calculateInvoiceTotals({
        gamingSubtotal: parsedGaming,
        foodItems: session.foodOrders,
        discountType,
        discountValue: Number(discountValue) || 0,
        taxEnabled,
        taxPercent: settings.taxPercent,
      }),
    [parsedGaming, session.foodOrders, discountType, discountValue, taxEnabled, settings.taxPercent],
  );

  const cur = settings.currencySymbol;
  const effectiveTendered = amountTendered === '' ? totals.grandTotal : Math.max(0, Number(amountTendered) || 0);
  const changeDue = roundMoney(Math.max(0, effectiveTendered - totals.grandTotal));
  const parsedSplitCash = roundMoney(Math.min(totals.grandTotal, Math.max(0, Number(splitCash) || 0)));
  const parsedSplitDigital = roundMoney(Math.max(0, totals.grandTotal - parsedSplitCash));

  const quickCashOptions = useMemo(() => {
    const base = Math.ceil(totals.grandTotal);
    const set = new Set<number>([base]);
    const steps = [50, 100, 200, 500, 1000, 2000];
    for (const st of steps) {
      const rounded = Math.ceil(base / st) * st;
      if (rounded > base) set.add(rounded);
    }
    return Array.from(set).slice(0, 4);
  }, [totals.grandTotal]);

  function handleConfirm(printAfter: boolean) {
    onComplete({
      sessionId: session.id,
      gamingSubtotal: totals.gamingSubtotal,
      durationSeconds: elapsedSeconds,
      discountType,
      discountValue: Number(discountValue) || 0,
      paymentMethod,
      splitCash: parsedSplitCash,
      splitDigital: parsedSplitDigital,
      amountTendered: paymentMethod === 'cash' ? effectiveTendered : totals.grandTotal,
      printAfter,
      notes,
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border-2 border-black bg-white text-black shadow-2xl">
        {/* Solid Black Header */}
        <div className="flex items-center justify-between bg-black px-6 py-4 text-white">
          <div>
            <h3 className="font-display text-lg font-bold text-white">
              Checkout & Bill · {session.stationName}
            </h3>
            <p className="text-xs text-neutral-300">
              {session.customerName} · Elapsed {formatDurationHMS(elapsedSeconds)}
              {session.pricingMode === 'per_frame' ? ` · ${session.framesCount} frames` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close checkout"
            className="rounded-lg p-2 text-neutral-300 hover:bg-neutral-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto bg-white p-6 space-y-6">
          {/* Gaming & Food Summary */}
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="rounded-lg border border-black bg-neutral-50 p-4">
              <label className="block text-xs font-bold text-black mb-1.5 uppercase tracking-wide">
                Gaming Charge ({session.pricingMode === 'per_frame' ? 'Frames' : session.pricingMode})
              </label>
              <div className="flex items-center gap-2">
                <span className="font-mono-num font-bold text-black">{cur}</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={manualGaming}
                  onChange={(e) => setManualGaming(e.target.value)}
                  className="font-mono-num w-full rounded-md border border-black bg-white px-3 py-1.5 text-base font-bold text-black focus:outline-none focus:ring-2 focus:ring-black/20"
                />
              </div>
              <p className="mt-1.5 text-[11px] text-neutral-700 font-mono-num">
                {session.pricingMode === 'per_frame'
                  ? `${session.framesCount} frames × ${formatMoney(session.rateSnapshot.perFrameRate, cur)} = ${formatMoney(exactPlayingMoney, cur)}`
                  : `${formatDurationHMS(elapsedSeconds)} × ${formatMoney(session.rateSnapshot.hourlyRate, cur)}/hr = ${formatMoney(exactPlayingMoney, cur)}`}
              </p>
              {roundedOrMinCharge !== exactPlayingMoney && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setManualGaming(String(exactPlayingMoney))}
                    className="rounded border border-black bg-white px-2.5 py-0.5 font-semibold text-black hover:bg-neutral-200"
                  >
                    Use Exact ({formatMoney(exactPlayingMoney, cur)})
                  </button>
                  <button
                    type="button"
                    onClick={() => setManualGaming(String(roundedOrMinCharge))}
                    className="rounded border border-black bg-white px-2.5 py-0.5 font-semibold text-black hover:bg-neutral-200"
                  >
                    Use Min/Round ({formatMoney(roundedOrMinCharge, cur)})
                  </button>
                </div>
              )}
            </div>

            <div className="rounded-lg border border-black bg-neutral-50 p-4">
              <p className="text-xs font-bold text-black mb-1.5 uppercase tracking-wide">Snack Bar & Food Orders</p>
              <p className="font-mono-num text-2xl font-bold text-black">
                {formatMoney(totals.foodSubtotal, cur)}
              </p>
              <p className="mt-1 text-[11px] text-neutral-600">
                {session.foodOrders.length === 0
                  ? 'No food added'
                  : `${session.foodOrders.reduce((s, o) => s + o.quantity, 0)} items ordered`}
              </p>
            </div>
          </div>

          {session.foodOrders.length > 0 && (
            <div className="rounded-lg border border-black bg-white overflow-hidden">
              <div className="bg-black px-4 py-1.5 flex justify-between text-[11px] font-bold text-white uppercase">
                <span>Ordered Food Item</span>
                <span>Amount</span>
              </div>
              <div className="divide-y divide-neutral-300">
                {session.foodOrders.map((item, idx) => (
                  <div
                    key={item.itemId}
                    className={`flex items-center justify-between px-4 py-2 text-xs ${
                      idx % 2 === 1 ? 'bg-neutral-100' : 'bg-white'
                    }`}
                  >
                    <span className="text-black font-medium">
                      {item.quantity}x {item.name}
                    </span>
                    <span className="font-mono-num font-bold text-black">
                      {formatMoney(item.unitPrice * item.quantity, cur)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Discount & Tax */}
          <div className="grid sm:grid-cols-2 gap-4 items-end">
            <div>
              <label className="block text-xs font-bold text-black mb-1.5 uppercase tracking-wide">Discount</label>
              <div className="flex rounded-lg overflow-hidden border border-black bg-white">
                <button
                  type="button"
                  onClick={() => setDiscountType('flat')}
                  className={`px-3 py-2 text-xs font-bold transition-colors ${
                    discountType === 'flat' ? 'bg-black text-white' : 'bg-neutral-100 text-black hover:bg-neutral-200'
                  }`}
                >
                  {cur}
                </button>
                <button
                  type="button"
                  onClick={() => setDiscountType('percent')}
                  className={`px-3 py-2 text-xs font-bold transition-colors ${
                    discountType === 'percent' ? 'bg-black text-white' : 'bg-neutral-100 text-black hover:bg-neutral-200'
                  }`}
                >
                  %
                </button>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  className="font-mono-num w-full bg-white px-3 py-2 text-sm font-semibold text-black focus:outline-none"
                />
              </div>
            </div>

            <label className="flex items-center justify-between rounded-lg border border-black bg-neutral-50 px-4 py-2.5 cursor-pointer">
              <span className="text-sm font-semibold text-black">Apply Tax ({settings.taxPercent}%)</span>
              <input
                type="checkbox"
                checked={taxEnabled}
                onChange={(e) => setTaxEnabled(e.target.checked)}
                className="h-4 w-4 accent-black rounded"
              />
            </label>
          </div>

          {/* Payment Method */}
          <div>
            <p className="text-xs font-bold text-black mb-2 uppercase tracking-wide">Payment Method</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[
                { id: 'cash' as const, label: 'Cash', icon: Banknote },
                { id: 'upi' as const, label: 'UPI / QR', icon: Smartphone },
                { id: 'card' as const, label: 'Card', icon: CreditCard },
                { id: 'split' as const, label: 'Split', icon: Split },
              ].map((m) => {
                const Icon = m.icon;
                const active = paymentMethod === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaymentMethod(m.id)}
                    className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-bold transition-colors ${
                      active
                        ? 'border-black bg-black text-white'
                        : 'border-black bg-white text-black hover:bg-neutral-100'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          {paymentMethod === 'cash' && (
            <div className="rounded-lg border border-black bg-neutral-50 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="text-xs font-bold text-black uppercase tracking-wide">Cash Tendered ({cur})</label>
                <div className="flex items-center gap-1.5">
                  {quickCashOptions.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setAmountTendered(String(amt))}
                      className="rounded border border-black bg-white px-2.5 py-1 font-mono-num text-xs font-bold text-black hover:bg-neutral-200"
                    >
                      {cur}{amt}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-3 items-center">
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={amountTendered}
                  placeholder={String(totals.grandTotal)}
                  onChange={(e) => setAmountTendered(e.target.value)}
                  className="font-mono-num w-full rounded-lg border border-black bg-white px-3 py-2 text-base font-bold text-black focus:outline-none"
                />
                <div className="flex items-center justify-between rounded-lg bg-white px-4 py-2 border border-black">
                  <span className="text-xs font-semibold text-neutral-700">Change Due</span>
                  <span className="font-mono-num text-base font-bold text-black">
                    {formatMoney(changeDue, cur)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {paymentMethod === 'split' && (
            <div className="grid sm:grid-cols-2 gap-3 rounded-lg border border-black bg-neutral-50 p-4">
              <div>
                <label className="block text-xs font-bold text-black mb-1 uppercase tracking-wide">Cash Portion ({cur})</label>
                <input
                  type="number"
                  min={0}
                  max={totals.grandTotal}
                  step="0.01"
                  value={splitCash}
                  onChange={(e) => setSplitCash(e.target.value)}
                  className="font-mono-num w-full rounded-lg border border-black bg-white px-3 py-2 text-sm font-bold text-black focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-black mb-1 uppercase tracking-wide">UPI / Card Portion ({cur})</label>
                <div className="font-mono-num w-full rounded-lg border border-black bg-white px-3 py-2 text-sm font-bold text-black">
                  {formatMoney(parsedSplitDigital, cur)}
                </div>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-black mb-1.5 uppercase tracking-wide">Invoice Notes (Optional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Paid with tip, regular member..."
              className="w-full rounded-lg border border-black bg-white px-3 py-2 text-sm text-black placeholder:text-neutral-400 focus:outline-none"
            />
          </div>

          {/* Final Black & White Breakdown */}
          <div className="rounded-lg border-2 border-black bg-neutral-50 p-4 space-y-2 text-sm">
            <div className="flex justify-between text-black">
              <span>Subtotal</span>
              <span className="font-mono-num font-semibold">{formatMoney(totals.subtotal, cur)}</span>
            </div>
            {totals.discountAmount > 0 && (
              <div className="flex justify-between text-black">
                <span>Discount</span>
                <span className="font-mono-num font-semibold">-{formatMoney(totals.discountAmount, cur)}</span>
              </div>
            )}
            {totals.taxAmount > 0 && (
              <div className="flex justify-between text-black">
                <span>Tax ({totals.taxPercent}%)</span>
                <span className="font-mono-num font-semibold">{formatMoney(totals.taxAmount, cur)}</span>
              </div>
            )}
            <div className="flex items-center justify-between bg-black px-4 py-3 text-lg font-bold text-white mt-2">
              <span>GRAND TOTAL</span>
              <span className="font-mono-num">{formatMoney(totals.grandTotal, cur)}</span>
            </div>
            <p className="text-center text-[11px] font-semibold text-neutral-700 pt-1">
              Thank you to all our valued customers for playing &amp; dining with us!
            </p>
          </div>
        </div>

        {/* Crisp White & Black Footer */}
        <div className="flex flex-wrap items-center justify-end gap-3 border-t-2 border-black bg-neutral-100 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border-2 border-black bg-white px-4 py-2 text-sm font-bold text-black hover:bg-neutral-200"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => handleConfirm(false)}
            className="inline-flex items-center gap-2 rounded-lg border-2 border-black bg-white px-4 py-2 text-sm font-bold text-black hover:bg-neutral-200"
          >
            <CheckCircle2 className="h-4 w-4" />
            Complete Bill
          </button>
          <button
            type="button"
            onClick={() => handleConfirm(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-black px-5 py-2 text-sm font-bold text-white hover:bg-neutral-800"
          >
            <Printer className="h-4 w-4" />
            Complete & Print Bill
          </button>
        </div>
      </div>
    </div>
  );
}
