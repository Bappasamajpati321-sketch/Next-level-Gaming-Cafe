import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  Coffee,
  FileSpreadsheet,
  Gamepad2,
  LayoutDashboard,
  LogOut,
  Menu,
  RefreshCw,
  Settings,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  ActiveSession,
  CafeSettings,
  CafeState,
  FoodCategoryDef,
  FoodItem,
  GameStation,
  InventoryLog,
  Invoice,
  NavTab,
  OrderItem,
  PaymentMethod,
  PricingMode,
  ShiftRecord,
} from './types.ts';
import { DEFAULT_CONSOLE_TYPES, DEFAULT_FOOD_CATEGORIES } from './lib/image.ts';
import { api, setAuthToken, type AuthResponse } from './lib/api.ts';
import {
  calculateInvoiceTotals,
  computeShiftStats,
  formatDurationHMS,
  getRemainingMs,
  roundMoney,
} from './lib/calc.ts';
import { playSuccessChime, playTimeUpChime, playWarningChime, unlockAudio } from './lib/sound.ts';
import { LoginView } from './components/LoginView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { AddFoodModal } from './components/AddFoodModal.tsx';
import { CheckoutModal } from './components/CheckoutModal.tsx';
import { TimeUpModal } from './components/TimeUpModal.tsx';
import { ShiftWarningModal } from './components/ShiftWarningModal.tsx';
import { ReceiptPreviewModal } from './components/ReceiptPreviewModal.tsx';
import { BRAND_LOGO_SRC, SplashScreen } from './components/SplashScreen.tsx';

const NewCustomerView = lazy(() =>
  import('./components/NewCustomerView.tsx').then((m) => ({ default: m.NewCustomerView })),
);
const GamesView = lazy(() =>
  import('./components/GamesView.tsx').then((m) => ({ default: m.GamesView })),
);
const InventoryView = lazy(() =>
  import('./components/InventoryView.tsx').then((m) => ({ default: m.InventoryView })),
);
const InvoicesView = lazy(() =>
  import('./components/InvoicesView.tsx').then((m) => ({ default: m.InvoicesView })),
);
const CustomersView = lazy(() =>
  import('./components/CustomersView.tsx').then((m) => ({ default: m.CustomersView })),
);
const ShiftsView = lazy(() =>
  import('./components/ShiftsView.tsx').then((m) => ({ default: m.ShiftsView })),
);
const SettingsToolsView = lazy(() =>
  import('./components/SettingsToolsView.tsx').then((m) => ({ default: m.SettingsToolsView })),
);

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Live Floor', icon: LayoutDashboard },
  { id: 'new-customer', label: 'New Customer', icon: UserPlus },
  { id: 'games', label: 'Games & Pricing', icon: Gamepad2 },
  { id: 'inventory', label: 'Snack Bar', icon: Coffee },
  { id: 'invoices', label: 'Financial Logs', icon: FileSpreadsheet },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'shifts', label: 'Shift Reports', icon: Clock },
  { id: 'settings', label: 'Settings & Tools', icon: Settings },
];

