import React, { useMemo, useState } from 'react';
import { Printer, X } from 'lucide-react';
import type { CafeSettings, Invoice, ShiftRecord } from '../types.ts';
import { formatDateTime, formatDurationHMS, formatMoney } from '../lib/calc.ts';
import { BRAND_LOGO_SRC } from './SplashScreen.tsx';

interface ReceiptPreviewModalProps {
  settings: CafeSettings;
  invoice?: Invoice | null;
  shiftReport?: ShiftRecord | null;
  onClose: () => void;
}

type PaperSize = '80mm' | '58mm' | 'a4';

/** Deterministic pure-CSS barcode strip generated from a receipt code. */
function ReceiptBarcode({ code }: { code: string }) {
  const bars = useMemo(() => {
    const out: number[] = [];
    const safe = code || 'NL-1001';
    let seed = 0;
    for (let i = 0; i < safe.length; i++) {
      seed = (seed * 31 + safe.charCodeAt(i)) >>> 0;
    }
    for (let i = 0; i < 42; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      out.push(seed % 3 === 0 ? 3 : seed % 2 === 0 ? 2 : 1);
    }
    return out;
  }, [code]);

  return (
    <div className="flex flex-col items-center gap-1 pt-2">
      <div className="flex items-stretch justify-center gap-[1.5px] h-9" aria-hidden="true">
        {bars.map((w, idx) => (
          <span
            key={idx}
            style={{ width: `${w}px` }}
            className={idx % 2 === 0 ? 'bg-black h-full' : 'bg-transparent h-full'}
          />
        ))}
      </div>
      <span className="font-mono-num text-[9px] tracking-[0.28em] text-black font-semibold">
        *{code}*
      </span>
    </div>
  );
}

