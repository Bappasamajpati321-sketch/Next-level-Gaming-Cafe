import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Edit3,
  FolderPlus,
  ImagePlus,
  PackagePlus,
  Plus,
  Search,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import type { FoodCategoryDef, FoodItem, InventoryLog } from '../types.ts';
import { formatDateTime, formatMoney } from '../lib/calc.ts';
import { compressImageFile, isSafeImageUrl } from '../lib/image.ts';

interface InventoryViewProps {
  foodCategories: FoodCategoryDef[];
  foodItems: FoodItem[];
  inventoryLogs: InventoryLog[];
  currencySymbol: string;
  onSaveCategory: (cat: FoodCategoryDef, isNew: boolean, oldName?: string) => void;
  onDeleteCategory: (catId: string) => void;
  onSaveItem: (item: FoodItem, isNew: boolean) => void;
  onDeleteItem: (id: string) => void;
  onAdjustStock: (itemId: string, delta: number, reason: 'restock' | 'adjustment', note: string) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

type ViewTab = 'items' | 'categories' | 'logs';

export function InventoryView({
  foodCategories,
  foodItems,
  inventoryLogs,
  currencySymbol,
  onSaveCategory,
  onDeleteCategory,
  onSaveItem,
  onDeleteItem,
  onAdjustStock,
  onNotify,
}: InventoryViewProps) {
  const [viewTab, setViewTab] = useState<ViewTab>('items');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [onlyLow, setOnlyLow] = useState(false);

  // Item modal state
  const [editingItem, setEditingItem] = useState<FoodItem | null>(null);
  const [isNewItem, setIsNewItem] = useState(false);
  const itemFileRef = useRef<HTMLInputElement | null>(null);

  // Category modal state
  const [editingCat, setEditingCat] = useState<FoodCategoryDef | null>(null);
  const [editingCatOldName, setEditingCatOldName] = useState<string | undefined>(undefined);
  const [isNewCat, setIsNewCat] = useState(false);
  const [confirmDeleteCat, setConfirmDeleteCat] = useState<FoodCategoryDef | null>(null);
  const catFileRef = useRef<HTMLInputElement | null>(null);

  const [uploadingImage, setUploadingImage] = useState(false);

  const orderedCategories = useMemo(
    () => [...foodCategories].sort((a, b) => a.sortOrder - b.sortOrder),
    [foodCategories],
  );

  const lowStockItems = useMemo(
    () => foodItems.filter((f) => f.active && f.stock <= f.lowStockThreshold),
    [foodItems],
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return foodItems.filter((f) => {
      if (onlyLow && f.stock > f.lowStockThreshold) return false;
      if (categoryFilter !== 'All' && f.category !== categoryFilter) return false;
      if (q && !f.name.toLowerCase().includes(q) && !f.sku.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [foodItems, search, categoryFilter, onlyLow]);

  const totalInventoryValue = useMemo(
    () => foodItems.reduce((sum, f) => sum + f.costPrice * Math.max(0, f.stock), 0),
    [foodItems],
  );

  const countByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of foodItems) {
      map.set(item.category, (map.get(item.category) || 0) + 1);
    }
    return map;
  }, [foodItems]);

  function openNewItem() {
    setIsNewItem(true);
    setEditingItem({
      id: `food-${Date.now().toString(36)}`,
      name: '',
      category: orderedCategories[0]?.name || 'Snacks',
      sku: `ITM-${String(foodItems.length + 1).padStart(3, '0')}`,
      price: 100,
      costPrice: 40,
      stock: 20,
      lowStockThreshold: 5,
      unit: 'pcs',
      imageUrl: '',
      active: true,
    });
  }

  function openNewCategory() {
    setIsNewCat(true);
    setEditingCatOldName(undefined);
    setEditingCat({
      id: `cat-${Date.now().toString(36)}`,
      name: '',
      description: '',
      imageUrl: '',
      sortOrder: orderedCategories.length + 1,
    });
  }

  function openEditCategory(cat: FoodCategoryDef) {
    setIsNewCat(false);
    setEditingCatOldName(cat.name);
    setEditingCat({ ...cat });
  }

  async function handleImageUpload(
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'category' | 'item',
  ) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingImage(true);
    try {
      const dataUrl = await compressImageFile(file, 640, 0.82);
      if (target === 'category') {
        setEditingCat((prev) => (prev ? { ...prev, imageUrl: dataUrl } : prev));
      } else {
        setEditingItem((prev) => (prev ? { ...prev, imageUrl: dataUrl } : prev));
      }
      onNotify('Image uploaded and optimized.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to process image.', 'error');
    } finally {
      setUploadingImage(false);
    }
  }