function normalizeCafeState(raw: CafeState): CafeState {
  const existing = Array.isArray(raw.foodCategories) && raw.foodCategories.length > 0
    ? raw.foodCategories
    : DEFAULT_FOOD_CATEGORIES.map((c) => ({ ...c }));
  const seen = new Set(existing.map((c) => c.name.trim().toLowerCase()));
  const extras: FoodCategoryDef[] = [];
  for (const item of raw.foodItems || []) {
    const key = (item.category || '').trim().toLowerCase();
    if (key && !seen.has(key)) {
      seen.add(key);
      extras.push({
        id: `cat-${key.replace(/[^a-z0-9]+/g, '-')}-${extras.length}`,
        name: item.category.trim(),
        sortOrder: existing.length + extras.length + 1,
      });
    }
  }
  const existingConsoleTypes =
    Array.isArray(raw.consoleTypes) && raw.consoleTypes.length > 0
      ? raw.consoleTypes
      : [...DEFAULT_CONSOLE_TYPES];
  const seenConsole = new Set(existingConsoleTypes.map((c) => c.trim().toLowerCase()));
  const extraConsoles: string[] = [];
  for (const g of raw.games || []) {
    const ct = (g.consoleType || '').trim();
    const key = ct.toLowerCase();
    if (ct && !seenConsole.has(key)) {
      seenConsole.add(key);
      extraConsoles.push(ct);
    }
  }
  return {
    ...raw,
    consoleTypes: [...existingConsoleTypes, ...extraConsoles],
    foodCategories: [...existing, ...extras],
  };
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [envConfigured, setEnvConfigured] = useState(false);
  const [adminLoginId, setAdminLoginId] = useState<string | null>(null);

  const handleSplashComplete = useCallback(() => {
    setShowSplash(false);
  }, []);

  const [state, setState] = useState<CafeState | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [preselectedStationId, setPreselectedStationId] = useState<string | null>(null);

  const [nowMs, setNowMs] = useState(() => Date.now());

  // Modals
  const [foodModalSessionId, setFoodModalSessionId] = useState<string | null>(null);
  const [checkoutSessionId, setCheckoutSessionId] = useState<string | null>(null);
  const [timeUpQueue, setTimeUpQueue] = useState<string[]>([]);
  const [showShiftWarning, setShowShiftWarning] = useState(false);
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);
  const [previewShiftReport, setPreviewShiftReport] = useState<ShiftRecord | null>(null);

  // Toast & sync feedback
  const [toast, setToast] = useState<{ msg: string; tone: 'success' | 'error' } | null>(null);
  const [syncError, setSyncError] = useState(false);
  const [retryingSync, setRetryingSync] = useState(false);
  const toastTimerRef = useRef<number | null>(null);
  const saveTimerRef = useRef<number | null>(null);

  const notify = useCallback((msg: string, tone: 'success' | 'error' = 'success') => {
    setToast({ msg, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Unlock browser audio on first gesture so loud timer alarms always play reliably
  useEffect(() => {
    const unlock = () => {
      unlockAudio();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Load initial auth status
  useEffect(() => {
    api
      .getAuthStatus()
      .then((res) => {
        setNeedsSetup(res.needsSetup);
        setEnvConfigured(res.envConfigured);
      })
      .catch(() => {})
      .finally(() => setAuthReady(true));
  }, []);

  const hasLiveActivity = Boolean(
    state && (state.activeSessions.length > 0 || state.activeShift),
  );

  // Global 1-second clock tick — pauses completely when idle to save CPU & keep UI snappy
  useEffect(() => {
    if (!adminLoginId || !hasLiveActivity) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [adminLoginId, hasLiveActivity]);

  const persistState = useCallback(
    (next: CafeState, immediate = false) => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      const runSave = () => {
        api
          .saveState(next)
          .then(() => {
            setSyncError(false);
          })
          .catch((err) => {
            if (err?.status === 401) {
              setAuthToken(null);
              setAdminLoginId(null);
              setState(null);
            } else {
              setSyncError(true);
              notify('Failed to sync changes to server. Use Retry Sync.', 'error');
            }
          })
          .finally(() => {
            if (immediate) setRetryingSync(false);
          });
      };
      if (immediate) {
        setRetryingSync(true);
        runSave();
      } else {
        saveTimerRef.current = window.setTimeout(runSave, 300);
      }
    },
    [notify],
  );

  const updateState = useCallback(
    (updater: (prev: CafeState) => CafeState) => {
      setState((prev) => {
        if (!prev) return prev;
        const next = updater(prev);
        persistState(next);
        return next;
      });
    },
    [persistState],
  );

  // Player time-up popup & 2-minute shift warning watcher
  useEffect(() => {
    if (!state) return;

    // Check active sessions for time-up
    const newlyExpired: string[] = [];
    for (const s of state.activeSessions) {
      if (s.isPaused || s.overtimeMode || s.timeUpShown || s.plannedDurationMinutes == null) continue;
      const rem = getRemainingMs(s, nowMs);
      if (rem != null && rem <= 0) {
        newlyExpired.push(s.id);
      }
    }
    if (newlyExpired.length > 0) {
      if (state.settings.soundEnabled && !state.settings.timeUpPopupEnabled) playTimeUpChime();
      setState((prev) => {
        if (!prev) return prev;
        const next = {
          ...prev,
          activeSessions: prev.activeSessions.map((s) =>
            newlyExpired.includes(s.id) ? { ...s, timeUpShown: true } : s,
          ),
        };
        persistState(next);
        return next;
      });
      if (state.settings.timeUpPopupEnabled) {
        setTimeUpQueue((prev) => [...prev, ...newlyExpired.filter((id) => !prev.includes(id))]);
      }
    }

    // Check shift 2-minute end warning
    if (state.activeShift && !state.activeShift.warningShown) {
      const warnMs = state.settings.shiftWarningMinutes * 60_000;
      const rem = state.activeShift.plannedEndAt - nowMs;
      if (rem <= warnMs && rem > -3600_000) {
        if (state.settings.soundEnabled) playWarningChime();
        setShowShiftWarning(true);
        setState((prev) => {
          if (!prev || !prev.activeShift) return prev;
          const next = {
            ...prev,
            activeShift: { ...prev.activeShift, warningShown: true },
          };
          persistState(next);
          return next;
        });
      }
    }
  }, [nowMs, state, persistState]);

  async function handleAuthenticated(auth: AuthResponse) {
    setAuthToken(auth.token);
    setAdminLoginId(auth.loginId);
    setEnvConfigured(auth.envConfigured);
    setNeedsSetup(false);
    try {
      const loaded = await api.getState();
      setState(normalizeCafeState(loaded));
      setSyncError(false);
    } catch {
      notify('Unable to load cafe data from server.', 'error');
    }
  }

  async function handleLogout() {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    setAuthToken(null);
    setAdminLoginId(null);
    setState(null);
    setShowShiftWarning(false);
    setTimeUpQueue([]);
  }

  const activeStationIds = useMemo(
    () => new Set(state?.activeSessions.map((s) => s.stationId) || []),
    [state?.activeSessions],
  );

  // Actions
  function handleQuickStart(station: GameStation) {
    setPreselectedStationId(station.id);
    setActiveTab('new-customer');
  }

  function handleStartSession(params: {
    station: GameStation;
    customerName: string;
    customerPhone: string;
    existingCustomerId?: string;
    pricingMode: PricingMode;
    plannedDurationMinutes: number | null;
    selectedPackageId?: string;
    foodCart: OrderItem[];
    notes: string;
  }) {
    const pkg = params.selectedPackageId
      ? params.station.packages.find((p) => p.id === params.selectedPackageId)
      : undefined;

    const sessionId = `sess-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const now = Date.now();
    const isoNow = new Date(now).toISOString();

    const newSession: ActiveSession = {
      id: sessionId,
      stationId: params.station.id,
      stationName: params.station.name,
      stationCategory: params.station.category,
      customerId: params.existingCustomerId,
      customerName: params.customerName,
      customerPhone: params.customerPhone,
      pricingMode: params.pricingMode,
      rateSnapshot: {
        hourlyRate: params.station.hourlyRate,
        perFrameRate: params.station.perFrameRate,
        minimumCharge: params.station.minimumCharge,
        rounding: params.station.rounding,
        packageLabel: pkg?.label,
        packagePrice: pkg?.price,
        packageMinutes: pkg?.durationMinutes,
      },
      startTime: now,
      plannedDurationMinutes: params.plannedDurationMinutes,
      framesCount: params.pricingMode === 'per_frame' ? 1 : 0,
      isPaused: false,
      pausedAt: null,
      totalPausedMs: 0,
      overtimeMode: false,
      warningShown: false,
      timeUpShown: false,
      foodOrders: params.foodCart,
      notes: params.notes,
    };

    updateState((prev) => {
      // Deduct food cart from inventory & write logs
      const newLogs: InventoryLog[] = [];
      const nextFood = prev.foodItems.map((fi) => {
        const ordered = params.foodCart.find((c) => c.itemId === fi.id);
        if (!ordered) return fi;
        const newStock = Math.max(0, fi.stock - ordered.quantity);
        newLogs.push({
          id: `log-${Date.now().toString(36)}-${fi.id}`,
          itemId: fi.id,
          itemName: fi.name,
          change: -ordered.quantity,
          previousStock: fi.stock,
          newStock,
          reason: 'sale',
          note: `Session ${params.station.name}`,
          timestamp: isoNow,
        });
        return { ...fi, stock: newStock };
      });

      // Upsert customer record if named (not plain walk-in)
      let nextCustomers = prev.customers;
      let resolvedCustomerId = params.existingCustomerId;
      if (params.existingCustomerId) {
        nextCustomers = prev.customers.map((c) =>
          c.id === params.existingCustomerId
            ? { ...c, phone: params.customerPhone || c.phone, lastVisitAt: isoNow }
            : c,
        );
      } else if (params.customerName && params.customerName !== 'Walk-in Player') {
        resolvedCustomerId = `cust-${Date.now().toString(36)}`;
        nextCustomers = [
          {
            id: resolvedCustomerId,
            name: params.customerName,
            phone: params.customerPhone,
            notes: params.notes,
            visits: 0,
            totalSpent: 0,
            lastVisitAt: isoNow,
            createdAt: isoNow,
          },
          ...prev.customers,
        ];
      }

      return {
        ...prev,
        activeSessions: [{ ...newSession, customerId: resolvedCustomerId }, ...prev.activeSessions],
        foodItems: nextFood,
        inventoryLogs: [...newLogs, ...prev.inventoryLogs].slice(0, 1000),
        customers: nextCustomers,
      };
    });

    if (state?.settings.soundEnabled) playSuccessChime();
    setPreselectedStationId(null);
    setActiveTab('dashboard');
    notify(`Started ${params.station.name} for ${params.customerName}.`);
  }

  function handleQuickFoodSale(params: {
    customerName: string;
    customerPhone: string;
    existingCustomerId?: string;
    foodCart: OrderItem[];
    paymentMethod: PaymentMethod;
    discountValue: number;
    printAfter: boolean;
    notes: string;
  }) {
    if (!state) return;
    const totals = calculateInvoiceTotals({
      gamingSubtotal: 0,
      foodItems: params.foodCart,
      discountType: 'flat',
      discountValue: params.discountValue,
      taxEnabled: state.settings.taxEnabled,
      taxPercent: state.settings.taxPercent,
    });
    const isoNow = new Date().toISOString();
    const invNum = `NL-${state.nextInvoiceSeq}`;
    const invoice: Invoice = {
      id: `inv-${Date.now().toString(36)}`,
      invoiceNumber: invNum,
      type: 'food_only',
      customerId: params.existingCustomerId,
      customerName: params.customerName,
      customerPhone: params.customerPhone,
      endedAt: isoNow,
      durationSeconds: 0,
      gamingSubtotal: 0,
      foodItems: params.foodCart,
      foodSubtotal: totals.foodSubtotal,
      foodCostTotal: totals.foodCostTotal,
      subtotal: totals.subtotal,
      discountType: 'flat',
      discountValue: params.discountValue,
      discountAmount: totals.discountAmount,
      taxPercent: totals.taxPercent,
      taxAmount: totals.taxAmount,
      grandTotal: totals.grandTotal,
      paymentMethod: params.paymentMethod,
      amountTendered: totals.grandTotal,
      changeDue: 0,
      shiftId: state.activeShift?.id,
      status: 'paid',
      notes: params.notes,
    };

    updateState((prev) => {
      const newLogs: InventoryLog[] = [];
      const nextFood = prev.foodItems.map((fi) => {
        const ordered = params.foodCart.find((c) => c.itemId === fi.id);
        if (!ordered) return fi;
        const newStock = Math.max(0, fi.stock - ordered.quantity);
        newLogs.push({
          id: `log-${Date.now().toString(36)}-${fi.id}`,
          itemId: fi.id,
          itemName: fi.name,
          change: -ordered.quantity,
          previousStock: fi.stock,
          newStock,
          reason: 'sale',
          note: `Quick Sale ${invNum}`,
          timestamp: isoNow,
        });
        return { ...fi, stock: newStock };
      });

      return {
        ...prev,
        foodItems: nextFood,
        inventoryLogs: [...newLogs, ...prev.inventoryLogs].slice(0, 1000),
        invoices: [invoice, ...prev.invoices],
        nextInvoiceSeq: prev.nextInvoiceSeq + 1,
      };
    });

    if (state.settings.soundEnabled) playSuccessChime();
    notify(`Quick sale ${invNum} recorded.`);
    if (params.printAfter) setPreviewInvoice(invoice);
  }

  function handleTogglePause(sessionId: string) {
    const now = Date.now();
    updateState((prev) => ({
      ...prev,
      activeSessions: prev.activeSessions.map((s) => {
        if (s.id !== sessionId) return s;
        if (s.isPaused) {
          const pausedDelta = s.pausedAt ? now - s.pausedAt : 0;
          return {
            ...s,
            isPaused: false,
            pausedAt: null,
            totalPausedMs: (s.totalPausedMs || 0) + pausedDelta,
          };
        }
        return { ...s, isPaused: true, pausedAt: now };
      }),
    }));
  }

  function handleExtendTime(sessionId: string, minutes: number) {
    updateState((prev) => ({
      ...prev,
      activeSessions: prev.activeSessions.map((s) => {
        if (s.id !== sessionId) return s;
        const base = s.plannedDurationMinutes ?? Math.ceil((Date.now() - s.startTime - s.totalPausedMs) / 60_000);
        return {
          ...s,
          plannedDurationMinutes: base + minutes,
          timeUpShown: false,
          overtimeMode: false,
        };
      }),
    }));
    setTimeUpQueue((prev) => prev.filter((id) => id !== sessionId));
    notify(`Extended session by +${minutes} minutes.`);
  }

  function handleAdjustFrames(sessionId: string, delta: number) {
    updateState((prev) => ({
      ...prev,
      activeSessions: prev.activeSessions.map((s) =>
        s.id === sessionId ? { ...s, framesCount: Math.max(0, s.framesCount + delta) } : s,
      ),
    }));
  }

  function handleAddFoodToSession(sessionId: string, item: FoodItem, quantity: number) {
    const isoNow = new Date().toISOString();
    updateState((prev) => {
      const targetFood = prev.foodItems.find((f) => f.id === item.id);
      if (!targetFood || targetFood.stock < quantity) return prev;
      const newStock = targetFood.stock - quantity;
      const log: InventoryLog = {
        id: `log-${Date.now().toString(36)}`,
        itemId: item.id,
        itemName: item.name,
        change: -quantity,
        previousStock: targetFood.stock,
        newStock,
        reason: 'sale',
        note: 'Added to active table',
        timestamp: isoNow,
      };
      return {
        ...prev,
        foodItems: prev.foodItems.map((f) => (f.id === item.id ? { ...f, stock: newStock } : f)),
        inventoryLogs: [log, ...prev.inventoryLogs].slice(0, 1000),
        activeSessions: prev.activeSessions.map((s) => {
          if (s.id !== sessionId) return s;
          const existing = s.foodOrders.find((o) => o.itemId === item.id);
          const nextOrders = existing
            ? s.foodOrders.map((o) =>
                o.itemId === item.id ? { ...o, quantity: o.quantity + quantity } : o,
              )
            : [
                ...s.foodOrders,
                {
                  itemId: item.id,
                  name: item.name,
                  category: item.category,
                  unitPrice: item.price,
                  costPrice: item.costPrice,
                  quantity,
                },
              ];
          return { ...s, foodOrders: nextOrders };
        }),
      };
    });
  }

  function handleUpdateSessionFoodQty(sessionId: string, itemId: string, delta: number) {
    const isoNow = new Date().toISOString();
    updateState((prev) => {
      const invItem = prev.foodItems.find((f) => f.id === itemId);
      if (!invItem) return prev;
      if (delta > 0 && invItem.stock < delta) return prev;

      const newStock = Math.max(0, invItem.stock - delta);
      const log: InventoryLog = {
        id: `log-${Date.now().toString(36)}`,
        itemId,
        itemName: invItem.name,
        change: -delta,
        previousStock: invItem.stock,
        newStock,
        reason: delta < 0 ? 'session_remove' : 'sale',
        note: 'Table tab adjusted',
        timestamp: isoNow,
      };

      return {
        ...prev,
        foodItems: prev.foodItems.map((f) => (f.id === itemId ? { ...f, stock: newStock } : f)),
        inventoryLogs: [log, ...prev.inventoryLogs].slice(0, 1000),
        activeSessions: prev.activeSessions.map((s) => {
          if (s.id !== sessionId) return s;
          const nextOrders = s.foodOrders
            .map((o) => (o.itemId === itemId ? { ...o, quantity: o.quantity + delta } : o))
            .filter((o) => o.quantity > 0);
          return { ...s, foodOrders: nextOrders };
        }),
      };
    });
  }

  function handleCompleteCheckout(params: {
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
  }) {
    if (!state) return;
    const session = state.activeSessions.find((s) => s.id === params.sessionId);
    if (!session) return;

    const totals = calculateInvoiceTotals({
      gamingSubtotal: params.gamingSubtotal,
      foodItems: session.foodOrders,
      discountType: params.discountType,
      discountValue: params.discountValue,
      taxEnabled: state.settings.taxEnabled,
      taxPercent: state.settings.taxPercent,
    });
    const isoNow = new Date().toISOString();
    const invNum = `NL-${state.nextInvoiceSeq}`;
    const invoice: Invoice = {
      id: `inv-${Date.now().toString(36)}`,
      invoiceNumber: invNum,
      type: 'session',
      customerId: session.customerId,
      customerName: session.customerName,
      customerPhone: session.customerPhone,
      stationName: session.stationName,
      stationCategory: session.stationCategory,
      pricingMode: session.pricingMode,
      startedAt: new Date(session.startTime).toISOString(),
      endedAt: isoNow,
      durationSeconds: params.durationSeconds,
      framesCount: session.framesCount,
      gamingSubtotal: totals.gamingSubtotal,
      foodItems: session.foodOrders,
      foodSubtotal: totals.foodSubtotal,
      foodCostTotal: totals.foodCostTotal,
      subtotal: totals.subtotal,
      discountType: params.discountType,
      discountValue: params.discountValue,
      discountAmount: totals.discountAmount,
      taxPercent: totals.taxPercent,
      taxAmount: totals.taxAmount,
      grandTotal: totals.grandTotal,
      paymentMethod: params.paymentMethod,
      splitDetails:
        params.paymentMethod === 'split'
          ? { cash: params.splitCash, digital: params.splitDigital }
          : undefined,
      amountTendered: params.amountTendered,
      changeDue: roundMoney(Math.max(0, params.amountTendered - totals.grandTotal)),
      shiftId: state.activeShift?.id,
      status: 'paid',
      notes: params.notes,
    };

    updateState((prev) => ({
      ...prev,
      activeSessions: prev.activeSessions.filter((s) => s.id !== session.id),
      invoices: [invoice, ...prev.invoices],
      nextInvoiceSeq: prev.nextInvoiceSeq + 1,
      customers: session.customerId
        ? prev.customers.map((c) =>
            c.id === session.customerId
              ? {
                  ...c,
                  visits: c.visits + 1,
                  totalSpent: roundMoney(c.totalSpent + totals.grandTotal),
                  lastVisitAt: isoNow,
                }
              : c,
          )
        : prev.customers,
    }));

    setCheckoutSessionId(null);
    setTimeUpQueue((prev) => prev.filter((id) => id !== session.id));
    if (state.settings.soundEnabled) playSuccessChime();
    notify(`Bill ${invNum} settled (${state.settings.currencySymbol}${totals.grandTotal.toFixed(2)}).`);
    if (params.printAfter) setPreviewInvoice(invoice);
  }

  function handleVoidInvoice(invoiceId: string, reason: string) {
    const isoNow = new Date().toISOString();
    updateState((prev) => {
      const target = prev.invoices.find((i) => i.id === invoiceId);
      if (!target || target.status === 'voided') return prev;
      const newLogs: InventoryLog[] = [];
      const nextFood = prev.foodItems.map((fi) => {
        const sold = target.foodItems.find((o) => o.itemId === fi.id);
        if (!sold) return fi;
        const newStock = fi.stock + sold.quantity;
        newLogs.push({
          id: `log-${Date.now().toString(36)}-${fi.id}`,
          itemId: fi.id,
          itemName: fi.name,
          change: sold.quantity,
          previousStock: fi.stock,
          newStock,
          reason: 'refund',
          note: `Voided ${target.invoiceNumber}`,
          timestamp: isoNow,
        });
        return { ...fi, stock: newStock };
      });
      return {
        ...prev,
        foodItems: nextFood,
        inventoryLogs: [...newLogs, ...prev.inventoryLogs].slice(0, 1000),
        invoices: prev.invoices.map((i) =>
          i.id === invoiceId ? { ...i, status: 'voided', voidReason: reason } : i,
        ),
      };
    });
    notify('Invoice voided and snack inventory restored.');
  }

  function handleSaveGame(game: GameStation, isNew: boolean) {
    updateState((prev) => ({
      ...prev,
      games: isNew
        ? [...prev.games, game]
        : prev.games.map((g) => (g.id === game.id ? game : g)),
    }));
    notify(isNew ? `Added ${game.name}.` : `Updated ${game.name}.`);
  }

  function handleDeleteGame(id: string) {
    updateState((prev) => ({
      ...prev,
      games: prev.games.filter((g) => g.id !== id),
    }));
    notify('Station removed.');
  }

  function handleAddConsoleType(name: string) {
    const cleaned = name.trim().slice(0, 40);
    if (!cleaned) return;
    updateState((prev) => {
      if (prev.consoleTypes.some((c) => c.toLowerCase() === cleaned.toLowerCase())) {
        return prev;
      }
      return { ...prev, consoleTypes: [...prev.consoleTypes, cleaned] };
    });
    notify(`Added console type "${cleaned}".`);
  }

  function handleRemoveConsoleType(name: string) {
    updateState((prev) => {
      if (prev.consoleTypes.length <= 1) return prev;
      return {
        ...prev,
        consoleTypes: prev.consoleTypes.filter((c) => c.toLowerCase() !== name.toLowerCase()),
      };
    });
    notify(`Removed "${name}" from console list.`);
  }

  function handleSaveFoodItem(item: FoodItem, isNew: boolean) {
    updateState((prev) => ({
      ...prev,
      foodItems: isNew
        ? [item, ...prev.foodItems]
        : prev.foodItems.map((f) => (f.id === item.id ? item : f)),
    }));
    notify(isNew ? `Added ${item.name} to snack bar.` : `Updated ${item.name}.`);
  }

  function handleDeleteFoodItem(id: string) {
    updateState((prev) => ({
      ...prev,
      foodItems: prev.foodItems.filter((f) => f.id !== id),
    }));
    notify('Menu item removed.');
  }

  function handleSaveCategory(cat: FoodCategoryDef, isNew: boolean, oldName?: string) {
    updateState((prev) => {
      const nextCategories = isNew
        ? [...prev.foodCategories, cat]
        : prev.foodCategories.map((c) => (c.id === cat.id ? cat : c));
      const nextFoodItems =
        !isNew && oldName && oldName !== cat.name
          ? prev.foodItems.map((fi) =>
              fi.category === oldName ? { ...fi, category: cat.name } : fi,
            )
          : prev.foodItems;
      return {
        ...prev,
        foodCategories: nextCategories,
        foodItems: nextFoodItems,
      };
    });
    notify(isNew ? `Added category "${cat.name}".` : `Updated category "${cat.name}".`);
  }

  function handleDeleteCategory(catId: string) {
    if (!state) return;
    if (state.foodCategories.length <= 1) {
      notify('At least one food category must remain.', 'error');
      return;
    }
    const target = state.foodCategories.find((c) => c.id === catId);
    if (!target) return;
    updateState((prev) => {
      const remaining = prev.foodCategories.filter((c) => c.id !== catId);
      if (remaining.length === 0) return prev;
      const fallbackName = remaining[0].name;
      return {
        ...prev,
        foodCategories: remaining,
        foodItems: prev.foodItems.map((fi) =>
          fi.category === target.name ? { ...fi, category: fallbackName } : fi,
        ),
      };
    });
    notify(`Deleted category "${target.name}". Items moved to another category.`);
  }

  function handleAdjustStock(itemId: string, delta: number, reason: 'restock' | 'adjustment', note: string) {
    const isoNow = new Date().toISOString();
    updateState((prev) => {
      const target = prev.foodItems.find((f) => f.id === itemId);
      if (!target) return prev;
      const newStock = Math.max(0, target.stock + delta);
      const log: InventoryLog = {
        id: `log-${Date.now().toString(36)}`,
        itemId,
        itemName: target.name,
        change: newStock - target.stock,
        previousStock: target.stock,
        newStock,
        reason,
        note,
        timestamp: isoNow,
      };
      return {
        ...prev,
        foodItems: prev.foodItems.map((f) => (f.id === itemId ? { ...f, stock: newStock } : f)),
        inventoryLogs: [log, ...prev.inventoryLogs].slice(0, 1000),
      };
    });
    notify('Inventory stock updated.');
  }

  function handleStartShift(openingFloat: number, durationMinutes: number, label: string) {
    const now = Date.now();
    const shift: ShiftRecord = {
      id: `shift-${now.toString(36)}`,
      label,
      startedAt: now,
      plannedEndAt: now + durationMinutes * 60_000,
      openingFloat,
      expectedCash: openingFloat,
      cashCollected: 0,
      upiCollected: 0,
      cardCollected: 0,
      gamingRevenue: 0,
      foodRevenue: 0,
      discountsTotal: 0,
      taxTotal: 0,
      netRevenue: 0,
      invoiceCount: 0,
      status: 'open',
      warningShown: false,
    };
    updateState((prev) => ({ ...prev, activeShift: shift }));
    notify(`Shift "${label}" opened.`);
  }

  function handleExtendShift(minutes: number) {
    updateState((prev) => {
      if (!prev.activeShift) return prev;
      return {
        ...prev,
        activeShift: {
          ...prev.activeShift,
          plannedEndAt: prev.activeShift.plannedEndAt + minutes * 60_000,
          warningShown: false,
        },
      };
    });
    setShowShiftWarning(false);
    notify(`Shift extended by +${minutes} minutes.`);
  }

  function handleCloseShift(countedCash: number, notes: string) {
    if (!state?.activeShift) return;
    const stats = computeShiftStats(state.activeShift, state.invoices);
    const closed: ShiftRecord = {
      ...state.activeShift,
      ...stats,
      endedAt: Date.now(),
      countedCash: roundMoney(countedCash),
      variance: roundMoney(countedCash - stats.expectedCash),
      status: 'closed',
      notes,
    };
    updateState((prev) => ({
      ...prev,
      activeShift: null,
      shifts: [closed, ...prev.shifts],
    }));
    setShowShiftWarning(false);
    setPreviewShiftReport(closed);
    notify(`Shift "${closed.label}" closed and saved.`);
  }

  async function handleClearTestData() {
    try {
      const fresh = await api.clearTestData();
      setState(normalizeCafeState(fresh));
      setSyncError(false);
      setTimeUpQueue([]);
      setShowShiftWarning(false);
      setPreviewInvoice(null);
      setPreviewShiftReport(null);
      notify('Test bills, customers, shifts & logs cleared. Your menu & consoles are kept.');
    } catch {
      notify('Failed to clear test data.', 'error');
    }
  }

  async function handleResetSample() {
    try {
      const fresh = await api.resetSampleState();
      setState(normalizeCafeState(fresh));
      setSyncError(false);
      notify('Default setup restored.');
    } catch {
      notify('Failed to reset setup.', 'error');
    }
  }

  // Loading gate
  if (!authReady) {
    return (
      <>
        {showSplash && <SplashScreen onComplete={handleSplashComplete} />}
        <div className="min-h-screen w-full bg-[#0B0F14] flex items-center justify-center text-sm text-slate-400">
          Loading Next Level Gaming & Food Cafe...
        </div>
      </>
    );
  }

  // Login gate
  if (!adminLoginId) {
    return (
      <>
        {showSplash && <SplashScreen onComplete={handleSplashComplete} />}
        <LoginView
          needsSetup={needsSetup}
          envConfigured={envConfigured}
          onAuthenticated={handleAuthenticated}
        />
      </>
    );
  }

  if (!state) {
    return (
      <div className="min-h-screen w-full bg-[#0B0F14] flex items-center justify-center text-sm text-slate-400">
        Syncing live floor & inventory...
      </div>
    );
  }

  const foodModalSession = foodModalSessionId
    ? state.activeSessions.find((s) => s.id === foodModalSessionId) || null
    : null;
  const checkoutSession = checkoutSessionId
    ? state.activeSessions.find((s) => s.id === checkoutSessionId) || null
    : null;
  const activeTimeUpSession = timeUpQueue.length > 0
    ? state.activeSessions.find((s) => s.id === timeUpQueue[0]) || null
    : null;

  const activeShiftRemainingSec = state.activeShift
    ? Math.max(0, Math.floor((state.activeShift.plannedEndAt - nowMs) / 1000))
    : null;

  const currentNavLabel = NAV_ITEMS.find((i) => i.id === activeTab)?.label || 'Live Floor';

  return (
    <>
      {showSplash && <SplashScreen onComplete={handleSplashComplete} />}
      <div className="h-screen w-screen overflow-hidden bg-[#0B0F14] text-slate-100 flex no-print">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-60 shrink-0 flex-col border-r border-slate-800 bg-[#0E141C]">
        <div className="relative h-16 flex items-center gap-3 px-4 border-b border-slate-800">
          <div className="rgb-ring shrink-0">
            <img
              src={BRAND_LOGO_SRC}
              alt="Next Level Gaming & Food Cafe logo"
              className="h-9 w-9 rounded-full object-cover block"
            />
          </div>
          <div className="min-w-0">
            <p className="font-display text-sm font-semibold tracking-tight rgb-text truncate">
              Next Level Cafe
            </p>
            <p className="text-[11px] text-slate-400 truncate">Gaming & Food POS</p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative overflow-hidden w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white/[0.06] text-white border border-sky-400/30 shadow-[0_0_16px_-6px_rgba(56,189,248,0.45)]'
                    : 'text-slate-400 hover:bg-slate-800/70 hover:text-white border border-transparent'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="rgb-bar absolute inset-y-1.5 left-0 w-[3px] rounded-full"
                  />
                )}
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-sky-400' : ''}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-800 p-4 space-y-3">
          <div className="text-xs">
            <p className="text-slate-500">Signed in</p>
            <p className="font-mono-num text-slate-200 truncate">{adminLoginId}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-[#111821] px-3 py-2 text-xs font-medium text-slate-300 hover:border-slate-500 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            Lock & Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile / Tablet Slide-Over Nav */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 flex w-64 flex-col bg-[#0E141C] border-r border-slate-800 h-full">
            <div className="h-16 flex items-center justify-between px-4 border-b border-slate-800">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="rgb-ring shrink-0">
                  <img
                    src={BRAND_LOGO_SRC}
                    alt="Next Level Gaming & Food Cafe logo"
                    className="h-8 w-8 rounded-full object-cover block"
                  />
                </div>
                <p className="font-display text-sm font-semibold rgb-text truncate">Next Level Cafe</p>
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="rounded p-1.5 text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                      active
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'text-slate-400 hover:bg-slate-800/70 hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-slate-800 p-4">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
                Lock & Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Clean Single-Line Top Header with subtle RGB bottom light rail */}
        <header className="relative h-16 shrink-0 flex items-center justify-between gap-4 bg-[#0E141C] px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden rounded-lg p-2 text-slate-300 hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="lg:hidden rgb-ring shrink-0">
              <img
                src={BRAND_LOGO_SRC}
                alt="Next Level Gaming & Food Cafe logo"
                className="h-7 w-7 rounded-full object-cover block"
              />
            </div>
            <h1 className="font-display text-lg font-semibold text-white truncate">
              {currentNavLabel}
            </h1>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="hidden sm:flex items-center gap-3 text-xs text-slate-400 font-mono-num">
              <span>{state.activeSessions.length} playing</span>
              {activeShiftRemainingSec != null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      activeShiftRemainingSec <= state.settings.shiftWarningMinutes * 60
                        ? 'text-amber-400 font-semibold'
                        : 'text-slate-300'
                    }
                  >
                    Shift {formatDurationHMS(activeShiftRemainingSec)}
                  </span>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setPreselectedStationId(null);
                setActiveTab('new-customer');
              }}
              className="rgb-btn-glow inline-flex items-center gap-1.5 rounded-lg bg-[#0E141C] border border-white/15 px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#131B26] whitespace-nowrap shrink-0 transition-colors"
            >
              <UserPlus className="h-3.5 w-3.5 text-sky-400" />
              New Session
            </button>
          </div>
          <span aria-hidden="true" className="rgb-bar absolute inset-x-0 bottom-0 h-[2px] opacity-85" />
        </header>

        {/* Non-blocking sync recovery banner */}
        {syncError && (
          <div
            role="alert"
            className="shrink-0 flex flex-wrap items-center justify-between gap-3 border-b border-amber-500/40 bg-[#1B140C] px-4 sm:px-6 py-2.5 text-xs text-amber-200"
          >
            <span>Changes could not sync to the server. Your latest edits are still open locally.</span>
            <button
              type="button"
              disabled={retryingSync}
              onClick={() => persistState(state, true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-amber-400/50 bg-amber-500/15 px-3 py-1 font-semibold text-amber-100 hover:bg-amber-500/25 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${retryingSync ? 'animate-spin' : ''}`} />
              {retryingSync ? 'Retrying...' : 'Retry Sync'}
            </button>
          </div>
        )}

        {/* Scrollable Workspace Viewport */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          {activeTab === 'dashboard' && (
            <DashboardView
              state={state}
              nowMs={nowMs}
              onNavigate={setActiveTab}
              onQuickStart={handleQuickStart}
              onTogglePause={handleTogglePause}
              onExtendTime={handleExtendTime}
              onAdjustFrames={handleAdjustFrames}
              onOpenAddFood={(s) => setFoodModalSessionId(s.id)}
              onOpenCheckout={(s) => setCheckoutSessionId(s.id)}
              onPrintInvoice={(inv) => setPreviewInvoice(inv)}
              onOpenShiftSummary={() => setActiveTab('shifts')}
            />
          )}

          <Suspense
            fallback={
              <div className="flex items-center justify-center py-20 text-xs text-slate-400">
                Loading view...
              </div>
            }
          >
            {activeTab === 'new-customer' && (
              <NewCustomerView
                state={state}
                preselectedStationId={preselectedStationId}
                onStartSession={handleStartSession}
                onQuickFoodSale={handleQuickFoodSale}
              />
            )}

            {activeTab === 'games' && (
              <GamesView
                games={state.games}
                consoleTypes={state.consoleTypes}
                activeStationIds={activeStationIds}
                currencySymbol={state.settings.currencySymbol}
                onSaveGame={(game, isNew) => {
                  const ct = (game.consoleType || '').trim();
                  if (ct && !state.consoleTypes.some((c) => c.toLowerCase() === ct.toLowerCase())) {
                    updateState((prev) => ({
                      ...prev,
                      consoleTypes: [...prev.consoleTypes, ct],
                      games: isNew
                        ? [...prev.games, game]
                        : prev.games.map((g) => (g.id === game.id ? game : g)),
                    }));
                    notify(isNew ? `Added ${game.name}.` : `Updated ${game.name}.`);
                  } else {
                    handleSaveGame(game, isNew);
                  }
                }}
                onDeleteGame={handleDeleteGame}
                onAddConsoleType={handleAddConsoleType}
                onRemoveConsoleType={handleRemoveConsoleType}
                onNotify={notify}
              />
            )}

            {activeTab === 'inventory' && (
              <InventoryView
                foodItems={state.foodItems}
                foodCategories={state.foodCategories}
                inventoryLogs={state.inventoryLogs}
                currencySymbol={state.settings.currencySymbol}
                onSaveItem={handleSaveFoodItem}
                onDeleteItem={handleDeleteFoodItem}
                onSaveCategory={handleSaveCategory}
                onDeleteCategory={handleDeleteCategory}
                onAdjustStock={handleAdjustStock}
                onNotify={notify}
              />
            )}

            {activeTab === 'invoices' && (
              <InvoicesView
                invoices={state.invoices}
                currencySymbol={state.settings.currencySymbol}
                onPrintInvoice={(inv) => setPreviewInvoice(inv)}
                onVoidInvoice={handleVoidInvoice}
              />
            )}

            {activeTab === 'customers' && (
              <CustomersView
                customers={state.customers}
                currencySymbol={state.settings.currencySymbol}
                onStartNewCustomer={() => setActiveTab('new-customer')}
              />
            )}

            {activeTab === 'shifts' && (
              <ShiftsView
                activeShift={state.activeShift}
                shifts={state.shifts}
                invoices={state.invoices}
                settings={state.settings}
                nowMs={nowMs}
                activeSessionsCount={state.activeSessions.length}
                onStartShift={handleStartShift}
                onExtendShift={handleExtendShift}
                onCloseShift={handleCloseShift}
                onPrintShiftReport={(rep) => setPreviewShiftReport(rep)}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsToolsView
                state={state}
                loginId={adminLoginId}
                envConfigured={envConfigured}
                onUpdateSettings={(next: CafeSettings) =>
                  updateState((prev) => ({ ...prev, settings: next }))
                }
                onImportState={(next: CafeState) => {
                  const normalized = normalizeCafeState(next);
                  setState(normalized);
                  persistState(normalized, true);
                }}
                onClearTestData={handleClearTestData}
                onResetSample={handleResetSample}
                onCredentialUpdated={(nextId) => setAdminLoginId(nextId)}
                onNotify={notify}
              />
            )}
          </Suspense>
        </main>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-[70] rounded-lg border px-4 py-2.5 text-xs font-medium shadow-xl ${
            toast.tone === 'error'
              ? 'border-red-500/40 bg-[#1B1214] text-red-300'
              : 'border-emerald-500/40 bg-[#101C18] text-emerald-300'
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* Interactive Modals */}
      {foodModalSession && (
        <AddFoodModal
          session={foodModalSession}
          foodItems={state.foodItems}
          foodCategories={state.foodCategories}
          currencySymbol={state.settings.currencySymbol}
          onAddFood={handleAddFoodToSession}
          onUpdateQty={handleUpdateSessionFoodQty}
          onClose={() => setFoodModalSessionId(null)}
        />
      )}

      {checkoutSession && (
        <CheckoutModal
          session={checkoutSession}
          nowMs={nowMs}
          settings={state.settings}
          onComplete={handleCompleteCheckout}
          onClose={() => setCheckoutSessionId(null)}
        />
      )}

      {activeTimeUpSession && !checkoutSession && (
        <TimeUpModal
          session={activeTimeUpSession}
          nowMs={nowMs}
          currencySymbol={state.settings.currencySymbol}
          soundEnabled={state.settings.soundEnabled}
          onExtend={handleExtendTime}
          onContinueOvertime={(id) => {
            updateState((prev) => ({
              ...prev,
              activeSessions: prev.activeSessions.map((s) =>
                s.id === id ? { ...s, overtimeMode: true } : s,
              ),
            }));
            setTimeUpQueue((prev) => prev.filter((q) => q !== id));
          }}
          onCheckout={(id) => {
            setTimeUpQueue((prev) => prev.filter((q) => q !== id));
            setCheckoutSessionId(id);
          }}
        />
      )}

      {showShiftWarning && state.activeShift && (
        <ShiftWarningModal
          shift={state.activeShift}
          invoices={state.invoices}
          activeSessionsCount={state.activeSessions.length}
          nowMs={nowMs}
          currencySymbol={state.settings.currencySymbol}
          onExtendShift={handleExtendShift}
          onPrintSummary={() => {
            if (!state.activeShift) return;
            const stats = computeShiftStats(state.activeShift, state.invoices);
            setShowShiftWarning(false);
            setPreviewShiftReport({ ...state.activeShift, ...stats });
          }}
          onCloseShift={() => {
            setShowShiftWarning(false);
            setActiveTab('shifts');
          }}
          onDismiss={() => setShowShiftWarning(false)}
        />
      )}
    </div>

      {/* Printable Receipt Modal (outside .no-print wrapper so white & blue printing works cleanly) */}
      {(previewInvoice || previewShiftReport) && (
        <div className="fixed inset-0 z-[80] print:static print:inset-auto print:bg-white">
          <ReceiptPreviewModal
            settings={state.settings}
            invoice={previewInvoice}
            shiftReport={previewShiftReport}
            onClose={() => {
              setPreviewInvoice(null);
              setPreviewShiftReport(null);
            }}
          />
        </div>
      )}
    </>
  );
}
