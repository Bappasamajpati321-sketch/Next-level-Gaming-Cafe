import React, { useMemo, useState } from 'react';
import { ArrowLeft, Minus, Plus, Search, ShoppingBag, UtensilsCrossed, X } from 'lucide-react';
import type { ActiveSession, FoodCategoryDef, FoodItem } from '../types.ts';
import { formatMoney } from '../lib/calc.ts';
import { isSafeImageUrl } from '../lib/image.ts';

interface AddFoodModalProps {
  session: ActiveSession;
  foodCategories: FoodCategoryDef[];
  foodItems: FoodItem[];
  currencySymbol: string;
  onAddFood: (sessionId: string, item: FoodItem, quantity: number) => void;
  onUpdateQty: (sessionId: string, itemId: string, delta: number) => void;
  onClose: () => void;
}

export function AddFoodModal({
  session,
  foodCategories,
  foodItems,
  currencySymbol,
  onAddFood,
  onUpdateQty,
  onClose,
}: AddFoodModalProps) {
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const orderedCategories = useMemo(
    () => [...foodCategories].sort((a, b) => a.sortOrder - b.sortOrder),
    [foodCategories],
  );

  const countByCat = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of foodItems) {
      if (!item.active) continue;
      map.set(item.category, (map.get(item.category) || 0) + 1);
    }
    return map;
  }, [foodItems]);

  const searching = search.trim().length > 0;

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return foodItems.filter((item) => {
      if (!item.active) return false;
      if (q) {
        return (
          item.name.toLowerCase().includes(q) ||
          item.sku.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
        );
      }
      return selectedCategory ? item.category === selectedCategory : false;
    });
  }, [foodItems, search, selectedCategory]);

  const orderSubtotal = session.foodOrders.reduce((sum, o) => sum + o.unitPrice * o.quantity, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-700 bg-[#111821] shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div>
            <h3 className="font-display text-lg font-semibold text-white">
              Add Food & Drinks · {session.stationName}
            </h3>
            <p className="text-xs text-slate-400">
              {selectedCategory && !searching
                ? `Step 2: Select item from ${selectedCategory}`
                : 'Step 1: Select a category first (or search directly)'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close food order modal"
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid flex-1 overflow-hidden md:grid-cols-12">
          {/* Two-step Category -> Item Browser */}
          <div className="flex flex-col overflow-hidden border-b md:border-b-0 md:border-r border-slate-800 md:col-span-8">
            <div className="p-4 flex flex-wrap items-center gap-3 border-b border-slate-800">
              {selectedCategory && !searching && (
                <button
                  type="button"
                  onClick={() => setSelectedCategory(null)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs font-medium text-white hover:border-emerald-500 whitespace-nowrap"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Categories
                </button>
              )}
              <div className="relative flex-1 min-w-[200px]">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search drinks, snacks, combos, or SKU..."
                  className="w-full rounded-lg border border-slate-700/80 bg-[#0B0F14] pl-9 pr-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {!selectedCategory && !searching ? (
                /* Step 1: Visual Category Cards */
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {orderedCategories.map((cat) => {
                    const count = countByCat.get(cat.name) || 0;
                    const hasImg = isSafeImageUrl(cat.imageUrl);
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setSelectedCategory(cat.name)}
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
                        <div className="p-3">
                          <p className="font-display text-sm font-semibold text-white group-hover:text-emerald-300 transition-colors">
                            {cat.name}
                          </p>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            {count} {count === 1 ? 'item' : 'items'}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                /* Step 2: Food Items Grid */
                <div className="grid sm:grid-cols-2 gap-3 content-start">
                  {visibleItems.length === 0 ? (
                    <div className="sm:col-span-2 py-12 text-center space-y-2">
                      <p className="text-sm text-slate-400">
                        {searching
                          ? 'No menu items match your search.'
                          : `No items added to "${selectedCategory}" yet.`}
                      </p>
                      {!searching && (
                        <button
                          type="button"
                          onClick={() => setSelectedCategory(null)}
                          className="text-xs font-medium text-emerald-400 hover:text-emerald-300"
                        >
                          Back to Categories
                        </button>
                      )}
                    </div>
                  ) : (
                    visibleItems.map((item) => {
                      const outOfStock = item.stock <= 0;
                      const lowStock = item.stock > 0 && item.stock <= item.lowStockThreshold;
                      const hasImg = isSafeImageUrl(item.imageUrl);
                      return (
                        <div
                          key={item.id}
                          className="flex flex-col justify-between rounded-lg border border-slate-800 bg-[#0B0F14] p-3.5"
                        >
                          <div className="flex items-start gap-3">
                            {hasImg && (
                              <img
                                src={item.imageUrl}
                                alt={item.name}
                                referrerPolicy="no-referrer"
                                className="h-12 w-12 rounded-md object-cover border border-slate-800 shrink-0"
                              />
                            )}
                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between gap-2">
                                <p className="font-medium text-sm text-white truncate">{item.name}</p>
                                <span className="font-mono-num text-sm font-semibold text-emerald-400 shrink-0">
                                  {formatMoney(item.price, currencySymbol)}
                                </span>
                              </div>
                              <p className="mt-1 text-xs text-slate-400">
                                {item.category} ·{' '}
                                <span
                                  className={
                                    outOfStock
                                      ? 'text-red-400 font-medium'
                                      : lowStock
                                        ? 'text-amber-400 font-medium'
                                        : ''
                                  }
                                >
                                  {outOfStock ? 'Out of stock' : `${item.stock} ${item.unit} left`}
                                </span>
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={outOfStock}
                            onClick={() => onAddFood(session.id, item, 1)}
                            className="mt-3 w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-600 disabled:opacity-40 disabled:hover:bg-slate-800 transition-colors"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Add to Table
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Current Table Tab */}
          <div className="flex flex-col overflow-hidden md:col-span-4 bg-[#0E141C]">
            <div className="flex items-center gap-2 border-b border-slate-800 px-4 py-3 text-sm font-semibold text-white">
              <ShoppingBag className="h-4 w-4 text-emerald-400" />
              Table Food Tab ({session.foodOrders.reduce((s, i) => s + i.quantity, 0)})
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {session.foodOrders.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-400">
                  No food items ordered on this table yet.
                </p>
              ) : (
                session.foodOrders.map((ord) => {
                  const invItem = foodItems.find((f) => f.id === ord.itemId);
                  const canAddMore = (invItem?.stock ?? 0) > 0;
                  return (
                    <div
                      key={ord.itemId}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#111821] px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-white truncate">{ord.name}</p>
                        <p className="font-mono-num text-[11px] text-slate-400">
                          {formatMoney(ord.unitPrice * ord.quantity, currencySymbol)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(session.id, ord.itemId, -1)}
                          aria-label={`Remove one ${ord.name}`}
                          className="rounded border border-slate-700 p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="font-mono-num w-5 text-center text-xs text-white">
                          {ord.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={!canAddMore}
                          onClick={() => onUpdateQty(session.id, ord.itemId, 1)}
                          aria-label={`Add one ${ord.name}`}
                          className="rounded border border-slate-700 p-1 text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-40"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="border-t border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-400">Food Subtotal</span>
                <span className="font-mono-num font-semibold text-white">
                  {formatMoney(orderSubtotal, currencySymbol)}
                </span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-full rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
