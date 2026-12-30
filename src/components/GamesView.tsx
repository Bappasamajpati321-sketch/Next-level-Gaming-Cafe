import React, { useMemo, useRef, useState } from 'react';
import { Edit3, Gamepad2, ImagePlus, Plus, Trash2, Upload, X } from 'lucide-react';
import type { BillingRounding, GamePackage, GameStation, StationCategory, StationStatus } from '../types.ts';
import { formatMoney } from '../lib/calc.ts';
import {
  DEFAULT_CONSOLE_TYPES,
  compressImageFile,
  isSafeImageUrl,
  resolveStationImage,
} from '../lib/image.ts';

interface GamesViewProps {
  games: GameStation[];
  consoleTypes: string[];
  activeStationIds: Set<string>;
  currencySymbol: string;
  onSaveGame: (game: GameStation, isNew: boolean) => void;
  onDeleteGame: (id: string) => void;
  onAddConsoleType: (name: string) => void;
  onRemoveConsoleType: (name: string) => void;
  onNotify?: (msg: string, tone?: 'success' | 'error') => void;
}

const CATEGORIES: StationCategory[] = ['Console', 'VR', 'Racing', 'PC', 'Table Games', 'Other'];
const ROUNDINGS: Array<{ id: BillingRounding; label: string }> = [
  { id: 'exact', label: 'Exact second' },
  { id: '1min', label: 'Round up 1 min' },
  { id: '5min', label: 'Round up 5 min' },
  { id: '15min', label: 'Round up 15 min' },
  { id: '30min', label: 'Round up 30 min' },
];

type FilterGroup = 'all' | 'console' | 'vr_racing' | 'pc' | 'other';

function getConsoleDefaults(consoleName: string): {
  category: StationCategory;
  hourlyRate: number;
  peakHourlyRate: number;
  perFrameRate: number;
  description: string;
} {
  const lower = consoleName.toLowerCase();
  if (lower.includes('vr')) {
    return {
      category: 'VR',
      hourlyRate: 300,
      peakHourlyRate: 360,
      perFrameRate: 80,
      description: 'VR headset with motion controllers & dedicated play zone',
    };
  }
  if (lower.includes('wheel') || lower.includes('racing') || lower.includes('sim')) {
    return {
      category: 'Console',
      hourlyRate: 280,
      peakHourlyRate: 340,
      perFrameRate: 70,
      description: 'Force-feedback racing wheel, pedals & wide display cockpit',
    };
  }
  if (lower.includes('ps5')) {
    return {
      category: 'Console',
      hourlyRate: 220,
      peakHourlyRate: 260,
      perFrameRate: 50,
      description: 'PS5 with 2 DualSense controllers & 4K TV',
    };
  }
  if (lower.includes('ps4')) {
    return {
      category: 'Console',
      hourlyRate: 160,
      peakHourlyRate: 200,
      perFrameRate: 40,
      description: 'PS4 with 2 DualShock controllers & Full HD TV',
    };
  }
  return {
    category: 'Console',
    hourlyRate: 180,
    peakHourlyRate: 220,
    perFrameRate: 40,
    description: `${consoleName} gaming setup with controllers & display`,
  };
}