  function handleSaveItemSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingItem || !editingItem.name.trim()) return;
    const cleanImg = editingItem.imageUrl?.trim() || '';
    if (cleanImg && !isSafeImageUrl(cleanImg)) {
      onNotify('Please use a valid image URL (https://) or upload a photo.', 'error');
      return;
    }
    onSaveItem(
      {
        ...editingItem,
        name: editingItem.name.trim(),
        category: editingItem.category.trim() || orderedCategories[0]?.name || 'Other',
        sku: editingItem.sku.trim() || `SKU-${Date.now().toString(36).slice(-4).toUpperCase()}`,
        price: Math.max(0, Number(editingItem.price) || 0),
        costPrice: Math.max(0, Number(editingItem.costPrice) || 0),
        stock: Math.max(0, Math.round(Number(editingItem.stock) || 0)),
        lowStockThreshold: Math.max(0, Math.round(Number(editingItem.lowStockThreshold) || 0)),
        imageUrl: cleanImg,
      },
      isNewItem,
    );
    setEditingItem(null);
  }

  function handleSaveCategorySubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingCat) return;
    const trimmedName = editingCat.name.trim();
    if (!trimmedName) {
      onNotify('Category name is required.', 'error');
      return;
    }
    const duplicate = foodCategories.find(
      (c) => c.id !== editingCat.id && c.name.toLowerCase() === trimmedName.toLowerCase(),
    );
    if (duplicate) {
      onNotify('A category with that name already exists.', 'error');
      return;
    }
    const cleanImg = editingCat.imageUrl?.trim() || '';
    if (cleanImg && !isSafeImageUrl(cleanImg)) {
      onNotify('Please use a valid image URL (https://) or upload a photo.', 'error');
      return;
    }
    onSaveCategory(
      {
        ...editingCat,
        name: trimmedName,
        description: (editingCat.description || '').trim(),
        imageUrl: cleanImg,
      },
      isNewCat,
      editingCatOldName,
    );
    setEditingCat(null);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-white">Snack Bar & Inventory</h2>
          <p className="text-xs text-slate-400">
            Stock value:{' '}
            <span className="font-mono-num text-slate-200">{formatMoney(totalInventoryValue, currencySymbol)}</span>
            {' · '}
            {orderedCategories.length} categories · {foodItems.length} items
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-[#111821] p-1 border border-slate-800">
            {[
              { id: 'items' as const, label: 'Menu Items' },
              { id: 'categories' as const, label: `Categories (${orderedCategories.length})` },
              { id: 'logs' as const, label: `Stock Logs (${inventoryLogs.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setViewTab(t.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                  viewTab === t.id ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={openNewCategory}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#111821] px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-sky-500 hover:text-white whitespace-nowrap"
          >
            <FolderPlus className="h-4 w-4 text-sky-400" />
            Add Category
          </button>

          <button
            type="button"
            onClick={openNewItem}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Add Menu Item
          </button>
        </div>
      </div>

      {lowStockItems.length > 0 && viewTab === 'items' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
            <span>
              {lowStockItems.length} item{lowStockItems.length === 1 ? '' : 's'} running low:{' '}
              {lowStockItems.slice(0, 4).map((i) => `${i.name} (${i.stock})`).join(', ')}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setOnlyLow((v) => !v)}
            className="font-semibold underline underline-offset-2 text-amber-300"
          >
            {onlyLow ? 'Show All' : 'Filter Low Stock'}
          </button>
        </div>
      )}

      {/* Categories & Images Manager Tab */}
      {viewTab === 'categories' && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {orderedCategories.map((cat) => {
            const count = countByCategory.get(cat.name) || 0;
            const hasImg = isSafeImageUrl(cat.imageUrl);
            return (
              <div
                key={cat.id}
                className="flex flex-col overflow-hidden rounded-xl border border-slate-800 bg-[#111821]"
              >
                <div className="relative h-32 bg-[#0E141C] overflow-hidden">
                  {hasImg ? (
                    <img
                      src={cat.imageUrl}
                      alt={cat.name}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="h-full w-full bg-gradient-to-br from-[#101C26] via-[#111821] to-[#1A1610] flex items-center justify-center">
                      <UtensilsCrossed className="h-8 w-8 text-slate-600" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#111821] via-[#111821]/35 to-transparent" />
                  <div className="absolute inset-x-3.5 bottom-2.5 flex items-end justify-between gap-2">
                    <h3 className="font-display text-base font-semibold text-white truncate">
                      {cat.name}
                    </h3>
                    <span className="font-mono-num text-[11px] text-slate-300 shrink-0">
                      {count} items
                    </span>
                  </div>
                </div>

                <div className="flex flex-1 flex-col justify-between p-3.5 gap-3">
                  <p className="text-xs text-slate-400 line-clamp-2">
                    {cat.description || 'No description added.'}
                  </p>
                  <div className="flex items-center justify-between gap-2 border-t border-slate-800/80 pt-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setCategoryFilter(cat.name);
                        setViewTab('items');
                      }}
                      className="text-xs font-medium text-emerald-400 hover:text-emerald-300"
                    >
                      View Items
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditCategory(cat)}
                        className="rounded p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
                        title="Edit category & image"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteCat(cat)}
                        className="rounded p-1.5 text-slate-400 hover:bg-red-500/15 hover:text-red-400"
                        title="Delete category"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}

          <button
            type="button"
            onClick={openNewCategory}
            className="flex flex-col items-center justify-center gap-2 min-h-[210px] rounded-xl border border-dashed border-slate-700 bg-[#0E141C]/60 p-6 text-slate-400 hover:border-emerald-500/70 hover:text-emerald-300 transition-colors"
          >
            <FolderPlus className="h-7 w-7" />
            <span className="text-sm font-medium">Create New Category</span>
            <span className="text-xs text-slate-500">Add custom image & menu group</span>
          </button>
        </div>
      )}

      {/* Stock Logs Tab */}
      {viewTab === 'logs' && (
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#111821]">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-xs text-slate-400">
                <th className="px-4 py-3 font-medium">Timestamp</th>
                <th className="px-4 py-3 font-medium">Item</th>
                <th className="px-4 py-3 font-medium">Reason</th>
                <th className="px-4 py-3 font-medium text-right">Change</th>
                <th className="px-4 py-3 font-medium text-right">New Stock</th>
                <th className="px-4 py-3 font-medium">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 text-xs">
              {inventoryLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    No inventory movements recorded yet.
                  </td>
                </tr>
              ) : (
                inventoryLogs.slice(0, 120).map((log) => (
                  <tr key={log.id} className="hover:bg-[#161F2B]/50">
                    <td className="px-4 py-2.5 text-slate-400 whitespace-nowrap">
                      {formatDateTime(log.timestamp)}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-white">{log.itemName}</td>
                    <td className="px-4 py-2.5 text-slate-300 capitalize">{log.reason.replace('_', ' ')}</td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono-num font-semibold ${
                        log.change > 0 ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {log.change > 0 ? `+${log.change}` : log.change}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono-num text-slate-200">{log.newStock}</td>
                    <td className="px-4 py-2.5 text-slate-400">{log.note || '-'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Menu Items Tab */}
      {viewTab === 'items' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-72">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search item name or SKU..."
                className="w-full rounded-lg border border-slate-700 bg-[#111821] pl-9 pr-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto rounded-lg bg-[#111821] p-1 border border-slate-800 max-w-full">
              <button
                type="button"
                onClick={() => setCategoryFilter('All')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                  categoryFilter === 'All' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                All
              </button>
              {orderedCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.name)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                    categoryFilter === cat.name ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#111821]">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-xs text-slate-400">
                  <th className="px-4 py-3 font-medium">Item / SKU</th>
                  <th className="px-4 py-3 font-medium">Category</th>
                  <th className="px-4 py-3 font-medium text-right">Cost</th>
                  <th className="px-4 py-3 font-medium text-right">Price</th>
                  <th className="px-4 py-3 font-medium text-right">Margin</th>
                  <th className="px-4 py-3 font-medium text-right">Stock</th>
                  <th className="px-4 py-3 font-medium text-right">Quick Restock</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-xs text-slate-400">
                      No food items match this category or search.
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((item) => {
                    const marginPct =
                      item.price > 0 ? Math.round(((item.price - item.costPrice) / item.price) * 100) : 0;
                    const isOut = item.stock <= 0;
                    const isLow = item.stock > 0 && item.stock <= item.lowStockThreshold;
                    const hasImg = isSafeImageUrl(item.imageUrl);
                    return (
                      <tr key={item.id} className="hover:bg-[#161F2B]/50">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            {hasImg ? (
                              <img
                                src={item.imageUrl}
                                alt={item.name}
                                referrerPolicy="no-referrer"
                                className="h-9 w-9 rounded-md object-cover border border-slate-700 shrink-0"
                              />
                            ) : (
                              <div className="h-9 w-9 rounded-md bg-[#0B0F14] border border-slate-800 flex items-center justify-center shrink-0">
                                <UtensilsCrossed className="h-4 w-4 text-slate-600" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="font-medium text-white truncate">{item.name}</p>
                              <p className="font-mono-num text-[11px] text-slate-500">{item.sku}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-300 text-xs">{item.category}</td>
                        <td className="px-4 py-3 text-right font-mono-num text-slate-400 text-xs">
                          {formatMoney(item.costPrice, currencySymbol)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono-num text-white font-medium">
                          {formatMoney(item.price, currencySymbol)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono-num text-xs text-emerald-400">
                          {marginPct}%
                        </td>
                        <td className="px-4 py-3 text-right font-mono-num text-sm">
                          <span
                            className={
                              isOut
                                ? 'text-red-400 font-semibold'
                                : isLow
                                  ? 'text-amber-400 font-semibold'
                                  : 'text-slate-200'
                            }
                          >
                            {item.stock} {item.unit}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onAdjustStock(item.id, 10, 'restock', 'Quick +10 restock')}
                            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-[#0B0F14] px-2.5 py-1 text-xs text-emerald-400 hover:border-emerald-500"
                          >
                            <PackagePlus className="h-3 w-3" />
                            +10
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setIsNewItem(false);
                              setEditingItem({ ...item });
                            }}
                            className="rounded p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white mr-1"
                            title="Edit item"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteItem(item.id)}
                            className="rounded p-1.5 text-slate-400 hover:bg-red-500/15 hover:text-red-400"
                            title="Delete item"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Add / Edit Category Modal (with Image Upload or URL) */}
      {editingCat && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveCategorySubmit}
            className="w-full max-w-md rounded-xl border border-slate-700 bg-[#111821] shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
              <h3 className="font-display text-lg font-semibold text-white">
                {isNewCat ? 'Add Food Category' : `Edit Category · ${editingCat.name}`}
              </h3>
              <button
                type="button"
                onClick={() => setEditingCat(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {/* Image preview & upload control */}
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Category Image</label>
                <div className="relative h-36 overflow-hidden rounded-lg border border-slate-700 bg-[#0B0F14] flex items-center justify-center">
                  {isSafeImageUrl(editingCat.imageUrl) ? (
                    <>
                      <img
                        src={editingCat.imageUrl}
                        alt="Category preview"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setEditingCat({ ...editingCat, imageUrl: '' })}
                        className="absolute right-2 top-2 rounded-md bg-black/70 px-2 py-1 text-[11px] text-white hover:bg-red-600"
                      >
                        Remove
                      </button>
                    </>
                  ) : (
                    <div className="text-center text-xs text-slate-500">
                      <ImagePlus className="h-7 w-7 mx-auto mb-1 text-slate-600" />
                      <span>Upload photo or paste image URL</span>
                    </div>
                  )}
                </div>
                <div className="mt-2.5 flex gap-2">
                  <button
                    type="button"
                    disabled={uploadingImage}
                    onClick={() => catFileRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-xs font-medium text-white hover:border-emerald-500 whitespace-nowrap"
                  >
                    <ImagePlus className="h-3.5 w-3.5 text-emerald-400" />
                    {uploadingImage ? 'Uploading...' : 'Upload Photo'}
                  </button>
                  <input
                    ref={catFileRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => handleImageUpload(e, 'category')}
                    className="hidden"
                  />
                  <input
                    type="url"
                    value={editingCat.imageUrl?.startsWith('data:') ? '' : editingCat.imageUrl || ''}
                    onChange={(e) => setEditingCat({ ...editingCat, imageUrl: e.target.value })}
                    placeholder="Or paste https:// image URL"
                    className="flex-1 min-w-0 rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Category Name</label>
                <input
                  type="text"
                  required
                  value={editingCat.name}
                  onChange={(e) => setEditingCat({ ...editingCat, name: e.target.value })}
                  placeholder="e.g., Burgers, Cold Drinks, Shakes"
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Short Description (Optional)</label>
                <input
                  type="text"
                  value={editingCat.description || ''}
                  onChange={(e) => setEditingCat({ ...editingCat, description: e.target.value })}
                  placeholder="e.g., Freshly grilled snacks & fries"
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 border-t border-slate-800 px-6 py-4">
              <button
                type="button"
                onClick={() => setEditingCat(null)}
                className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-200 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500"
              >
                Save Category
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Category Confirmation Modal */}
      {confirmDeleteCat && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-xl border border-slate-700 bg-[#111821] p-6 space-y-4">
            <h3 className="font-display text-lg font-semibold text-white">
              Delete "{confirmDeleteCat.name}" Category?
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              {(countByCategory.get(confirmDeleteCat.name) || 0) > 0
                ? `${countByCategory.get(confirmDeleteCat.name)} food item(s) belong to this category. Deleting it will reassign those items to your first remaining category.`
                : 'This category has no food items and will be removed cleanly.'}
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteCat(null)}
                className="rounded-lg border border-slate-700 px-4 py-2 text-xs text-slate-200 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteCategory(confirmDeleteCat.id);
                  setConfirmDeleteCat(null);
                }}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-500"
              >
                Delete Category
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Food Item Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveItemSubmit}
            className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-xl border border-slate-700 bg-[#111821] shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
              <h3 className="font-display text-lg font-semibold text-white">
                {isNewItem ? 'Add Menu Item' : `Edit · ${editingItem.name}`}
              </h3>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {/* Optional Item Photo */}
              <div className="flex items-center gap-4">
                <div className="relative h-16 w-16 rounded-lg overflow-hidden border border-slate-700 bg-[#0B0F14] flex items-center justify-center shrink-0">
                  {isSafeImageUrl(editingItem.imageUrl) ? (
                    <img
                      src={editingItem.imageUrl}
                      alt="Item preview"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <ImagePlus className="h-5 w-5 text-slate-600" />
                  )}
                </div>
                <div className="flex-1 space-y-2 min-w-0">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={uploadingImage}
                      onClick={() => itemFileRef.current?.click()}
                      className="rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-xs font-medium text-white hover:border-emerald-500 whitespace-nowrap"
                    >
                      {uploadingImage ? 'Uploading...' : 'Upload Item Photo'}
                    </button>
                    {editingItem.imageUrl && (
                      <button
                        type="button"
                        onClick={() => setEditingItem({ ...editingItem, imageUrl: '' })}
                        className="text-xs text-red-400 hover:text-red-300"
                      >
                        Remove
                      </button>
                    )}
                    <input
                      ref={itemFileRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => handleImageUpload(e, 'item')}
                      className="hidden"
                    />
                  </div>
                  <input
                    type="url"
                    value={editingItem.imageUrl?.startsWith('data:') ? '' : editingItem.imageUrl || ''}
                    onChange={(e) => setEditingItem({ ...editingItem, imageUrl: e.target.value })}
                    placeholder="Or paste optional https:// image URL"
                    className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-2.5 py-1 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs text-slate-400 mb-1.5">Item Name</label>
                  <input
                    type="text"
                    required
                    value={editingItem.name}
                    onChange={(e) => setEditingItem({ ...editingItem, name: e.target.value })}
                    className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">Category</label>
                  <select
                    value={editingItem.category}
                    onChange={(e) => setEditingItem({ ...editingItem, category: e.target.value })}
                    className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  >
                    {orderedCategories.map((c) => (
                      <option key={c.id} value={c.name}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">SKU Code</label>
                  <input
                    type="text"
                    value={editingItem.sku}
                    onChange={(e) => setEditingItem({ ...editingItem, sku: e.target.value })}
                    className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">Selling Price ({currencySymbol})</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={editingItem.price}
                    onChange={(e) => setEditingItem({ ...editingItem, price: Number(e.target.value) })}
                    className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">Cost Price ({currencySymbol})</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={editingItem.costPrice}
                    onChange={(e) => setEditingItem({ ...editingItem, costPrice: Number(e.target.value) })}
                    className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">Current Stock</label>
                  <input
                    type="number"
                    min={0}
                    value={editingItem.stock}
                    onChange={(e) => setEditingItem({ ...editingItem, stock: Number(e.target.value) })}
                    className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">Low-Stock Alert At</label>
                  <input
                    type="number"
                    min={0}
                    value={editingItem.lowStockThreshold}
                    onChange={(e) => setEditingItem({ ...editingItem, lowStockThreshold: Number(e.target.value) })}
                    className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">Unit Label</label>
                  <input
                    type="text"
                    value={editingItem.unit}
                    onChange={(e) => setEditingItem({ ...editingItem, unit: e.target.value })}
                    placeholder="plate, can, glass"
                    className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <label className="flex items-center gap-2 pt-5 cursor-pointer text-sm text-slate-300">
                  <input
                    type="checkbox"
                    checked={editingItem.active}
                    onChange={(e) => setEditingItem({ ...editingItem, active: e.target.checked })}
                    className="h-4 w-4 accent-emerald-500 rounded"
                  />
                  Visible in Menu
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-3 border-t border-slate-800 px-6 py-4">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-200 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500"
              >
                Save Item
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