function ReceiptContent({
  settings,
  invoice,
  shiftReport,
  paperSize,
}: {
  settings: CafeSettings;
  invoice?: Invoice | null;
  shiftReport?: ShiftRecord | null;
  paperSize: PaperSize;
}) {
  const cur = settings.currencySymbol;
  const isA4 = paperSize === 'a4';
  const is58 = paperSize === '58mm';
  const cleanTagline =
    settings.tagline && !/billiard/i.test(settings.tagline)
      ? settings.tagline
      : 'PS5 · PS4 · VR · Racing Wheel · Snack Bar';

  return (
    <div className="bg-white text-black">
      {/* Serrated Ticket Top Edge */}
      <div className="bw-ticket-edge-top" aria-hidden="true" />

      <div className="border-x-2 border-black">
        {/* Bold Inverted Black Hero Header */}
        <div
          className={`bg-black text-white text-center relative overflow-hidden ${
            isA4 ? 'px-7 py-6' : is58 ? 'px-3 py-3.5' : 'px-5 py-5'
          }`}
        >
          {/* Minimal geometric corner ticks */}
          <span aria-hidden="true" className="absolute left-2.5 top-2.5 h-3 w-3 border-l-2 border-t-2 border-white/70" />
          <span aria-hidden="true" className="absolute right-2.5 top-2.5 h-3 w-3 border-r-2 border-t-2 border-white/70" />
          <span aria-hidden="true" className="absolute left-2.5 bottom-2.5 h-3 w-3 border-l-2 border-b-2 border-white/70" />
          <span aria-hidden="true" className="absolute right-2.5 bottom-2.5 h-3 w-3 border-r-2 border-b-2 border-white/70" />

          <div className="flex flex-col items-center gap-2">
            <div className="rounded-full p-[2px] bg-white">
              <img
                src={BRAND_LOGO_SRC}
                alt={settings.cafeName}
                className={`${isA4 ? 'h-14 w-14' : 'h-11 w-11'} rounded-full object-cover grayscale contrast-125 block`}
              />
            </div>
            <div
              className={`font-display font-black uppercase tracking-[0.14em] leading-tight ${
                isA4 ? 'text-2xl' : is58 ? 'text-xs' : 'text-[15px]'
              }`}
            >
              {settings.cafeName}
            </div>
            <div className={`font-mono-num uppercase tracking-[0.16em] text-neutral-300 ${isA4 ? 'text-[10.5px]' : 'text-[8.5px]'}`}>
              {cleanTagline}
            </div>
            <div className={`${isA4 ? 'text-[11px]' : 'text-[9.5px]'} text-neutral-200 space-y-0.5 pt-1 border-t border-white/25 w-full max-w-[260px]`}>
              {settings.address && <div>{settings.address}</div>}
              <div className="flex flex-wrap items-center justify-center gap-x-2">
                {settings.phone && <span>TEL: {settings.phone}</span>}
                {settings.taxId && <span>TAX: {settings.taxId}</span>}
              </div>
            </div>
          </div>
        </div>

        <div className={isA4 ? 'p-6 space-y-5' : is58 ? 'p-2.5 space-y-2.5' : 'p-4 space-y-3.5'}>
          {invoice && (
            <>
              {/* Receipt Ticket Strip */}
              <div className="flex items-center justify-between border-y-2 border-black py-1.5 px-1">
                <div className="min-w-0">
                  <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-neutral-600">
                    Official Bill Receipt
                  </p>
                  <p className={`font-mono-num font-black tracking-wider text-black ${isA4 ? 'text-lg' : 'text-sm'}`}>
                    {invoice.invoiceNumber}
                  </p>
                </div>
                <span
                  className={`font-mono-num font-black uppercase tracking-[0.18em] px-2.5 py-1 border-2 border-black ${
                    invoice.status === 'voided'
                      ? 'bg-white text-black'
                      : 'bg-black text-white'
                  } ${isA4 ? 'text-xs' : 'text-[10px]'}`}
                >
                  {invoice.status === 'voided' ? 'VOIDED' : 'PAID'}
                </span>
              </div>

              {/* Meta Details */}
              <div className={`font-mono-num ${isA4 ? 'text-xs grid grid-cols-2 gap-x-6 gap-y-1.5' : 'text-[10px] space-y-1'} border-b border-dashed border-black pb-3`}>
                <div className="flex justify-between gap-2">
                  <span className="text-neutral-600 uppercase">Date</span>
                  <span className="text-black font-semibold text-right">{formatDateTime(invoice.endedAt)}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-neutral-600 uppercase">Player</span>
                  <span className="text-black font-bold truncate max-w-[165px]">{invoice.customerName}</span>
                </div>
                {invoice.stationName && (
                  <div className="flex justify-between gap-2">
                    <span className="text-neutral-600 uppercase">Station</span>
                    <span className="text-black font-bold">{invoice.stationName}</span>
                  </div>
                )}
                {invoice.type === 'session' && (
                  <div className="flex justify-between gap-2">
                    <span className="text-neutral-600 uppercase">Play Time</span>
                    <span className="text-black font-bold">{formatDurationHMS(invoice.durationSeconds)}</span>
                  </div>
                )}
                {invoice.pricingMode === 'per_frame' && invoice.framesCount != null && (
                  <div className="flex justify-between gap-2">
                    <span className="text-neutral-600 uppercase">Rounds</span>
                    <span className="text-black font-bold">{invoice.framesCount}</span>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <span className="text-neutral-600 uppercase">Payment</span>
                  <span className="uppercase font-black text-black">{invoice.paymentMethod}</span>
                </div>
              </div>

              {/* Itemized List */}
              <div className="space-y-1.5 border-b-2 border-black pb-3">
                <div className={`flex justify-between font-mono-num uppercase tracking-[0.14em] font-black border-b border-black pb-1 ${isA4 ? 'text-[11px]' : 'text-[9.5px]'}`}>
                  <span>Description</span>
                  <span>Amount</span>
                </div>
                <div className={`divide-y divide-dotted divide-neutral-400 font-mono-num ${isA4 ? 'text-xs' : 'text-[10.5px]'}`}>
                  {invoice.gamingSubtotal > 0 && (
                    <div className="py-1.5 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-black">
                          {invoice.stationName || 'Gaming Session'}
                        </p>
                        <p className="text-[9.5px] text-neutral-600">
                          TIME: {formatDurationHMS(invoice.durationSeconds)}
                        </p>
                      </div>
                      <span className="font-bold text-black shrink-0">
                        {formatMoney(invoice.gamingSubtotal, cur)}
                      </span>
                    </div>
                  )}
                  {invoice.foodItems.map((item) => (
                    <div key={item.itemId} className="py-1.5 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-black truncate">{item.name}</p>
                        <p className="text-[9.5px] text-neutral-600">
                          {item.quantity} × {formatMoney(item.unitPrice, cur)}
                        </p>
                      </div>
                      <span className="font-bold text-black shrink-0">
                        {formatMoney(item.unitPrice * item.quantity, cur)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Totals Block */}
              <div className={`font-mono-num ${isA4 ? 'text-xs space-y-1.5' : 'text-[10.5px] space-y-1'}`}>
                <div className="flex justify-between text-neutral-800 px-0.5">
                  <span className="uppercase">Subtotal</span>
                  <span className="font-semibold text-black">{formatMoney(invoice.subtotal, cur)}</span>
                </div>
                {invoice.discountAmount > 0 && (
                  <div className="flex justify-between text-black px-0.5">
                    <span className="uppercase">
                      Discount{invoice.discountType === 'percent' ? ` (${invoice.discountValue}%)` : ''}
                    </span>
                    <span className="font-semibold">-{formatMoney(invoice.discountAmount, cur)}</span>
                  </div>
                )}
                {invoice.taxAmount > 0 && (
                  <div className="flex justify-between text-neutral-800 px-0.5">
                    <span className="uppercase">Tax ({invoice.taxPercent}%)</span>
                    <span className="font-semibold text-black">{formatMoney(invoice.taxAmount, cur)}</span>
                  </div>
                )}

                {/* Oversized Inverted Black Grand Total */}
                <div className={`mt-2 flex items-center justify-between bg-black text-white px-3.5 py-2.5 border-2 border-black ${isA4 ? 'text-lg px-5 py-3.5' : 'text-sm'}`}>
                  <span className="font-display font-black uppercase tracking-[0.14em]">Total</span>
                  <span className="font-mono-num font-black">{formatMoney(invoice.grandTotal, cur)}</span>
                </div>

                {invoice.paymentMethod === 'split' && invoice.splitDetails && (
                  <div className="mt-1.5 border border-black bg-neutral-100 px-2.5 py-1.5 text-[10px] space-y-0.5">
                    <div className="flex justify-between">
                      <span className="uppercase">Cash Paid</span>
                      <span className="font-bold">{formatMoney(invoice.splitDetails.cash, cur)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="uppercase">Digital Paid</span>
                      <span className="font-bold">{formatMoney(invoice.splitDetails.digital, cur)}</span>
                    </div>
                  </div>
                )}
                {invoice.paymentMethod === 'cash' && invoice.amountTendered > 0 && (
                  <div className="mt-1.5 border border-black bg-neutral-100 px-2.5 py-1.5 text-[10px] space-y-0.5">
                    <div className="flex justify-between">
                      <span className="uppercase">Cash Tendered</span>
                      <span className="font-bold">{formatMoney(invoice.amountTendered, cur)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="uppercase">Change Due</span>
                      <span className="font-black">{formatMoney(invoice.changeDue, cur)}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Ticket Barcode */}
              <ReceiptBarcode code={invoice.invoiceNumber} />
            </>
          )}

          {shiftReport && (
            <>
              <div className="flex items-center justify-between border-y-2 border-black py-1.5 px-1">
                <div>
                  <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-neutral-600">
                    Shift Summary Report
                  </p>
                  <p className={`font-mono-num font-black text-black ${isA4 ? 'text-lg' : 'text-sm'}`}>
                    {shiftReport.label}
                  </p>
                </div>
                <span className="font-mono-num font-black uppercase tracking-[0.16em] px-2 py-0.5 bg-black text-white text-[10px]">
                  {shiftReport.endedAt ? 'CLOSED' : 'OPEN'}
                </span>
              </div>

              <div className={`font-mono-num ${isA4 ? 'text-xs' : 'text-[10px]'} border-b border-dashed border-black pb-2.5 space-y-1`}>
                <div className="flex justify-between">
                  <span className="text-neutral-600 uppercase">Opened</span>
                  <span className="font-semibold">{formatDateTime(shiftReport.startedAt)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-600 uppercase">Closed</span>
                  <span className="font-semibold">
                    {shiftReport.endedAt ? formatDateTime(shiftReport.endedAt) : 'In Progress'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-600 uppercase">Invoices</span>
                  <span className="font-black">{shiftReport.invoiceCount}</span>
                </div>
              </div>

              <div className={`font-mono-num ${isA4 ? 'text-xs' : 'text-[10.5px]'} divide-y divide-dotted divide-neutral-400 border-b-2 border-black pb-2`}>
                <div className="flex justify-between py-1.5">
                  <span>GAMING REVENUE</span>
                  <span className="font-bold">{formatMoney(shiftReport.gamingRevenue, cur)}</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span>FOOD & SNACK REVENUE</span>
                  <span className="font-bold">{formatMoney(shiftReport.foodRevenue, cur)}</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span>DISCOUNTS</span>
                  <span className="font-bold">-{formatMoney(shiftReport.discountsTotal, cur)}</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span>TAX COLLECTED</span>
                  <span className="font-bold">{formatMoney(shiftReport.taxTotal, cur)}</span>
                </div>
              </div>

              <div className={`flex items-center justify-between bg-black text-white px-3.5 py-2.5 ${isA4 ? 'text-lg px-5 py-3.5' : 'text-sm'}`}>
                <span className="font-display font-black uppercase tracking-[0.14em]">Net Sales</span>
                <span className="font-mono-num font-black">{formatMoney(shiftReport.netRevenue, cur)}</span>
              </div>

              <div className={`font-mono-num border border-black bg-neutral-100 ${isA4 ? 'p-4 text-xs space-y-1.5' : 'p-2.5 text-[10px] space-y-1'}`}>
                <div className="flex justify-between">
                  <span>OPENING FLOAT</span>
                  <span className="font-semibold">{formatMoney(shiftReport.openingFloat, cur)}</span>
                </div>
                <div className="flex justify-between">
                  <span>CASH COLLECTED</span>
                  <span className="font-semibold">{formatMoney(shiftReport.cashCollected, cur)}</span>
                </div>
                <div className="flex justify-between">
                  <span>UPI / DIGITAL</span>
                  <span className="font-semibold">{formatMoney(shiftReport.upiCollected, cur)}</span>
                </div>
                <div className="flex justify-between">
                  <span>CARD PAYMENTS</span>
                  <span className="font-semibold">{formatMoney(shiftReport.cardCollected, cur)}</span>
                </div>
                <div className="flex justify-between font-black border-t border-black pt-1.5">
                  <span>EXPECTED CASH</span>
                  <span>{formatMoney(shiftReport.expectedCash, cur)}</span>
                </div>
                {shiftReport.countedCash != null && (
                  <>
                    <div className="flex justify-between">
                      <span>COUNTED CASH</span>
                      <span className="font-semibold">{formatMoney(shiftReport.countedCash, cur)}</span>
                    </div>
                    <div className="flex justify-between font-black">
                      <span>VARIANCE</span>
                      <span>{formatMoney(shiftReport.variance ?? 0, cur)}</span>
                    </div>
                  </>
                )}
              </div>

              <ReceiptBarcode code={shiftReport.label.toUpperCase().replace(/[^A-Z0-9]+/g, '-').slice(0, 14) || 'SHIFT'} />
            </>
          )}

          {/* Crisp Framed Thank You Block */}
          <div className="border-2 border-black bg-white p-2.5 text-center space-y-1">
            <p className={`font-display font-black uppercase tracking-[0.12em] text-black ${isA4 ? 'text-sm' : 'text-[10.5px]'}`}>
              ★ Thank You To All Our Customers ★
            </p>
            <p className={`${isA4 ? 'text-xs' : 'text-[9.5px]'} text-neutral-800 leading-snug`}>
              {settings.receiptFooter ||
                'Thank you for playing and dining at Next Level Gaming & Food Cafe. We appreciate every customer — see you again soon!'}
            </p>
            <p className={`font-mono-num uppercase tracking-[0.2em] text-black font-bold border-t border-dashed border-black pt-1 mt-1 ${isA4 ? 'text-[9.5px]' : 'text-[8px]'}`}>
              Game Hard · Eat Well · Next Level
            </p>
          </div>
        </div>
      </div>

      {/* Serrated Ticket Bottom Edge */}
      <div className="bw-ticket-edge-bottom" aria-hidden="true" />
    </div>
  );
}

export function ReceiptPreviewModal({
  settings,
  invoice,
  shiftReport,
  onClose,
}: ReceiptPreviewModalProps) {
  const [paperSize, setPaperSize] = useState<PaperSize>(settings.receiptPaperWidth || '80mm');
  const [printNote, setPrintNote] = useState<string | null>(null);

  if (!invoice && !shiftReport) return null;

  function handlePrint() {
    setPrintNote(null);
    try {
      window.print();
    } catch {
      setPrintNote('Press Ctrl+P (or Cmd+P on Mac) to print this bill.');
    }
  }

  const previewWidthClass =
    paperSize === '58mm'
      ? 'w-[260px]'
      : paperSize === 'a4'
        ? 'w-full max-w-[540px]'
        : 'w-[340px]';

  const printSizeClass =
    paperSize === '58mm' ? 'paper-58mm' : paperSize === 'a4' ? 'paper-a4' : '';

  return (
    <>
      {/* Interactive black & white receipt modal (hidden when printing) */}
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm no-print">
        <div className={`flex max-h-[94vh] w-full ${paperSize === 'a4' ? 'max-w-2xl' : 'max-w-md'} flex-col overflow-hidden rounded-xl border-2 border-black bg-white text-black shadow-2xl`}>
          <div className="flex flex-wrap items-center justify-between gap-3 bg-black px-5 py-3.5 text-white">
            <div>
              <h3 className="font-display text-base font-bold text-white">
                {invoice ? `Receipt · ${invoice.invoiceNumber}` : `Shift Report · ${shiftReport?.label}`}
              </h3>
              <p className="text-xs text-neutral-300">Black & White Ticket Design ({paperSize.toUpperCase()})</p>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-center rounded-md bg-neutral-900 p-0.5 border border-neutral-600 text-[11px] font-semibold">
                {([
                  { id: '80mm', label: '80mm' },
                  { id: '58mm', label: '58mm' },
                  { id: 'a4', label: 'A4' },
                ] as Array<{ id: PaperSize; label: string }>).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPaperSize(opt.id)}
                    className={`rounded px-2.5 py-1 transition-colors ${
                      paperSize === opt.id
                        ? 'bg-white text-black shadow-sm'
                        : 'text-neutral-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close receipt preview"
                className="rounded-lg p-1.5 text-neutral-300 hover:bg-neutral-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto bg-neutral-200 p-5 flex justify-center">
            <div className={`${previewWidthClass} drop-shadow-xl`}>
              <ReceiptContent
                settings={settings}
                invoice={invoice}
                shiftReport={shiftReport}
                paperSize={paperSize}
              />
            </div>
          </div>

          {printNote && (
            <div className="bg-neutral-100 px-5 py-2 text-center text-xs font-medium text-black border-t border-black">
              {printNote}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-black bg-white px-5 py-3.5">
            <span className="text-[11px] font-medium text-neutral-600 hidden sm:inline">
              Ready for 80mm / 58mm thermal or A4 printer
            </span>
            <div className="flex items-center gap-2.5 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border-2 border-black bg-white px-4 py-2 text-sm font-bold text-black hover:bg-neutral-100"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-2 rounded-lg bg-black px-5 py-2 text-sm font-bold text-white hover:bg-neutral-800"
              >
                <Printer className="h-4 w-4" />
                Print Bill
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Dedicated sibling rendered strictly on print media */}
      <div
        className={`hidden print-only-receipt ${printSizeClass}`}
        aria-hidden="true"
      >
        <ReceiptContent
          settings={settings}
          invoice={invoice}
          shiftReport={shiftReport}
          paperSize={paperSize}
        />
      </div>
    </>
  );
}