export function GamesView({
  games,
  consoleTypes,
  activeStationIds,
  currencySymbol,
  onSaveGame,
  onDeleteGame,
  onAddConsoleType,
  onRemoveConsoleType,
  onNotify,
}: GamesViewProps) {
  const [editing, setEditing] = useState<GameStation | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [filterGroup, setFilterGroup] = useState<FilterGroup>('all');
  const [newConsoleName, setNewConsoleName] = useState('');
  const [imageError, setImageError] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const availableConsoleTypes = consoleTypes.length > 0 ? consoleTypes : DEFAULT_CONSOLE_TYPES;

  const counts = useMemo(() => {
    let consoleCount = 0;
    let vrRacingCount = 0;
    let pcCount = 0;
    let otherCount = 0;
    for (const g of games) {
      if (g.category === 'Console' || Boolean(g.consoleType)) consoleCount++;
      if (g.category === 'VR' || g.category === 'Racing') vrRacingCount++;
      if (g.category === 'PC') pcCount++;
      if (g.category === 'Other' || g.category === 'Table Games') otherCount++;
    }
    return { consoleCount, vrRacingCount, pcCount, otherCount };
  }, [games]);

  const filteredGames = useMemo(() => {
    if (filterGroup === 'all') return games;
    return games.filter((g) => {
      if (filterGroup === 'console') return g.category === 'Console' || Boolean(g.consoleType);
      if (filterGroup === 'vr_racing') return g.category === 'VR' || g.category === 'Racing';
      if (filterGroup === 'pc') return g.category === 'PC';
      return g.category === 'Other' || g.category === 'Table Games';
    });
  }, [games, filterGroup]);

  function openNew(presetCategory: StationCategory = 'Console', presetConsoleType?: string) {
    const isConsolePreset = presetCategory === 'Console' || Boolean(presetConsoleType);
    const chosenType = presetConsoleType || (isConsolePreset ? availableConsoleTypes[0] || 'PS5' : '');
    const preset = chosenType ? getConsoleDefaults(chosenType) : null;
    const existingMatching = chosenType
      ? games.filter((g) => (g.consoleType || '').toLowerCase() === chosenType.toLowerCase()).length
      : 0;

    setIsNew(true);
    setImageError(null);
    setEditing({
      id: `station-${Date.now().toString(36)}`,
      name: preset && chosenType ? `${chosenType} Station ${String(existingMatching + 1).padStart(2, '0')}` : '',
      category: preset ? preset.category : presetCategory,
      consoleType: isConsolePreset ? chosenType : '',
      hourlyRate: preset ? preset.hourlyRate : 240,
      peakHourlyRate: preset ? preset.peakHourlyRate : 300,
      perFrameRate: preset ? preset.perFrameRate : 50,
      minimumCharge: isConsolePreset ? 0 : 60,
      rounding: 'exact',
      packages: isConsolePreset
        ? [
            {
              id: `pkg-${Date.now().toString(36)}-1`,
              label: '30 Min Quick Play',
              durationMinutes: 30,
              price: Math.round((preset?.hourlyRate ?? 180) * 0.55),
            },
            {
              id: `pkg-${Date.now().toString(36)}-2`,
              label: '1 Hour Session',
              durationMinutes: 60,
              price: Math.round((preset?.hourlyRate ?? 180) * 0.95),
            },
            {
              id: `pkg-${Date.now().toString(36)}-3`,
              label: '2 Hour Value Pack',
              durationMinutes: 120,
              price: Math.round((preset?.hourlyRate ?? 180) * 1.8),
            },
          ]
        : [
            { id: `pkg-${Date.now().toString(36)}-1`, label: '30 Min Quick', durationMinutes: 30, price: 120 },
            { id: `pkg-${Date.now().toString(36)}-2`, label: '1 Hour Standard', durationMinutes: 60, price: 220 },
          ],
      status: 'available',
      description: preset ? preset.description : '',
      imageUrl: '',
      createdAt: new Date().toISOString(),
    });
  }

  function openEdit(g: GameStation) {
    setIsNew(false);
    setImageError(null);
    setEditing({
      ...g,
      consoleType: g.consoleType || '',
      imageUrl: g.imageUrl || '',
      packages: g.packages.map((p) => ({ ...p })),
    });
  }

  function handleAddConsoleNameSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = newConsoleName.trim();
    if (!cleaned) return;
    const exists = availableConsoleTypes.some((c) => c.toLowerCase() === cleaned.toLowerCase());
    if (exists) {
      onNotify?.(`"${cleaned}" is already in the console list.`, 'error');
      return;
    }
    onAddConsoleType(cleaned);
    setNewConsoleName('');
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editing) return;
    setImageError(null);
    setUploadingImage(true);
    try {
      const dataUrl = await compressImageFile(file, 960, 0.84);
      setEditing((prev) => (prev ? { ...prev, imageUrl: dataUrl } : prev));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to process image.';
      setImageError(message);
      onNotify?.(message, 'error');
    } finally {
      setUploadingImage(false);
    }
  }

  function addPackage() {
    if (!editing) return;
    const pkg: GamePackage = {
      id: `pkg-${Date.now().toString(36)}`,
      label: '90 Min Deal',
      durationMinutes: 90,
      price: Math.round(editing.hourlyRate * 1.4),
    };
    setEditing({ ...editing, packages: [...editing.packages, pkg] });
  }

  function updatePackage(pkgId: string, patch: Partial<GamePackage>) {
    if (!editing) return;
    setEditing({
      ...editing,
      packages: editing.packages.map((p) => (p.id === pkgId ? { ...p, ...patch } : p)),
    });
  }

  function removePackage(pkgId: string) {
    if (!editing) return;
    setEditing({ ...editing, packages: editing.packages.filter((p) => p.id !== pkgId) });
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!editing || !editing.name.trim()) return;
    const trimmedUrl = (editing.imageUrl || '').trim();
    if (trimmedUrl && !isSafeImageUrl(trimmedUrl)) {
      setImageError('Image URL must start with https://, http://, /assets/, or be an uploaded photo.');
      return;
    }
    setImageError(null);
    onSaveGame(
      {
        ...editing,
        name: editing.name.trim(),
        consoleType: (editing.consoleType || '').trim(),
        hourlyRate: Math.max(0, Number(editing.hourlyRate) || 0),
        peakHourlyRate: Math.max(0, Number(editing.peakHourlyRate) || 0),
        perFrameRate: Math.max(0, Number(editing.perFrameRate) || 0),
        minimumCharge: Math.max(0, Number(editing.minimumCharge) || 0),
        imageUrl: trimmedUrl || '',
        packages: editing.packages.filter((p) => p.label.trim() && p.durationMinutes > 0),
      },
      isNew,
    );
    setEditing(null);
  }

  const editingPreviewSrc = editing ? resolveStationImage(editing) : '';
  const hasCustomImage = Boolean(editing?.imageUrl && isSafeImageUrl(editing.imageUrl));
  const showConsoleTypePicker = editing && (editing.category === 'Console' || editing.category === 'VR' || Boolean(editing.consoleType));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-white">Games, Consoles & Pricing</h2>
          <p className="text-xs text-slate-400">
            Manage PS5, PS4, VR, Racing Wheel, custom consoles, PCs, images, and rates dynamically
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => openNew('Console', availableConsoleTypes[0])}
            className="rgb-btn-glow inline-flex items-center gap-2 rounded-lg bg-[#0E141C] border border-white/15 px-4 py-2 text-sm font-semibold text-white hover:bg-[#141D29] whitespace-nowrap"
          >
            <Gamepad2 className="h-4 w-4 text-cyan-400" />
            Add Gaming Console
          </button>
          <button
            type="button"
            onClick={() => openNew('PC')}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Add Station / PC
          </button>
        </div>
      </div>

      {/* Console Section: Quick Launch & Custom Names Manager */}
      <section className="rounded-xl border border-slate-800 bg-[#111821] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-white flex items-center gap-2">
              <Gamepad2 className="h-4 w-4 text-cyan-400" />
              Console & Hardware Section
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Click any console name to add a new station with image & pricing, or add your own custom console names below
            </p>
          </div>
          <form onSubmit={handleAddConsoleNameSubmit} className="flex items-center gap-2">
            <input
              type="text"
              value={newConsoleName}
              onChange={(e) => setNewConsoleName(e.target.value)}
              placeholder="Add console name (e.g. Xbox, Switch)"
              maxLength={40}
              className="w-56 rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Name
            </button>
          </form>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {availableConsoleTypes.map((cName) => {
            const matchedCount = games.filter(
              (g) => (g.consoleType || '').toLowerCase() === cName.toLowerCase(),
            ).length;
            return (
              <div
                key={cName}
                className="inline-flex items-center rounded-lg border border-slate-700/80 bg-[#0B0F14] overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => openNew(cName.toLowerCase().includes('vr') ? 'VR' : 'Console', cName)}
                  className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-white hover:bg-cyan-500/15 hover:text-cyan-200 transition-colors"
                  title={`Add new ${cName} station`}
                >
                  <Plus className="h-3 w-3 text-cyan-400" />
                  <span>{cName}</span>
                  <span className="font-mono-num text-[10px] text-slate-400">({matchedCount})</span>
                </button>
                {availableConsoleTypes.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onRemoveConsoleType(cName)}
                    title={`Remove ${cName} from console list`}
                    aria-label={`Remove ${cName}`}
                    className="border-l border-slate-800 px-2 py-1.5 text-slate-500 hover:bg-red-500/15 hover:text-red-400 transition-colors"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: 'all' as const, label: `All (${games.length})` },
          { id: 'console' as const, label: `Consoles (${counts.consoleCount})` },
          { id: 'vr_racing' as const, label: `VR & Racing (${counts.vrRacingCount})` },
          { id: 'pc' as const, label: `PC (${counts.pcCount})` },
          ...(counts.otherCount > 0 ? [{ id: 'other' as const, label: `Other (${counts.otherCount})` }] : []),
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilterGroup(tab.id)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              filterGroup === tab.id
                ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-200'
                : 'border-slate-800 bg-[#111821] text-slate-400 hover:border-slate-700 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#111821]">
        {filteredGames.length === 0 ? (
          <div className="py-14 text-center space-y-3">
            <Gamepad2 className="h-8 w-8 mx-auto text-slate-600" />
            <p className="text-sm text-slate-400">
              {filterGroup === 'console'
                ? 'No gaming consoles added yet. Click PS5, PS4, VR, or Racing Wheel above to add one.'
                : 'No stations found in this category.'}
            </p>
            <button
              type="button"
              onClick={() =>
                openNew(
                  filterGroup === 'pc' ? 'PC' : filterGroup === 'vr_racing' ? 'VR' : 'Console',
                  filterGroup === 'console' ? availableConsoleTypes[0] : undefined,
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              <Plus className="h-3.5 w-3.5" />
              {filterGroup === 'console' ? 'Add First Console' : 'Add First Station'}
            </button>
          </div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-800 text-xs text-slate-400">
                <th className="px-4 py-3 font-medium">Station / Console</th>
                <th className="px-4 py-3 font-medium">Category / Type</th>
                <th className="px-4 py-3 font-medium text-right">Hourly Rate</th>
                <th className="px-4 py-3 font-medium text-right">Per Frame</th>
                <th className="px-4 py-3 font-medium text-right">Min Charge</th>
                <th className="px-4 py-3 font-medium">Packages</th>
                <th className="px-4 py-3 font-medium">Rounding</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {filteredGames.map((g) => {
                const inUse = activeStationIds.has(g.id);
                const thumbSrc = resolveStationImage(g);
                const hasOwnImg = isSafeImageUrl(g.imageUrl);
                return (
                  <tr key={g.id} className="hover:bg-[#161F2B]/60">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3 min-w-[200px]">
                        <img
                          src={thumbSrc}
                          alt={g.name}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="h-11 w-16 rounded-lg object-cover border border-slate-700/80 bg-[#0B0F14] shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="font-medium text-white truncate">{g.name}</p>
                          <p className="text-xs text-slate-500 truncate max-w-[220px]">
                            {g.description || (hasOwnImg ? 'Custom photo set' : 'Default image')}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-300">
                      <span className={g.category === 'Console' || g.consoleType ? 'text-cyan-300 font-medium' : ''}>
                        {g.consoleType ? `${g.category} · ${g.consoleType}` : g.category}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-emerald-400 font-medium">
                      {formatMoney(g.hourlyRate, currencySymbol)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-slate-200">
                      {formatMoney(g.perFrameRate, currencySymbol)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-slate-300">
                      {formatMoney(g.minimumCharge, currencySymbol)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-400">{g.packages.length} packs</td>
                    <td className="px-4 py-3 text-xs text-slate-400">{g.rounding}</td>
                    <td className="px-4 py-3 text-xs">
                      <span className={inUse ? 'text-cyan-300' : g.status === 'maintenance' ? 'text-amber-400' : 'text-slate-300'}>
                        {inUse ? 'Playing' : g.status === 'maintenance' ? 'Maintenance' : 'Available'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEdit(g)}
                        className="rounded p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white mr-1"
                        title="Edit station, image & pricing"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={inUse}
                        onClick={() => onDeleteGame(g.id)}
                        className="rounded p-1.5 text-slate-400 hover:bg-red-500/15 hover:text-red-400 disabled:opacity-30"
                        title={inUse ? 'Cannot delete while playing' : 'Delete station'}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Add/Edit Game or Console Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSave}
            className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-700 bg-[#111821] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
              <h3 className="font-display text-lg font-semibold text-white">
                {isNew
                  ? editing.consoleType
                    ? `Add ${editing.consoleType} Station`
                    : editing.category === 'Console'
                      ? 'Add Gaming Console'
                      : 'Add New Game / Table'
                  : `Edit · ${editing.name}`}
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {/* Station / Console Image Section */}
              <div className="rounded-xl border border-slate-800 bg-[#0B0F14] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs font-medium text-white">
                    <ImagePlus className="h-4 w-4 text-cyan-400" />
                    {editing.consoleType ? `${editing.consoleType} Display Image` : 'Station / Console Image'}
                  </label>
                  <span className="text-[11px] text-slate-500">
                    {hasCustomImage ? 'Custom image active' : 'Using default category photo'}
                  </span>
                </div>

                <div className="relative h-36 w-full overflow-hidden rounded-lg border border-slate-800 bg-[#111821]">
                  <img
                    src={editingPreviewSrc}
                    alt={editing.name || editing.category}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0B0F14]/90 via-transparent to-transparent" />
                  <div className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between gap-2">
                    <p className="font-display text-sm font-semibold text-white truncate">
                      {editing.name || `New ${editing.consoleType || editing.category}`}
                    </p>
                    <span className="text-[11px] text-slate-300 shrink-0">
                      {editing.consoleType || editing.category}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingImage}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20 disabled:opacity-50"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingImage ? 'Compressing...' : 'Upload Photo'}
                  </button>

                  {hasCustomImage && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditing({ ...editing, imageUrl: '' });
                        setImageError(null);
                      }}
                      className="rounded-lg border border-slate-700 bg-[#111821] px-3 py-1.5 text-xs text-slate-300 hover:border-slate-500 hover:text-white"
                    >
                      Use Default Image
                    </button>
                  )}

                  <input
                    type="url"
                    value={editing.imageUrl?.startsWith('data:') ? '' : editing.imageUrl || ''}
                    onChange={(e) => {
                      setImageError(null);
                      setEditing({ ...editing, imageUrl: e.target.value });
                    }}
                    placeholder={
                      editing.imageUrl?.startsWith('data:')
                        ? 'Uploaded photo active (paste URL to replace)'
                        : 'Or paste image URL (https://...)'
                    }
                    className="flex-1 min-w-[200px] rounded-lg border border-slate-700 bg-[#111821] px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                {imageError && <p className="text-xs text-red-400">{imageError}</p>}
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">
                    {editing.consoleType || editing.category === 'Console'
                      ? 'Console / Booth Name'
                      : 'Station / Table Name'}
                  </label>
                  <input
                    type="text"
                    required
                    value={editing.name}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    placeholder={
                      editing.category === 'Console'
                        ? 'e.g., PS5 Lounge 02, Racing Wheel 01'
                        : 'e.g., Gaming PC 02, VR Pod 01'
                    }
                    className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">Category</label>
                  <select
                    value={editing.category}
                    onChange={(e) => {
                      const nextCat = e.target.value as StationCategory;
                      setEditing({
                        ...editing,
                        category: nextCat,
                        consoleType:
                          nextCat === 'Console'
                            ? editing.consoleType || availableConsoleTypes[0] || 'PS5'
                            : nextCat === 'VR'
                              ? editing.consoleType || 'VR'
                              : editing.consoleType,
                      });
                    }}
                    className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c === 'Console' ? 'Console (PS5 / PS4 / Racing Wheel / Custom)' : c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Console Type Chips inside Modal */}
              {showConsoleTypePicker && (
                <div className="space-y-2 rounded-lg border border-slate-800 bg-[#0B0F14] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-cyan-300">
                      Console / Hardware Name
                    </label>
                    <span className="text-[11px] text-slate-500">Pick one or type custom</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {availableConsoleTypes.map((ct) => {
                      const active = (editing.consoleType || '').toLowerCase() === ct.toLowerCase();
                      return (
                        <button
                          key={ct}
                          type="button"
                          onClick={() => setEditing({ ...editing, consoleType: ct })}
                          className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                            active
                              ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                              : 'border-slate-700 bg-[#111821] text-slate-300 hover:border-slate-500'
                          }`}
                        >
                          {ct}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    type="text"
                    value={editing.consoleType || ''}
                    onChange={(e) => setEditing({ ...editing, consoleType: e.target.value })}
                    placeholder="Or type custom console name (e.g., Xbox Series X, Nintendo Switch)"
                    maxLength={40}
                    className="w-full rounded-md border border-slate-700 bg-[#111821] px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">Hourly ({currencySymbol})</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={editing.hourlyRate}
                    onChange={(e) => setEditing({ ...editing, hourlyRate: Number(e.target.value) })}
                    className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">Peak/Hr ({currencySymbol})</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={editing.peakHourlyRate ?? 0}
                    onChange={(e) => setEditing({ ...editing, peakHourlyRate: Number(e.target.value) })}
                    className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">Per Frame ({currencySymbol})</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={editing.perFrameRate}
                    onChange={(e) => setEditing({ ...editing, perFrameRate: Number(e.target.value) })}
                    className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">Min Bill ({currencySymbol})</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={editing.minimumCharge}
                    onChange={(e) => setEditing({ ...editing, minimumCharge: Number(e.target.value) })}
                    className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">Billing Rounding</label>
                  <select
                    value={editing.rounding}
                    onChange={(e) => setEditing({ ...editing, rounding: e.target.value as BillingRounding })}
                    className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  >
                    {ROUNDINGS.map((r) => (
                      <option key={r.id} value={r.id}>{r.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">Availability</label>
                  <select
                    value={editing.status}
                    onChange={(e) => setEditing({ ...editing, status: e.target.value as StationStatus })}
                    className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  >
                    <option value="available">Available</option>
                    <option value="maintenance">Under Maintenance</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Description</label>
                <input
                  type="text"
                  value={editing.description}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                  placeholder={
                    editing.consoleType
                      ? 'Controllers, display size, installed games (FC25, Tekken, Forza)...'
                      : 'Table size, felt type, specs...'
                  }
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>

              {/* Dynamic Time Packages */}
              <div className="space-y-3 border-t border-slate-800 pt-4">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-white">Fixed Time Packages</p>
                  <button
                    type="button"
                    onClick={addPackage}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-1 text-xs text-emerald-400 hover:border-emerald-500"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Pack
                  </button>
                </div>

                {editing.packages.length === 0 ? (
                  <p className="text-xs text-slate-500">No fixed packages added.</p>
                ) : (
                  <div className="space-y-2">
                    {editing.packages.map((pkg) => (
                      <div key={pkg.id} className="grid grid-cols-12 gap-2 items-center">
                        <input
                          type="text"
                          value={pkg.label}
                          onChange={(e) => updatePackage(pkg.id, { label: e.target.value })}
                          placeholder="Label"
                          className="col-span-5 rounded border border-slate-700 bg-[#0B0F14] px-2.5 py-1.5 text-xs text-white"
                        />
                        <input
                          type="number"
                          min={5}
                          value={pkg.durationMinutes}
                          onChange={(e) => updatePackage(pkg.id, { durationMinutes: Number(e.target.value) })}
                          placeholder="Min"
                          className="col-span-3 font-mono-num rounded border border-slate-700 bg-[#0B0F14] px-2.5 py-1.5 text-xs text-white"
                        />
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={pkg.price}
                          onChange={(e) => updatePackage(pkg.id, { price: Number(e.target.value) })}
                          placeholder="Price"
                          className="col-span-3 font-mono-num rounded border border-slate-700 bg-[#0B0F14] px-2.5 py-1.5 text-xs text-white"
                        />
                        <button
                          type="button"
                          onClick={() => removePackage(pkg.id)}
                          className="col-span-1 flex justify-center text-slate-500 hover:text-red-400"
                          aria-label="Remove package"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-3 border-t border-slate-800 px-6 py-4">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-200 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={uploadingImage}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {editing.consoleType ? `Save ${editing.consoleType}` : 'Save Station'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
