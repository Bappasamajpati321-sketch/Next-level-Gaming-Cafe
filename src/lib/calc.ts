import type { ActiveSession, BillingRounding, Invoice, OrderItem, ShiftRecord } from '../types.ts';

/** Round monetary amounts precisely to 2 decimal places avoiding float drift. */
export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatMoney(value: number, symbol = '₹'): string {
  const safe = roundMoney(value);
  return `${symbol}${safe.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDurationHMS(totalSeconds: number): string {
  const secs = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}

export function formatDurationShort(totalSeconds: number): string {
  const secs = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return `${secs}s`;
}

export function getActiveElapsedMs(session: ActiveSession, nowMs: number): number {
  const effectiveEnd = session.isPaused && session.pausedAt ? session.pausedAt : nowMs;
  return Math.max(0, effectiveEnd - session.startTime - (session.totalPausedMs || 0));
}

export function getRemainingMs(session: ActiveSession, nowMs: number): number | null {
  if (session.plannedDurationMinutes == null) return null;
  const elapsedMs = getActiveElapsedMs(session, nowMs);
  return session.plannedDurationMinutes * 60_000 - elapsedMs;
}

function applyBillingRounding(seconds: number, rounding: BillingRounding): number {
  if (seconds <= 0) return 0;
  switch (rounding) {
    case '1min':
      return Math.ceil(seconds / 60) * 60;
    case '5min':
      return Math.ceil(seconds / 300) * 300;
    case '15min':
      return Math.ceil(seconds / 900) * 900;
    case '30min':
      return Math.ceil(seconds / 1800) * 1800;
    case 'exact':
    default:
      return seconds;
  }
}

/** Exact money accrued strictly from live active playing time (ticks smoothly every second). */
export function calculateLivePlayingMoney(session: ActiveSession, nowMs: number): number {
  const elapsedSec = getActiveElapsedMs(session, nowMs) / 1000;
  const { hourlyRate, perFrameRate, packagePrice, packageMinutes } = session.rateSnapshot;

  if (session.pricingMode === 'per_frame') {
    return roundMoney(Math.max(0, session.framesCount) * perFrameRate);
  }

  if (session.pricingMode === 'package' && packagePrice != null && packageMinutes != null) {
    const plannedSec = packageMinutes * 60;
    if (elapsedSec <= plannedSec || !session.overtimeMode) {
      return roundMoney(packagePrice);
    }
    const extraSec = elapsedSec - plannedSec;
    return roundMoney(packagePrice + (extraSec / 3600) * hourlyRate);
  }

  return roundMoney((elapsedSec / 3600) * hourlyRate);
}

export function calculateSessionGamingCharge(session: ActiveSession, nowMs: number): number {
  const elapsedSec = getActiveElapsedMs(session, nowMs) / 1000;
  const { hourlyRate, perFrameRate, minimumCharge, rounding, packagePrice, packageMinutes } =
    session.rateSnapshot;

  if (session.pricingMode === 'per_frame') {
    const raw = Math.max(0, session.framesCount) * perFrameRate;
    return roundMoney(Math.max(raw, minimumCharge));
  }

  if (session.pricingMode === 'package' && packagePrice != null && packageMinutes != null) {
    const plannedSec = packageMinutes * 60;
    if (elapsedSec <= plannedSec || !session.overtimeMode) {
      return roundMoney(Math.max(packagePrice, minimumCharge));
    }
    const extraSec = applyBillingRounding(elapsedSec - plannedSec, rounding);
    const extraCharge = (extraSec / 3600) * hourlyRate;
    return roundMoney(Math.max(packagePrice + extraCharge, minimumCharge));
  }

  const billedSec = applyBillingRounding(elapsedSec, rounding);
  const raw = (billedSec / 3600) * hourlyRate;
  return roundMoney(Math.max(raw, elapsedSec > 0 ? minimumCharge : 0));
}

export function calculateFoodTotals(items: OrderItem[]): { subtotal: number; costTotal: number } {
  let subtotal = 0;
  let costTotal = 0;
  for (const item of items) {
    subtotal += item.unitPrice * item.quantity;
    costTotal += item.costPrice * item.quantity;
  }
  return {
    subtotal: roundMoney(subtotal),
    costTotal: roundMoney(costTotal),
  };
}

export function calculateInvoiceTotals(params: {
  gamingSubtotal: number;
  foodItems: OrderItem[];
  discountType: 'flat' | 'percent';
  discountValue: number;
  taxEnabled: boolean;
  taxPercent: number;
}) {
  const gamingSubtotal = roundMoney(Math.max(0, params.gamingSubtotal));
  const { subtotal: foodSubtotal, costTotal: foodCostTotal } = calculateFoodTotals(params.foodItems);
  const subtotal = roundMoney(gamingSubtotal + foodSubtotal);

  const safeDiscountVal = Math.max(0, Number(params.discountValue) || 0);
  const discountAmount = roundMoney(
    params.discountType === 'percent'
      ? Math.min(subtotal, (subtotal * Math.min(100, safeDiscountVal)) / 100)
      : Math.min(subtotal, safeDiscountVal),
  );

  const taxableBase = roundMoney(Math.max(0, subtotal - discountAmount));
  const effectiveTaxPct = params.taxEnabled ? Math.max(0, params.taxPercent) : 0;
  const taxAmount = roundMoney((taxableBase * effectiveTaxPct) / 100);
  const grandTotal = roundMoney(taxableBase + taxAmount);

  return {
    gamingSubtotal,
    foodSubtotal,
    foodCostTotal,
    subtotal,
    discountAmount,
    taxPercent: effectiveTaxPct,
    taxAmount,
    grandTotal,
  };
}

export function computeShiftStats(shift: ShiftRecord, invoices: Invoice[]) {
  const relevant = invoices.filter((inv) => inv.status === 'paid' && inv.shiftId === shift.id);
  let cashCollected = 0;
  let upiCollected = 0;
  let cardCollected = 0;
  let gamingRevenue = 0;
  let foodRevenue = 0;
  let discountsTotal = 0;
  let taxTotal = 0;
  let netRevenue = 0;

  for (const inv of relevant) {
    netRevenue += inv.grandTotal;
    gamingRevenue += inv.gamingSubtotal;
    foodRevenue += inv.foodSubtotal;
    discountsTotal += inv.discountAmount;
    taxTotal += inv.taxAmount;
    if (inv.paymentMethod === 'cash') cashCollected += inv.grandTotal;
    else if (inv.paymentMethod === 'upi') upiCollected += inv.grandTotal;
    else if (inv.paymentMethod === 'card') cardCollected += inv.grandTotal;
    else if (inv.paymentMethod === 'split' && inv.splitDetails) {
      cashCollected += inv.splitDetails.cash;
      upiCollected += inv.splitDetails.digital;
    }
  }

  return {
    invoiceCount: relevant.length,
    cashCollected: roundMoney(cashCollected),
    upiCollected: roundMoney(upiCollected),
    cardCollected: roundMoney(cardCollected),
    gamingRevenue: roundMoney(gamingRevenue),
    foodRevenue: roundMoney(foodRevenue),
    discountsTotal: roundMoney(discountsTotal),
    taxTotal: roundMoney(taxTotal),
    netRevenue: roundMoney(netRevenue),
    expectedCash: roundMoney(shift.openingFloat + cashCollected),
  };
}

export function formatTimeStamp(value: string | number): string {
  const d = new Date(value);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatDateTime(value: string | number): string {
  const d = new Date(value);
  return `${d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })} · ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

export function isSameLocalDay(a: number | string, b: number | string): boolean {
  const da = new Date(a);
  const db = new Date(b);
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  );
}
