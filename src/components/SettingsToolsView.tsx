import React, { useMemo, useRef, useState } from 'react';
import {
  Calculator,
  Database,
  Download,
  Lock,
  Save,
  Settings,
  Shuffle,
  TrendingUp,
  Trophy,
  Upload,
  Volume2,
  Wallet,
} from 'lucide-react';
import type { CafeSettings, CafeState } from '../types.ts';
import { api, setAuthToken } from '../lib/api.ts';
import { computeShiftStats, formatMoney, roundMoney } from '../lib/calc.ts';
import { playTimeUpChime, playWarningChime } from '../lib/sound.ts';

interface SettingsToolsViewProps {
  state: CafeState;
  loginId: string;
  envConfigured: boolean;
  onUpdateSettings: (next: CafeSettings) => void;
  onImportState: (next: CafeState) => void;
  onClearTestData: () => void;
  onResetSample: () => void;
  onCredentialUpdated: (newLoginId: string) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

type SettingsTab = 'general' | 'alerts' | 'tools' | 'data' | 'security';

interface BracketMatch {
  p1: string;
  p2: string;
  winner?: string;
}

export function SettingsToolsView({
  state,
  loginId,
  envConfigured,
  onUpdateSettings,
  onImportState,
  onClearTestData,
  onResetSample,
  onCredentialUpdated,
  onNotify,
}: SettingsToolsViewProps) {
  const [tab, setTab] = useState<SettingsTab>('general');
  const [draft, setDraft] = useState<CafeSettings>({ ...state.settings });
  const [confirmClear, setConfirmClear] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const cur = draft.currencySymbol;

  // Tool 1: Split Bill Calculator
  const [splitTotal, setSplitTotal] = useState('640');
  const [splitPlayers, setSplitPlayers] = useState('4');
  const [splitDiscountPct, setSplitDiscountPct] = useState('0');
  const [splitTip, setSplitTip] = useState('0');

  // Tool 2: Cash Drawer Counter
  const DENOMS = [500, 200, 100, 50, 20, 10, 5, 1];
  const [denomCounts, setDenomCounts] = useState<Record<number, number>>({});

  // Tool 3: Tournament Bracket Generator
  const [playerInput, setPlayerInput] = useState('Rohan\nAarav\nVikram\nKabir\nDev\nKaran\nNeel\nSameer');
  const [bracketRounds, setBracketRounds] = useState<BracketMatch[][]>([]);

  // Tool 4: Revenue Estimator
  const [estTables, setEstTables] = useState('6');
  const [estRate, setEstRate] = useState('220');
  const [estHours, setEstHours] = useState('7');
  const [estSnackPerCust, setEstSnackPerCust] = useState('90');

  // Security credentials
  const [currentPassword, setCurrentPassword] = useState('');
  const [newLoginId, setNewLoginId] = useState(loginId);
  const [newPassword, setNewPassword] = useState('');
  const [savingCreds, setSavingCreds] = useState(false);

  const expectedShiftCash = useMemo(() => {
    if (!state.activeShift) return 0;
    return computeShiftStats(state.activeShift, state.invoices).expectedCash;
  }, [state.activeShift, state.invoices]);

  const countedDrawerTotal = useMemo(
    () => DENOMS.reduce((sum, d) => sum + d * (denomCounts[d] || 0), 0),
    [denomCounts],
  );

  const splitCalc = useMemo(() => {
    const base = Math.max(0, Number(splitTotal) || 0);
    const disc = base * (Math.min(100, Math.max(0, Number(splitDiscountPct) || 0)) / 100);
    const tip = Math.max(0, Number(splitTip) || 0);
    const net = roundMoney(base - disc + tip);
    const players = Math.max(1, Math.round(Number(splitPlayers) || 1));
    return { net, perPlayer: roundMoney(net / players), disc: roundMoney(disc) };
  }, [splitTotal, splitPlayers, splitDiscountPct, splitTip]);

  const forecast = useMemo(() => {
    const t = Math.max(0, Number(estTables) || 0);
    const r = Math.max(0, Number(estRate) || 0);
    const h = Math.max(0, Number(estHours) || 0);
    const s = Math.max(0, Number(estSnackPerCust) || 0);
    const dailyGaming = t * r * h;
    const dailyFood = t * h * s;
    const dailyTotal = dailyGaming + dailyFood;
    return { dailyGaming, dailyFood, dailyTotal, monthlyTotal: dailyTotal * 30 };
  }, [estTables, estRate, estHours, estSnackPerCust]);

  function generateBracket() {
    const names = playerInput
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    if (names.length < 2) {
      onNotify('Enter at least 2 players to create a bracket.', 'error');
      return;
    }
    const shuffled = [...names].sort(() => Math.random() - 0.5);
    let size = 2;
    while (size < shuffled.length) size *= 2;
    while (shuffled.length < size) shuffled.push('BYE');

    const round1: BracketMatch[] = [];
    for (let i = 0; i < shuffled.length; i += 2) {
      const p1 = shuffled[i];
      const p2 = shuffled[i + 1];
      round1.push({
        p1,
        p2,
        winner: p2 === 'BYE' ? p1 : p1 === 'BYE' ? p2 : undefined,
      });
    }
    const rounds: BracketMatch[][] = [round1];
    let count = round1.length / 2;
    while (count >= 1) {
      rounds.push(Array.from({ length: count }, () => ({ p1: 'TBD', p2: 'TBD' })));
      count /= 2;
    }
    // Propagate BYE winners into round 2
    if (rounds.length > 1) {
      for (let i = 0; i < round1.length; i++) {
        if (round1[i].winner) {
          const nextMatch = rounds[1][Math.floor(i / 2)];
          if (i % 2 === 0) nextMatch.p1 = round1[i].winner!;
          else nextMatch.p2 = round1[i].winner!;
        }
      }
    }
    setBracketRounds(rounds);
  }

  function pickWinner(roundIdx: number, matchIdx: number, winner: string) {
    if (!winner || winner === 'TBD' || winner === 'BYE') return;
    setBracketRounds((prev) => {
      const copy = prev.map((r) => r.map((m) => ({ ...m })));
      copy[roundIdx][matchIdx].winner = winner;
      if (roundIdx + 1 < copy.length) {
        const nextMatch = copy[roundIdx + 1][Math.floor(matchIdx / 2)];
        if (matchIdx % 2 === 0) nextMatch.p1 = winner;
        else nextMatch.p2 = winner;
      }
      return copy;
    });
  }

  function saveSettings() {
    onUpdateSettings({
      ...draft,
      cafeName: draft.cafeName.trim() || 'Next Level Gaming & Food Cafe',
      taxPercent: Math.max(0, Math.min(50, Number(draft.taxPercent) || 0)),
      preWarningMinutes: Math.max(1, Math.min(30, Math.round(Number(draft.preWarningMinutes) || 2))),
      shiftDurationMinutes: Math.max(15, Math.min(1440, Math.round(Number(draft.shiftDurationMinutes) || 480))),
      shiftWarningMinutes: Math.max(1, Math.min(30, Math.round(Number(draft.shiftWarningMinutes) || 2))),
      defaultOpeningFloat: Math.max(0, Number(draft.defaultOpeningFloat) || 0),
    });
    onNotify('Settings saved.');
  }

  function exportJsonBackup() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `next-level-cafe-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Full JSON backup downloaded.');
  }

  function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as CafeState;
        if (!Array.isArray(parsed.games) || !Array.isArray(parsed.foodItems) || !parsed.settings) {
          onNotify('Invalid backup JSON file.', 'error');
          return;
        }
        onImportState(parsed);
        setDraft({ ...parsed.settings });
        onNotify('Backup restored successfully.');
      } catch {
        onNotify('Could not parse backup file.', 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  }

  async function handleSaveCredentials(e: React.FormEvent) {
    e.preventDefault();
    setSavingCreds(true);
    try {
      const res = await api.changeCredentials(currentPassword, newLoginId.trim(), newPassword);
      setAuthToken(res.token);
      onCredentialUpdated(res.loginId);
      setCurrentPassword('');
      setNewPassword('');
      onNotify('Admin credentials updated securely.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update credentials.', 'error');
    } finally {
      setSavingCreds(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-white">Settings & Cafe Tools</h2>
          <p className="text-xs text-slate-400">
            Configure receipts, timers, shift alerts, cash calculators, brackets, backups, and security
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#111821] p-1 border border-slate-800">
          {[
            { id: 'general' as const, label: 'Cafe & Receipt', icon: Settings },
            { id: 'alerts' as const, label: 'Alerts & Sound', icon: Volume2 },
            { id: 'tools' as const, label: 'Extra Tools', icon: Calculator },
            { id: 'data' as const, label: 'Backup & Data', icon: Database },
            { id: 'security' as const, label: 'Admin Security', icon: Lock },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  tab === t.id ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {tab === 'general' && (
        <div className="max-w-3xl rounded-xl border border-slate-800 bg-[#111821] p-6 space-y-5">
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs text-slate-400 mb-1.5">Cafe Display Name</label>
              <input
                type="text"
                value={draft.cafeName}
                onChange={(e) => setDraft({ ...draft, cafeName: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Receipt Tagline</label>
              <input
                type="text"
                value={draft.tagline}
                onChange={(e) => setDraft({ ...draft, tagline: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Cafe Phone</label>
              <input
                type="text"
                value={draft.phone}
                onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                placeholder="+91 ..."
                className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs text-slate-400 mb-1.5">Address</label>
              <input
                type="text"
                value={draft.address}
                onChange={(e) => setDraft({ ...draft, address: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Currency Symbol</label>
              <input
                type="text"
                maxLength={4}
                value={draft.currencySymbol}
                onChange={(e) => setDraft({ ...draft, currencySymbol: e.target.value || '₹' })}
                className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Thermal Paper Width</label>
              <select
                value={draft.receiptPaperWidth}
                onChange={(e) => setDraft({ ...draft, receiptPaperWidth: e.target.value as '80mm' | '58mm' })}
                className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              >
                <option value="80mm">80mm Standard Thermal</option>
                <option value="58mm">58mm Compact Thermal</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Tax / GST ID (Optional)</label>
              <input
                type="text"
                value={draft.taxId}
                onChange={(e) => setDraft({ ...draft, taxId: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="flex items-end gap-3">
              <label className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer pb-2">
                <input
                  type="checkbox"
                  checked={draft.taxEnabled}
                  onChange={(e) => setDraft({ ...draft, taxEnabled: e.target.checked })}
                  className="h-4 w-4 accent-emerald-500 rounded"
                />
                Default Tax
              </label>
              <input
                type="number"
                min={0}
                max={50}
                step="0.5"
                value={draft.taxPercent}
                onChange={(e) => setDraft({ ...draft, taxPercent: Number(e.target.value) })}
                className="font-mono-num w-24 rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
              <span className="pb-2 text-xs text-slate-400">%</span>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs text-slate-400 mb-1.5">Receipt Footer Note</label>
              <input
                type="text"
                value={draft.receiptFooter}
                onChange={(e) => setDraft({ ...draft, receiptFooter: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>
          <div className="pt-2">
            <button
              type="button"
              onClick={saveSettings}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500"
            >
              <Save className="h-4 w-4" />
              Save Cafe Settings
            </button>
          </div>
        </div>
      )}

      {tab === 'alerts' && (
        <div className="max-w-2xl rounded-xl border border-slate-800 bg-[#111821] p-6 space-y-5">
          <div className="space-y-3">
            <label className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#0B0F14] px-4 py-3 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-white">Audio Alert Chimes</p>
                <p className="text-xs text-slate-400">Play sound when player time finishes or shift nears end</p>
              </div>
              <input
                type="checkbox"
                checked={draft.soundEnabled}
                onChange={(e) => setDraft({ ...draft, soundEnabled: e.target.checked })}
                className="h-4 w-4 accent-emerald-500 rounded"
              />
            </label>
            <label className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#0B0F14] px-4 py-3 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-white">Automatic Player Time-Up Popup</p>
                <p className="text-xs text-slate-400">Show full-screen alert modal as soon as timer hits 00:00:00</p>
              </div>
              <input
                type="checkbox"
                checked={draft.timeUpPopupEnabled}
                onChange={(e) => setDraft({ ...draft, timeUpPopupEnabled: e.target.checked })}
                className="h-4 w-4 accent-emerald-500 rounded"
              />
            </label>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Player Pre-Warning (minutes)</label>
              <input
                type="number"
                min={1}
                max={30}
                value={draft.preWarningMinutes}
                onChange={(e) => setDraft({ ...draft, preWarningMinutes: Number(e.target.value) })}
                className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Shift End Popup Warning (minutes)</label>
              <input
                type="number"
                min={1}
                max={30}
                value={draft.shiftWarningMinutes}
                onChange={(e) => setDraft({ ...draft, shiftWarningMinutes: Number(e.target.value) })}
                className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Default Shift Length (minutes)</label>
              <input
                type="number"
                min={15}
                max={1440}
                value={draft.shiftDurationMinutes}
                onChange={(e) => setDraft({ ...draft, shiftDurationMinutes: Number(e.target.value) })}
                className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Default Opening Cash Float ({cur})</label>
              <input
                type="number"
                min={0}
                value={draft.defaultOpeningFloat}
                onChange={(e) => setDraft({ ...draft, defaultOpeningFloat: Number(e.target.value) })}
                className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={saveSettings}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500"
            >
              <Save className="h-4 w-4" />
              Save Alert Preferences
            </button>
            <button
              type="button"
              onClick={() => playTimeUpChime()}
              className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200 hover:bg-slate-800"
            >
              Test Time-Up Sound
            </button>
            <button
              type="button"
              onClick={() => playWarningChime()}
              className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200 hover:bg-slate-800"
            >
              Test Shift Warning
            </button>
          </div>
        </div>
      )}

      {tab === 'tools' && (
        <div className="grid xl:grid-cols-2 gap-6">
          {/* Split Bill Calculator */}
          <section className="rounded-xl border border-slate-800 bg-[#111821] p-5 space-y-4">
            <h3 className="font-display text-base font-semibold text-white flex items-center gap-2">
              <Calculator className="h-4 w-4 text-emerald-400" />
              Split Bill Calculator
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Bill ({cur})</label>
                <input
                  type="number"
                  value={splitTotal}
                  onChange={(e) => setSplitTotal(e.target.value)}
                  className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-2.5 py-1.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Players</label>
                <input
                  type="number"
                  min={1}
                  value={splitPlayers}
                  onChange={(e) => setSplitPlayers(e.target.value)}
                  className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-2.5 py-1.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Disc (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={splitDiscountPct}
                  onChange={(e) => setSplitDiscountPct(e.target.value)}
                  className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-2.5 py-1.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Tip ({cur})</label>
                <input
                  type="number"
                  min={0}
                  value={splitTip}
                  onChange={(e) => setSplitTip(e.target.value)}
                  className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-2.5 py-1.5 text-sm text-white"
                />
              </div>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#0B0F14] px-4 py-3">
              <div className="text-xs text-slate-400">
                Adjusted Total: <span className="font-mono-num text-white">{formatMoney(splitCalc.net, cur)}</span>
              </div>
              <div className="text-right">
                <p className="text-[11px] text-slate-400">Each Player Pays</p>
                <p className="font-mono-num text-xl font-semibold text-emerald-400">
                  {formatMoney(splitCalc.perPlayer, cur)}
                </p>
              </div>
            </div>
          </section>

          {/* Revenue & Profit Forecaster */}
          <section className="rounded-xl border border-slate-800 bg-[#111821] p-5 space-y-4">
            <h3 className="font-display text-base font-semibold text-white flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-emerald-400" />
              Cafe Revenue Estimator
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Tables</label>
                <input
                  type="number"
                  value={estTables}
                  onChange={(e) => setEstTables(e.target.value)}
                  className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-2.5 py-1.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Avg Rate/hr</label>
                <input
                  type="number"
                  value={estRate}
                  onChange={(e) => setEstRate(e.target.value)}
                  className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-2.5 py-1.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Hrs/Day Each</label>
                <input
                  type="number"
                  value={estHours}
                  onChange={(e) => setEstHours(e.target.value)}
                  className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-2.5 py-1.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Food/hr ({cur})</label>
                <input
                  type="number"
                  value={estSnackPerCust}
                  onChange={(e) => setEstSnackPerCust(e.target.value)}
                  className="font-mono-num w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-2.5 py-1.5 text-sm text-white"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-800 bg-[#0B0F14] px-4 py-3">
              <div>
                <p className="text-[11px] text-slate-400">Est. Daily Revenue</p>
                <p className="font-mono-num text-lg font-semibold text-white">
                  {formatMoney(forecast.dailyTotal, cur)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[11px] text-slate-400">Est. Monthly (30d)</p>
                <p className="font-mono-num text-lg font-semibold text-emerald-400">
                  {formatMoney(forecast.monthlyTotal, cur)}
                </p>
              </div>
            </div>
          </section>

          {/* Cash Drawer Counter */}
          <section className="rounded-xl border border-slate-800 bg-[#111821] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-white flex items-center gap-2">
                <Wallet className="h-4 w-4 text-emerald-400" />
                Cash Drawer Counter
              </h3>
              <button
                type="button"
                onClick={() => setDenomCounts({})}
                className="text-xs text-slate-400 hover:text-white"
              >
                Reset
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {DENOMS.map((d) => (
                <div key={d} className="rounded-lg border border-slate-800 bg-[#0B0F14] p-2.5">
                  <label className="block font-mono-num text-[11px] text-slate-400 mb-1">
                    {cur}{d} ×
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={denomCounts[d] ?? ''}
                    placeholder="0"
                    onChange={(e) =>
                      setDenomCounts((prev) => ({ ...prev, [d]: Math.max(0, Math.round(Number(e.target.value) || 0)) }))
                    }
                    className="font-mono-num w-full bg-transparent text-sm text-white focus:outline-none"
                  />
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0B0F14] px-4 py-3 text-xs">
              <span>
                Expected Shift Cash:{' '}
                <span className="font-mono-num text-slate-200">{formatMoney(expectedShiftCash, cur)}</span>
              </span>
              <span>
                Counted:{' '}
                <span className="font-mono-num text-emerald-400 font-semibold text-sm">
                  {formatMoney(countedDrawerTotal, cur)}
                </span>
              </span>
              <span>
                Diff:{' '}
                <span
                  className={`font-mono-num font-semibold ${
                    countedDrawerTotal - expectedShiftCash === 0 ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {formatMoney(countedDrawerTotal - expectedShiftCash, cur)}
                </span>
              </span>
            </div>
          </section>

          {/* Tournament Bracket Generator */}
          <section className="rounded-xl border border-slate-800 bg-[#111821] p-5 space-y-4">
            <h3 className="font-display text-base font-semibold text-white flex items-center gap-2">
              <Trophy className="h-4 w-4 text-emerald-400" />
              Tournament Bracket Generator
            </h3>
            <div className="flex gap-3">
              <textarea
                rows={4}
                value={playerInput}
                onChange={(e) => setPlayerInput(e.target.value)}
                placeholder="One player per line..."
                className="flex-1 rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={generateBracket}
                className="self-start inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 whitespace-nowrap"
              >
                <Shuffle className="h-3.5 w-3.5" />
                Shuffle Draw
              </button>
            </div>

            {bracketRounds.length > 0 && (
              <div className="flex gap-4 overflow-x-auto pb-2 pt-1">
                {bracketRounds.map((round, rIdx) => (
                  <div key={rIdx} className="min-w-[140px] space-y-2.5">
                    <p className="text-[11px] font-medium text-slate-400">
                      {rIdx === bracketRounds.length - 1 ? 'Final' : `Round ${rIdx + 1}`}
                    </p>
                    {round.map((m, mIdx) => (
                      <div key={mIdx} className="rounded-lg border border-slate-800 bg-[#0B0F14] overflow-hidden text-xs">
                        <button
                          type="button"
                          onClick={() => pickWinner(rIdx, mIdx, m.p1)}
                          className={`w-full text-left px-2.5 py-1.5 border-b border-slate-800 truncate ${
                            m.winner === m.p1 ? 'bg-emerald-500/20 text-emerald-300 font-semibold' : 'text-slate-200 hover:bg-slate-800'
                          }`}
                        >
                          {m.p1}
                        </button>
                        <button
                          type="button"
                          onClick={() => pickWinner(rIdx, mIdx, m.p2)}
                          className={`w-full text-left px-2.5 py-1.5 truncate ${
                            m.winner === m.p2 ? 'bg-emerald-500/20 text-emerald-300 font-semibold' : 'text-slate-200 hover:bg-slate-800'
                          }`}
                        >
                          {m.p2}
                        </button>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'data' && (
        <div className="max-w-2xl rounded-xl border border-slate-800 bg-[#111821] p-6 space-y-5">
          <div className="space-y-3">
            <h3 className="font-display text-base font-semibold text-white">Backup & Restore</h3>
            <p className="text-xs text-slate-400">
              All cafe data is stored continuously on your server. Download JSON snapshots anytime for safekeeping.
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={exportJsonBackup}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                <Download className="h-4 w-4" />
                Export JSON Backup
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
              >
                <Upload className="h-4 w-4" />
                Import JSON Backup
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json"
                onChange={handleImportFile}
                className="hidden"
              />
            </div>
          </div>

          <div className="border-t border-slate-800 pt-5 space-y-3">
            <h3 className="font-display text-sm font-semibold text-white">Clear Test Bills & Activity</h3>
            <p className="text-xs text-slate-400">
              Removes all bills, customers, shifts, active sessions, and stock logs and restarts bill numbers at #1001. Keeps all your stations, console types, food categories, menu items, and custom images.
            </p>
            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/20"
              >
                Clear Test Data & Start Fresh
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
                <span className="text-xs text-amber-200 mr-1">Clear all bills, customers, shifts & logs now?</span>
                <button
                  type="button"
                  onClick={() => {
                    onClearTestData();
                    setConfirmClear(false);
                  }}
                  className="rounded-md bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                >
                  Yes, Start Fresh
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>

          <div className="border-t border-slate-800 pt-5 space-y-3">
            <h3 className="font-display text-sm font-semibold text-white">Reset Cafe Starter Setup</h3>
            <p className="text-xs text-slate-400">
              Reloads default PS5, PS4, VR, Racing Wheel, PC booths, and sample snack bar items. This clears current invoices and sessions.
            </p>
            <button
              type="button"
              onClick={onResetSample}
              className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/20"
            >
              Reset to Default Setup
            </button>
          </div>
        </div>
      )}

      {tab === 'security' && (
        <div className="max-w-lg rounded-xl border border-slate-800 bg-[#111821] p-6 space-y-5">
          <div>
            <h3 className="font-display text-base font-semibold text-white">Admin Credentials</h3>
            <p className="mt-1 text-xs text-slate-400">
              Signed in as <span className="font-mono-num text-emerald-400">{loginId}</span>
            </p>
          </div>

          {envConfigured ? (
            <div className="rounded-lg border border-slate-700 bg-[#0B0F14] p-4 text-xs text-slate-300 leading-relaxed">
              Your Admin ID and password are managed via server environment secrets (
              <span className="font-mono-num text-white">ADMIN_LOGIN_ID</span> and{' '}
              <span className="font-mono-num text-white">ADMIN_PASSWORD</span>). Update them in Settings → Secrets and restart to change credentials.
            </div>
          ) : (
            <form onSubmit={handleSaveCredentials} className="space-y-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Current Password</label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">New Admin Login ID</label>
                <input
                  type="text"
                  required
                  value={newLoginId}
                  onChange={(e) => setNewLoginId(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">New Password (leave blank to keep current)</label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min 6 characters"
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={savingCreds}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {savingCreds ? 'Updating...' : 'Update Admin Login'}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
