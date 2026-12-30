import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Banknote,
  CreditCard,
  Minus,
  Play,
  Plus,
  Printer,
  Search,
  ShoppingBag,
  Smartphone,
  UserPlus,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type { CafeState, FoodItem, GameStation, OrderItem, PaymentMethod, PricingMode } from '../types.ts';
import { calculateInvoiceTotals, formatMoney } from '../lib/calc.ts';
import { isSafeImageUrl, resolveStationImage } from '../lib/image.ts';

interface NewCustomerViewProps {
  state: CafeState;
  preselectedStationId?: string | null;
  onStartSession: (params: {
    station: GameStation;
    customerName: string;
    customerPhone: string;
    existingCustomerId?: string;
    pricingMode: PricingMode;
    plannedDurationMinutes: number | null;
    selectedPackageId?: string;
    foodCart: OrderItem[];
    notes: string;
  }) => void;
  onQuickFoodSale: (params: {
    customerName: string;
    customerPhone: string;
    existingCustomerId?: string;
    foodCart: OrderItem[];
    paymentMethod: PaymentMethod;
    discountValue: number;
    printAfter: boolean;
    notes: string;
  }) => void;
}

export function NewCustomerView({
  state,
  preselectedStationId,
  onStartSession,
  onQuickFoodSale,
}: NewCustomerViewProps) {
  const cur = state.settings.currencySymbol;
  const activeStationIds = useMemo(
    () => new Set(state.activeSessions.map((s) => s.stationId)),
    [state.activeSessions],
  );
  const availableStations = useMemo(
    () => state.games.filter((g) => g.status === 'available' && !activeStationIds.has(g.id)),
    [state.games, activeStationIds],
  );

  const [mode, setMode] = useState<'session' | 'food_only'>(
    preselectedStationId || availableStations.length > 0 ? 'session' : 'food_only',
  );
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [customerSearch, setCustomerSearch] = useState<string>('');
  const [customerDropdownOpen, setCustomerDropdownOpen] = useState<boolean>(false);
  const customerPickerRef = useRef<HTMLDivElement | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (customerPickerRef.current && !customerPickerRef.current.contains(e.target as Node)) {
        setCustomerDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');
    return state.customers
      .filter((c) => {
        if (!q) return true;
        if (c.name.toLowerCase().includes(q)) return true;
        if (c.phone && c.phone.toLowerCase().includes(q)) return true;
        if (qDigits && c.phone && c.phone.replace(/\D/g, '').includes(qDigits)) return true;
        return false;
      })
      .slice(0, 30);
  }, [state.customers, customerSearch]);

  const defaultStationId =
    preselectedStationId && !activeStationIds.has(preselectedStationId)
      ? preselectedStationId
      : availableStations[0]?.id || '';
  const [stationId, setStationId] = useState<string>(defaultStationId);
  const [pricingMode, setPricingMode] = useState<PricingMode>('hourly');
  const [customMinutes, setCustomMinutes] = useState<string>('60');
  const [selectedPackageId, setSelectedPackageId] = useState<string>('');

  const [foodCart, setFoodCart] = useState<OrderItem[]>([]);
  const [selectedFoodCategory, setSelectedFoodCategory] = useState<string | null>(null);
  const [foodSearch, setFoodSearch] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [discountValue, setDiscountValue] = useState<string>('0');
  const [formError, setFormError] = useState<string | null>(null);

  const selectedStation = state.games.find((g) => g.id === stationId) || null;

  function handleSelectExistingCustomer(id: string) {
    setSelectedCustomerId(id);
    setCustomerDropdownOpen(false);
    if (!id) {
      setCustomerSearch('');
      setCustomerName('');
      setCustomerPhone('');
      return;
    }
    const found = state.customers.find((c) => c.id === id);
    if (found) {
      setCustomerName(found.name);
      setCustomerPhone(found.phone);
      setCustomerSearch(`${found.name}${found.phone ? ` (${found.phone})` : ''}`);
    }
  }

  function addItemToCart(item: FoodItem) {
    setFormError(null);
    setFoodCart((prev) => {
      const existing = prev.find((i) => i.itemId === item.id);
      const currentQty = existing?.quantity ?? 0;
      if (currentQty >= item.stock) return prev;
      if (existing) {
        return prev.map((i) =>
          i.itemId === item.id ? { ...i, quantity: i.quantity + 1 } : i,
        );
      }
      return [
        ...prev,
        {
          itemId: item.id,
          name: item.name,
          category: item.category,
          unitPrice: item.price,
          costPrice: item.costPrice,
          quantity: 1,
        },
      ];
    });
  }

  function updateCartQty(itemId: string, delta: number) {
    const invItem = state.foodItems.find((f) => f.id === itemId);
    setFoodCart((prev) =>
      prev
        .map((i) => {
          if (i.itemId !== itemId) return i;
          const next = i.quantity + delta;
          if (next <= 0) return null;
          if (invItem && next > invItem.stock) return i;
          return { ...i, quantity: next };
        })
        .filter((x): x is OrderItem => x !== null),
    );
  }

  const orderedCategories = useMemo(
    () => [...state.foodCategories].sort((a, b) => a.sortOrder - b.sortOrder),
    [state.foodCategories],
  );

  const countByCat = useMemo(() => {
    const map = new Map<string, number>();
    for (const f of state.foodItems) {
      if (!f.active) continue;
      map.set(f.category, (map.get(f.category) || 0) + 1);
    }
    return map;
  }, [state.foodItems]);

  const searchingFood = foodSearch.trim().length > 0;

  const filteredFood = useMemo(() => {
    const q = foodSearch.trim().toLowerCase();
    return state.foodItems.filter((f) => {
      if (!f.active) return false;
      if (q) {
        return f.name.toLowerCase().includes(q) || f.category.toLowerCase().includes(q);
      }
      return selectedFoodCategory ? f.category === selectedFoodCategory : false;
    });
  }, [state.foodItems, foodSearch, selectedFoodCategory]);

  const estimatedGamePrice = useMemo(() => {
    if (mode !== 'session' || !selectedStation) return 0;
    if (pricingMode === 'package') {
      const pkg = selectedStation.packages.find((p) => p.id === selectedPackageId) || selectedStation.packages[0];
      return pkg?.price ?? 0;
    }
    if (pricingMode === 'hourly') {
      const mins = Math.max(0, Number(customMinutes) || 0);
      return Math.max(selectedStation.minimumCharge, (mins / 60) * selectedStation.hourlyRate);
    }
    if (pricingMode === 'per_frame') return selectedStation.perFrameRate;
    return selectedStation.minimumCharge;
  }, [mode, selectedStation, pricingMode, selectedPackageId, customMinutes]);

  const previewTotals = useMemo(
    () =>
      calculateInvoiceTotals({
        gamingSubtotal: estimatedGamePrice,
        foodItems: foodCart,
        discountType: 'flat',
        discountValue: mode === 'food_only' ? Number(discountValue) || 0 : 0,
        taxEnabled: state.settings.taxEnabled,
        taxPercent: state.settings.taxPercent,
      }),
    [estimatedGamePrice, foodCart, mode, discountValue, state.settings.taxEnabled, state.settings.taxPercent],
  );

  function handleSubmitSession() {
    setFormError(null);
    if (!selectedStation) {
      setFormError('Please select an available gaming table or station.');
      return;
    }
    const finalName = customerName.trim() || 'Walk-in Player';
    let plannedMins: number | null = null;
    let pkgId: string | undefined;

    if (pricingMode === 'hourly') {
      const parsed = Number(customMinutes);
      plannedMins = Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : 60;
    } else if (pricingMode === 'package') {
      const pkg = selectedStation.packages.find((p) => p.id === selectedPackageId) || selectedStation.packages[0];
      if (!pkg) {
        setFormError('This station has no packages configured. Use Hourly or Open Timer.');
        return;
      }
      plannedMins = pkg.durationMinutes;
      pkgId = pkg.id;
    }

    onStartSession({
      station: selectedStation,
      customerName: finalName,
      customerPhone: customerPhone.trim(),
      existingCustomerId: selectedCustomerId || undefined,
      pricingMode,
      plannedDurationMinutes: plannedMins,
      selectedPackageId: pkgId,
      foodCart,
      notes: notes.trim(),
    });
  }

  function handleSubmitFoodSale(printAfter: boolean) {
    setFormError(null);
    if (foodCart.length === 0) {
      setFormError('Add at least one food or drink item to create a quick sale.');
      return;
    }
    onQuickFoodSale({
      customerName: customerName.trim() || 'Counter Customer',
      customerPhone: customerPhone.trim(),
      existingCustomerId: selectedCustomerId || undefined,
      foodCart,
      paymentMethod,
      discountValue: Number(discountValue) || 0,
      printAfter,
      notes: notes.trim(),
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-white">New Customer & Order Entry</h2>
          <p className="text-xs text-slate-400">
            Assign a gaming table with live timer or bill a walk-in snack bar order
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-[#111821] p-1 border border-slate-800">
          <button
            type="button"
            onClick={() => setMode('session')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              mode === 'session' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Gaming Session + Food
          </button>
          <button
            type="button"
            onClick={() => setMode('food_only')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              mode === 'food_only' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Food Counter Quick Sale
          </button>
        </div>
      </div>

      <div className="grid xl:grid-cols-12 gap-6 items-start">
        {/* Left Form: Customer + Station + Food Selector */}
        <div className="xl:col-span-8 space-y-6">
          {/* Customer Details */}
          <section className="rounded-xl border border-slate-800 bg-[#111821] p-5 space-y-4">
            <h3 className="font-display text-base font-semibold text-white flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-emerald-400" />
              Customer Details
            </h3>

            <div className="grid sm:grid-cols-3 gap-4">
              <div ref={customerPickerRef} className="relative">
                <label className="block text-xs text-slate-400 mb-1.5">
                  Returning Player (Search Name / Phone)
                </label>
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={customerSearch}
                    onFocus={() => setCustomerDropdownOpen(true)}
                    onChange={(e) => {
                      setCustomerSearch(e.target.value);
                      if (selectedCustomerId) setSelectedCustomerId('');
                      setCustomerDropdownOpen(true);
                    }}
                    placeholder="Search name or phone..."
                    aria-label="Search returning player by name or phone"
                    className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] pl-8 pr-8 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                  />
                  {(customerSearch || selectedCustomerId) && (
                    <button
                      type="button"
                      onClick={() => handleSelectExistingCustomer('')}
                      aria-label="Clear returning player selection"
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {customerDropdownOpen && (
                  <div className="absolute z-30 mt-1.5 w-full overflow-hidden rounded-lg border border-slate-700 bg-[#0E141C] shadow-2xl">
                    <div className="max-h-60 overflow-y-auto divide-y divide-slate-800/80">
                      <button
                        type="button"
                        onClick={() => handleSelectExistingCustomer('')}
                        className={`w-full px-3 py-2 text-left text-xs transition-colors hover:bg-slate-800/80 ${
                          !selectedCustomerId ? 'text-emerald-300 font-medium bg-emerald-500/10' : 'text-slate-300'
                        }`}
                      >
                        + New Walk-in Player
                      </button>

                      {filteredCustomers.length === 0 ? (
                        <div className="px-3 py-3 text-xs text-slate-400 text-center">
                          No returning players match &ldquo;{customerSearch.trim()}&rdquo;
                        </div>
                      ) : (
                        filteredCustomers.map((c) => {
                          const isSelected = c.id === selectedCustomerId;
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => handleSelectExistingCustomer(c.id)}
                              className={`w-full px-3 py-2.5 text-left transition-colors hover:bg-slate-800/80 ${
                                isSelected ? 'bg-emerald-500/15' : ''
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-white truncate">
                                  {c.name}
                                </span>
                                <span className="font-mono-num text-[10px] text-slate-400 shrink-0">
                                  {c.visits} visit{c.visits === 1 ? '' : 's'}
                                </span>
                              </div>
                              <p className="font-mono-num text-[11px] text-slate-400 mt-0.5 truncate">
                                {c.phone || 'No phone saved'}
                              </p>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Player / Customer Name</label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="e.g., Arjun Mehta"
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Phone (Optional)</label>
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="Mobile number"
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>
          </section>

          {/* Station & Pricing Mode */}
          {mode === 'session' && (
            <section className="rounded-xl border border-slate-800 bg-[#111821] p-5 space-y-4">
              <h3 className="font-display text-base font-semibold text-white">Select Game & Billing Plan</h3>

              {availableStations.length === 0 ? (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
                  All gaming tables and stations are currently occupied or under maintenance. Switch to Food Counter Quick Sale or settle a running table first.
                </div>
              ) : (
                <>
                  <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-3">
                    {availableStations.map((st) => {
                      const active = st.id === stationId;
                      const stationImg = resolveStationImage(st);
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => {
                            setStationId(st.id);
                            setSelectedPackageId(st.packages[0]?.id || '');
                          }}
                          className={`group text-left flex flex-col overflow-hidden rounded-xl border transition-colors ${
                            active
                              ? 'border-cyan-400 bg-cyan-500/10 shadow-[0_0_16px_-6px_rgba(34,211,238,0.5)]'
                              : 'border-slate-800 bg-[#0B0F14] hover:border-slate-600'
                          }`}
                        >
                          <div className="relative h-20 w-full overflow-hidden bg-[#121923]">
                            <img
                              src={stationImg}
                              alt={st.name}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-[#0B0F14] via-[#0B0F14]/25 to-transparent" />
                          </div>
                          <div className="p-3">
                            <p className="text-sm font-semibold text-white truncate">{st.name}</p>
                            <p className="mt-0.5 text-xs text-slate-400 truncate">
                              {st.consoleType || st.category} · {formatMoney(st.hourlyRate, cur)}/hr
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid sm:grid-cols-4 gap-2 pt-2">
                    {[
                      { id: 'hourly' as const, label: 'Timed Hourly' },
                      { id: 'open' as const, label: 'Open Timer' },
                      { id: 'package' as const, label: 'Time Package' },
                      { id: 'per_frame' as const, label: 'Per Frame' },
                    ].map((pm) => (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => setPricingMode(pm.id)}
                        className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                          pricingMode === pm.id
                            ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                            : 'border-slate-700 bg-[#0B0F14] text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        {pm.label}
                      </button>
                    ))}
                  </div>

                  {pricingMode === 'hourly' && (
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <label className="text-xs text-slate-400">Planned Time (minutes):</label>
                      <div className="flex items-center gap-1.5">
                        {[30, 45, 60, 90, 120].map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setCustomMinutes(String(m))}
                            className={`rounded border px-2.5 py-1 font-mono-num text-xs ${
                              Number(customMinutes) === m
                                ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                                : 'border-slate-700 bg-[#0B0F14] text-slate-300'
                            }`}
                          >
                            {m}m
                          </button>
                        ))}
                      </div>
                      <input
                        type="number"
                        min={5}
                        max={720}
                        value={customMinutes}
                        onChange={(e) => setCustomMinutes(e.target.value)}
                        className="font-mono-num w-24 rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                  )}

                  {pricingMode === 'package' && selectedStation && (
                    <div className="grid sm:grid-cols-3 gap-2.5 pt-1">
                      {selectedStation.packages.length === 0 ? (
                        <p className="sm:col-span-3 text-xs text-slate-400">
                          No packages configured for this station yet. Edit it in Games & Pricing.
                        </p>
                      ) : (
                        selectedStation.packages.map((pkg) => {
                          const chosen = (selectedPackageId || selectedStation.packages[0]?.id) === pkg.id;
                          return (
                            <button
                              key={pkg.id}
                              type="button"
                              onClick={() => setSelectedPackageId(pkg.id)}
                              className={`text-left rounded-lg border p-3 ${
                                chosen
                                  ? 'border-emerald-500 bg-emerald-500/15'
                                  : 'border-slate-800 bg-[#0B0F14] hover:border-slate-600'
                              }`}
                            >
                              <p className="text-xs font-medium text-white">{pkg.label}</p>
                              <p className="font-mono-num mt-1 text-sm font-semibold text-emerald-400">
                                {formatMoney(pkg.price, cur)} · {pkg.durationMinutes}m
                              </p>
                            </button>
                          );
                        })
                      )}
                    </div>
                  )}
                </>
              )}
            </section>
          )}

          {/* Two-step Food Picker: Category -> Item */}
          <section className="rounded-xl border border-slate-800 bg-[#111821] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-semibold text-white">
                  Add Food & Drinks (Live Inventory)
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {selectedFoodCategory && !searchingFood
                    ? `Step 2: Choose an item from ${selectedFoodCategory}`
                    : 'Step 1: Select a category first (or search any item)'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {selectedFoodCategory && !searchingFood && (
                  <button
                    type="button"
                    onClick={() => setSelectedFoodCategory(null)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#0B0F14] px-2.5 py-1.5 text-xs font-medium text-white hover:border-emerald-500 whitespace-nowrap"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Categories
                  </button>
                )}
                <input
                  type="text"
                  value={foodSearch}
                  onChange={(e) => setFoodSearch(e.target.value)}
                  placeholder="Search menu..."
                  className="w-44 rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            {!selectedFoodCategory && !searchingFood ? (
              <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-3 max-h-80 overflow-y-auto pr-1">
                {orderedCategories.map((cat) => {
                  const count = countByCat.get(cat.name) || 0;
                  const hasImg = isSafeImageUrl(cat.imageUrl);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedFoodCategory(cat.name)}
                      className="group text-left flex flex-col overflow-hidden rounded-xl border border-slate-800 bg-[#0B0F14] hover:border-emerald-500/70 transition-colors"
                    >
                      <div className="relative h-24 w-full overflow-hidden bg-[#121923]">
                        {hasImg ? (
                          <img
                            src={cat.imageUrl}
                            alt={cat.name}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                        ) : (
                          <div className="h-full w-full bg-gradient-to-br from-[#101C26] via-[#111821] to-[#1A1610] flex items-center justify-center">
                            <UtensilsCrossed className="h-6 w-6 text-slate-600 group-hover:text-emerald-400 transition-colors" />
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0F14] via-[#0B0F14]/25 to-transparent" />
                      </div>
                      <div className="p-2.5 flex items-center justify-between gap-2">
                        <p className="font-display text-sm font-semibold text-white group-hover:text-emerald-300 truncate">
                          {cat.name}
                        </p>
                        <span className="font-mono-num text-[11px] text-slate-400 shrink-0">
                          {count}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-2.5 max-h-72 overflow-y-auto pr-1">
                {filteredFood.length === 0 ? (
                  <p className="sm:col-span-3 py-8 text-center text-xs text-slate-400">
                    {searchingFood
                      ? 'No food items match your search.'
                      : `No items in "${selectedFoodCategory}" yet.`}
                  </p>
                ) : (
                  filteredFood.map((item) => {
                    const inCart = foodCart.find((c) => c.itemId === item.id)?.quantity ?? 0;
                    const remaining = item.stock - inCart;
                    const hasImg = isSafeImageUrl(item.imageUrl);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        disabled={remaining <= 0}
                        onClick={() => addItemToCart(item)}
                        className="text-left flex items-start gap-2.5 rounded-lg border border-slate-800 bg-[#0B0F14] p-3 hover:border-emerald-500/70 transition-colors disabled:opacity-40"
                      >
                        {hasImg && (
                          <img
                            src={item.imageUrl}
                            alt={item.name}
                            referrerPolicy="no-referrer"
                            className="h-10 w-10 rounded-md object-cover border border-slate-800 shrink-0"
                          />
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-medium text-white truncate">{item.name}</p>
                            <span className="font-mono-num text-xs font-semibold text-emerald-400 shrink-0">
                              {formatMoney(item.price, cur)}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-slate-400">
                            {remaining <= 0 ? 'Out of stock' : `${remaining} left`}
                            {inCart > 0 ? ` · ${inCart} added` : ''}
                          </p>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </section>
        </div>

        {/* Right Sticky Summary */}
        <aside className="xl:col-span-4 rounded-xl border border-slate-800 bg-[#111821] p-5 space-y-5 xl:sticky xl:top-4">
          <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
            <ShoppingBag className="h-4 w-4 text-emerald-400" />
            <h3 className="font-display text-base font-semibold text-white">Order Summary</h3>
          </div>

          <div className="space-y-2 text-sm">
            <div className="flex justify-between text-slate-400">
              <span>Customer</span>
              <span className="text-white font-medium truncate max-w-[180px]">
                {customerName.trim() || (mode === 'session' ? 'Walk-in Player' : 'Counter Customer')}
              </span>
            </div>
            {mode === 'session' && selectedStation && (
              <div className="flex justify-between text-slate-400">
                <span>Station</span>
                <span className="text-white font-medium">{selectedStation.name}</span>
              </div>
            )}
            {mode === 'session' && (
              <div className="flex justify-between text-slate-400">
                <span>Est. Gaming</span>
                <span className="font-mono-num text-slate-200">{formatMoney(estimatedGamePrice, cur)}</span>
              </div>
            )}
          </div>

          {foodCart.length > 0 && (
            <div className="space-y-2 border-t border-slate-800 pt-3">
              {foodCart.map((c) => (
                <div key={c.itemId} className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-200 truncate">{c.name}</span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateCartQty(c.itemId, -1)}
                      className="rounded border border-slate-700 p-0.5 text-slate-300 hover:bg-slate-800"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="font-mono-num w-4 text-center text-white">{c.quantity}</span>
                    <button
                      type="button"
                      onClick={() => updateCartQty(c.itemId, 1)}
                      className="rounded border border-slate-700 p-0.5 text-slate-300 hover:bg-slate-800"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                    <span className="font-mono-num w-16 text-right text-slate-300">
                      {formatMoney(c.unitPrice * c.quantity, cur)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {mode === 'food_only' && (
            <div className="space-y-3 border-t border-slate-800 pt-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Flat Discount ({cur})</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'cash' as const, label: 'Cash', icon: Banknote },
                  { id: 'upi' as const, label: 'UPI', icon: Smartphone },
                  { id: 'card' as const, label: 'Card', icon: CreditCard },
                ].map((m) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPaymentMethod(m.id)}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-medium ${
                        paymentMethod === m.id
                          ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                          : 'border-slate-700 bg-[#0B0F14] text-slate-300'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs text-slate-400 mb-1">Session Notes (Optional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Extra cues requested"
              className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="border-t border-slate-800 pt-3 flex items-center justify-between">
            <span className="text-sm text-slate-400">
              {mode === 'session' ? 'Est. Total' : 'Grand Total'}
            </span>
            <span className="font-mono-num text-xl font-semibold text-emerald-400">
              {formatMoney(previewTotals.grandTotal, cur)}
            </span>
          </div>

          {formError && (
            <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {formError}
            </p>
          )}

          {mode === 'session' ? (
            <button
              type="button"
              disabled={!selectedStation}
              onClick={handleSubmitSession}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
            >
              <Play className="h-4 w-4" />
              Start Live Session
            </button>
          ) : (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => handleSubmitFoodSale(true)}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500"
              >
                <Printer className="h-4 w-4" />
                Charge & Print Receipt
              </button>
              <button
                type="button"
                onClick={() => handleSubmitFoodSale(false)}
                className="w-full rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
              >
                Charge Without Printing
              </button>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
