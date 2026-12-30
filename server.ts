import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const DATA_DIR = path.resolve(__dirname, 'data');
const STATE_FILE = path.join(DATA_DIR, 'cafe-state.json');
const AUTH_FILE = path.join(DATA_DIR, 'admin-auth.json');

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours

interface StoredAdminAuth {
  loginId: string;
  passwordSalt: string;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function atomicWriteJson(filePath: string, data: unknown) {
  ensureDataDir();
  const tmpPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function readJsonFile<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function hashPassword(password: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getEnvAdminCredentials(): { loginId: string; password: string } | null {
  const envId = (process.env.ADMIN_LOGIN_ID || '').trim();
  const envPass = process.env.ADMIN_PASSWORD || '';
  if (envId && envPass) {
    return { loginId: envId, password: envPass };
  }
  return null;
}

function getStoredAuth(): StoredAdminAuth | null {
  return readJsonFile<StoredAdminAuth>(AUTH_FILE);
}

function isUsingEnvAuth(): boolean {
  return getEnvAdminCredentials() !== null;
}

function verifyCredentials(loginId: string, password: string): boolean {
  const envCreds = getEnvAdminCredentials();
  if (envCreds) {
    const idOk = safeEqualHex(loginId.trim(), envCreds.loginId);
    const passOk = safeEqualHex(password, envCreds.password);
    return idOk && passOk;
  }
  const stored = getStoredAuth();
  if (!stored) return false;
  const idOk = safeEqualHex(loginId.trim(), stored.loginId);
  const { hash } = hashPassword(password, stored.passwordSalt);
  const passOk = safeEqualHex(hash, stored.passwordHash);
  return idOk && passOk;
}

const revokedTokenIds = new Set<string>();

function createSessionToken(loginId: string): string {
  const jti = crypto.randomBytes(16).toString('hex');
  const exp = Date.now() + TOKEN_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ sub: loginId, jti, exp }), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): { sub: string; jti: string; exp: number } | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  if (!safeEqualHex(sig, expectedSig)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub: string;
      jti: string;
      exp: number;
    };
    if (!decoded || typeof decoded.exp !== 'number' || decoded.exp < Date.now()) return null;
    if (!decoded.jti || revokedTokenIds.has(decoded.jti)) return null;
    return decoded;
  } catch {
    return null;
  }
}

// Simple in-memory login rate limiter (per IP)
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
function checkLoginRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt < now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= 12) return false;
  entry.count += 1;
  return true;
}

function createInitialCafeState() {
  const now = Date.now();
  const isoNow = new Date(now).toISOString();
  const shiftDurationMs = 8 * 60 * 60 * 1000;
  const shiftId = `shift-${crypto.randomUUID().slice(0, 8)}`;

  const games = [
    {
      id: 'ps5-lounge-1',
      name: 'PS5 Booth 01',
      category: 'Console',
      consoleType: 'PS5',
      hourlyRate: 220,
      peakHourlyRate: 260,
      perFrameRate: 50,
      minimumCharge: 0,
      rounding: 'exact',
      packages: [
        { id: 'pkg-ps1-30', label: '30 Min Quick Play', durationMinutes: 30, price: 110 },
        { id: 'pkg-ps1-60', label: '1 Hour Lounge', durationMinutes: 60, price: 200 },
        { id: 'pkg-ps1-120', label: '2 Hour Squad', durationMinutes: 120, price: 380 },
      ],
      status: 'available',
      description: '65" 4K OLED booth with 2 DualSense controllers.',
      createdAt: isoNow,
    },
    {
      id: 'ps5-lounge-2',
      name: 'PS5 Booth 02',
      category: 'Console',
      consoleType: 'PS5',
      hourlyRate: 220,
      peakHourlyRate: 260,
      perFrameRate: 50,
      minimumCharge: 0,
      rounding: 'exact',
      packages: [
        { id: 'pkg-ps2-30', label: '30 Min Quick Play', durationMinutes: 30, price: 110 },
        { id: 'pkg-ps2-60', label: '1 Hour Lounge', durationMinutes: 60, price: 200 },
      ],
      status: 'available',
      description: 'Private sofa console booth with FC, Tekken, and GT7.',
      createdAt: isoNow,
    },
    {
      id: 'ps4-booth-1',
      name: 'PS4 Station 01',
      category: 'Console',
      consoleType: 'PS4',
      hourlyRate: 160,
      peakHourlyRate: 200,
      perFrameRate: 40,
      minimumCharge: 0,
      rounding: 'exact',
      packages: [
        { id: 'pkg-p4-30', label: '30 Min Match', durationMinutes: 30, price: 85 },
        { id: 'pkg-p4-60', label: '1 Hour Session', durationMinutes: 60, price: 150 },
      ],
      status: 'available',
      description: 'PS4 Pro with 2 DualShock controllers & Full HD screen.',
      createdAt: isoNow,
    },
    {
      id: 'vr-arena-1',
      name: 'VR Arena 01',
      category: 'VR',
      consoleType: 'VR',
      hourlyRate: 300,
      peakHourlyRate: 360,
      perFrameRate: 80,
      minimumCharge: 0,
      rounding: 'exact',
      packages: [
        { id: 'pkg-vr-30', label: '30 Min Experience', durationMinutes: 30, price: 160 },
        { id: 'pkg-vr-60', label: '1 Hour VR Pass', durationMinutes: 60, price: 280 },
      ],
      status: 'available',
      description: 'Immersive VR headset zone with motion controllers.',
      createdAt: isoNow,
    },
    {
      id: 'racing-wheel-1',
      name: 'Racing Wheel 01',
      category: 'Racing',
      consoleType: 'Racing Wheel',
      hourlyRate: 280,
      peakHourlyRate: 340,
      perFrameRate: 70,
      minimumCharge: 0,
      rounding: 'exact',
      packages: [
        { id: 'pkg-rw-30', label: '30 Min Sprint', durationMinutes: 30, price: 150 },
        { id: 'pkg-rw-60', label: '1 Hour Grand Prix', durationMinutes: 60, price: 260 },
      ],
      status: 'available',
      description: 'Force-feedback wheel, pedals & racing cockpit rig.',
      createdAt: isoNow,
    },
    {
      id: 'pc-arena-1',
      name: 'Gaming PC 01',
      category: 'PC',
      consoleType: '',
      hourlyRate: 100,
      peakHourlyRate: 130,
      perFrameRate: 30,
      minimumCharge: 0,
      rounding: 'exact',
      packages: [
        { id: 'pkg-pc1-60', label: '1 Hour Pass', durationMinutes: 60, price: 90 },
        { id: 'pkg-pc1-180', label: '3 Hour Grind', durationMinutes: 180, price: 240 },
      ],
      status: 'available',
      description: 'RTX 4070 rig with 240Hz monitor and mechanical keyboard.',
      createdAt: isoNow,
    },
  ];

  const foodItems = [
    {
      id: 'food-iced-coffee',
      name: 'Cold Brew Iced Coffee',
      category: 'Drinks',
      sku: 'DRK-001',
      price: 120,
      costPrice: 45,
      stock: 32,
      lowStockThreshold: 8,
      unit: 'glass',
      active: true,
    },
    {
      id: 'food-energy-drink',
      name: 'Energy Drink Can (250ml)',
      category: 'Drinks',
      sku: 'DRK-002',
      price: 130,
      costPrice: 95,
      stock: 24,
      lowStockThreshold: 6,
      unit: 'can',
      active: true,
    },
    {
      id: 'food-soda-lime',
      name: 'Fresh Lime Soda',
      category: 'Drinks',
      sku: 'DRK-003',
      price: 70,
      costPrice: 20,
      stock: 40,
      lowStockThreshold: 10,
      unit: 'glass',
      active: true,
    },
    {
      id: 'food-water',
      name: 'Mineral Water (500ml)',
      category: 'Drinks',
      sku: 'DRK-004',
      price: 25,
      costPrice: 11,
      stock: 60,
      lowStockThreshold: 12,
      unit: 'bottle',
      active: true,
    },
    {
      id: 'food-peri-fries',
      name: 'Peri-Peri Loaded Fries',
      category: 'Snacks',
      sku: 'SNK-001',
      price: 140,
      costPrice: 55,
      stock: 18,
      lowStockThreshold: 5,
      unit: 'plate',
      active: true,
    },
    {
      id: 'food-club-sandwich',
      name: 'Grilled Club Sandwich',
      category: 'Meals',
      sku: 'MLS-001',
      price: 170,
      costPrice: 70,
      stock: 15,
      lowStockThreshold: 4,
      unit: 'plate',
      active: true,
    },
    {
      id: 'food-nachos',
      name: 'Cheesy Jalapeno Nachos',
      category: 'Snacks',
      sku: 'SNK-002',
      price: 150,
      costPrice: 60,
      stock: 6,
      lowStockThreshold: 6,
      unit: 'bowl',
      active: true,
    },
    {
      id: 'food-combo-duo',
      name: 'Duo Snack + 2 Drinks Combo',
      category: 'Combos',
      sku: 'CMB-001',
      price: 290,
      costPrice: 120,
      stock: 20,
      lowStockThreshold: 5,
      unit: 'combo',
      active: true,
    },
  ];

  const activeShift = {
    id: shiftId,
    label: `Shift ${new Date(now).toLocaleDateString([], { month: 'short', day: 'numeric' })}`,
    startedAt: now,
    plannedEndAt: now + shiftDurationMs,
    openingFloat: 2000,
    expectedCash: 2000,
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

  const foodCategories = [
    {
      id: 'cat-drinks',
      name: 'Drinks',
      description: 'Cold brews, sodas, energy cans',
      imageUrl: '/src/assets/images/station_snack_bar_1798646255064.jpg',
      sortOrder: 1,
    },
    { id: 'cat-snacks', name: 'Snacks', description: 'Fries, nachos, quick bites', imageUrl: '', sortOrder: 2 },
    { id: 'cat-meals', name: 'Meals', description: 'Sandwiches, plates, hot food', imageUrl: '', sortOrder: 3 },
    { id: 'cat-desserts', name: 'Desserts', description: 'Sweet treats & shakes', imageUrl: '', sortOrder: 4 },
    { id: 'cat-combos', name: 'Combos', description: 'Group packs & player deals', imageUrl: '', sortOrder: 5 },
  ];

  const consoleTypes = ['PS5', 'PS4', 'VR', 'Racing Wheel'];

  return {
    games,
    consoleTypes,
    foodCategories,
    foodItems,
    inventoryLogs: [],
    activeSessions: [],
    customers: [],
    invoices: [],
    shifts: [],
    activeShift,
    settings: {
      cafeName: 'Next Level Gaming & Food Cafe',
      tagline: 'PS5 · PS4 · VR · Racing Wheel · Snack Bar',
      address: 'Main Arcade Floor, City Center',
      phone: '',
      taxId: '',
      currencySymbol: '₹',
      taxEnabled: false,
      taxPercent: 5,
      receiptPaperWidth: '80mm',
      receiptFooter: 'Thank you to all our valued customers for playing & dining with us! Visit again soon.',
      soundEnabled: true,
      timeUpPopupEnabled: true,
      preWarningMinutes: 2,
      shiftDurationMinutes: 480,
      shiftWarningMinutes: 2,
      defaultOpeningFloat: 2000,
    },
    nextInvoiceSeq: 1001,
    updatedAt: isoNow,
  };
}

function isSafeImageUrlServer(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2_000_000) return '';
  if (trimmed.startsWith('/assets/') || trimmed.startsWith('/src/assets/')) return trimmed;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return trimmed;
  } catch {
    return '';
  }
  return '';
}

function buildFallbackCategories(foodItems: Array<Record<string, unknown>>) {
  const defaults = [
    {
      id: 'cat-drinks',
      name: 'Drinks',
      description: 'Cold brews, sodas, energy cans',
      imageUrl: '/src/assets/images/station_snack_bar_1798646255064.jpg',
      sortOrder: 1,
    },
    { id: 'cat-snacks', name: 'Snacks', description: 'Fries, nachos, quick bites', imageUrl: '', sortOrder: 2 },
    { id: 'cat-meals', name: 'Meals', description: 'Sandwiches, plates, hot food', imageUrl: '', sortOrder: 3 },
    { id: 'cat-desserts', name: 'Desserts', description: 'Sweet treats & shakes', imageUrl: '', sortOrder: 4 },
    { id: 'cat-combos', name: 'Combos', description: 'Group packs & player deals', imageUrl: '', sortOrder: 5 },
  ];
  const seen = new Set(defaults.map((c) => c.name.toLowerCase()));
  let order = defaults.length + 1;
  for (const item of foodItems) {
    const cat = typeof item.category === 'string' ? item.category.trim() : '';
    if (cat && !seen.has(cat.toLowerCase())) {
      seen.add(cat.toLowerCase());
      defaults.push({
        id: `cat-${order}-${cat.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        name: cat,
        description: '',
        imageUrl: '',
        sortOrder: order++,
      });
    }
  }
  return defaults;
}

let cachedCafeState: Record<string, unknown> | null = null;

function getCafeState() {
  if (cachedCafeState) {
    return cachedCafeState;
  }
  const existing = readJsonFile<Record<string, unknown>>(STATE_FILE);
  if (existing && Array.isArray(existing.games) && Array.isArray(existing.foodItems)) {
    if (!Array.isArray(existing.foodCategories) || existing.foodCategories.length === 0) {
      existing.foodCategories = buildFallbackCategories(existing.foodItems as Array<Record<string, unknown>>);
    }
    if (!Array.isArray(existing.consoleTypes) || existing.consoleTypes.length === 0) {
      existing.consoleTypes = ['PS5', 'PS4', 'VR', 'Racing Wheel'];
    }
    const activeIds = new Set(
      Array.isArray(existing.activeSessions)
        ? existing.activeSessions
            .map((s) => (s && typeof s === 'object' ? String((s as Record<string, unknown>).stationId || '') : ''))
            .filter(Boolean)
        : [],
    );
    const cleanedGames = (existing.games as Array<Record<string, unknown>>).filter((g) => {
      const cat = String(g?.category || '');
      const id = String(g?.id || '');
      if (cat === 'Billiards' || cat === 'Snooker') {
        return activeIds.has(id);
      }
      return true;
    });
    if (cleanedGames.length !== (existing.games as Array<unknown>).length) {
      existing.games = cleanedGames;
      if (existing.settings && typeof existing.settings === 'object') {
        const s = existing.settings as Record<string, unknown>;
        if (typeof s.tagline === 'string' && /billiard/i.test(s.tagline)) {
          s.tagline = 'PS5 · PS4 · VR · Racing Wheel · Snack Bar';
        }
      }
      atomicWriteJson(STATE_FILE, existing);
    }
    cachedCafeState = existing;
    return existing;
  }
  const initial = createInitialCafeState();
  atomicWriteJson(STATE_FILE, initial);
  cachedCafeState = initial;
  return initial;
}

function sanitizeCafeState(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.games) || !Array.isArray(obj.foodItems) || !Array.isArray(obj.activeSessions)) {
    return null;
  }
  if (!Array.isArray(obj.invoices) || !Array.isArray(obj.customers) || !obj.settings || typeof obj.settings !== 'object') {
    return null;
  }
  // Cap array lengths to avoid unbounded writes
  if (obj.games.length > 200 || obj.foodItems.length > 500 || obj.activeSessions.length > 100) {
    return null;
  }

  const rawCategories = Array.isArray(obj.foodCategories) ? obj.foodCategories : [];
  const safeCategories = rawCategories
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object' && typeof (c as Record<string, unknown>).name === 'string'))
    .slice(0, 100)
    .map((c, idx) => ({
      id: typeof c.id === 'string' && c.id.trim() ? c.id.trim().slice(0, 80) : `cat-${idx + 1}`,
      name: String(c.name).trim().slice(0, 60),
      description: typeof c.description === 'string' ? c.description.trim().slice(0, 180) : '',
      imageUrl: isSafeImageUrlServer(c.imageUrl),
      sortOrder: typeof c.sortOrder === 'number' && Number.isFinite(c.sortOrder) ? c.sortOrder : idx + 1,
    }))
    .filter((c) => c.name.length > 0);

  const rawConsoleTypes = Array.isArray(obj.consoleTypes) ? obj.consoleTypes : [];
  const seenConsole = new Set<string>();
  const safeConsoleTypes: string[] = [];
  for (const rawName of rawConsoleTypes) {
    if (typeof rawName !== 'string') continue;
    const trimmed = rawName.trim().slice(0, 40);
    const key = trimmed.toLowerCase();
    if (trimmed && !seenConsole.has(key) && safeConsoleTypes.length < 50) {
      seenConsole.add(key);
      safeConsoleTypes.push(trimmed);
    }
  }
  const finalConsoleTypes =
    safeConsoleTypes.length > 0 ? safeConsoleTypes : ['PS5', 'PS4', 'VR', 'Racing Wheel'];

  const safeGames = obj.games.map((g) => {
    if (!g || typeof g !== 'object') return g;
    const station = g as Record<string, unknown>;
    return {
      ...station,
      consoleType: typeof station.consoleType === 'string' ? station.consoleType.trim().slice(0, 40) : '',
      imageUrl: isSafeImageUrlServer(station.imageUrl),
    };
  });

  const safeFoodItems = obj.foodItems.map((fi) => {
    if (!fi || typeof fi !== 'object') return fi;
    const item = fi as Record<string, unknown>;
    return {
      ...item,
      imageUrl: isSafeImageUrlServer(item.imageUrl),
    };
  });

  return {
    games: safeGames,
    consoleTypes: finalConsoleTypes,
    foodCategories: safeCategories.length > 0
      ? safeCategories
      : buildFallbackCategories(safeFoodItems as Array<Record<string, unknown>>),
    foodItems: safeFoodItems,
    inventoryLogs: Array.isArray(obj.inventoryLogs) ? obj.inventoryLogs.slice(0, 1000) : [],
    activeSessions: obj.activeSessions,
    customers: obj.customers,
    invoices: obj.invoices,
    shifts: Array.isArray(obj.shifts) ? obj.shifts : [],
    activeShift: obj.activeShift ?? null,
    settings: obj.settings,
    nextInvoiceSeq: typeof obj.nextInvoiceSeq === 'number' && Number.isFinite(obj.nextInvoiceSeq)
      ? Math.max(1, Math.floor(obj.nextInvoiceSeq))
      : 1001,
    updatedAt: new Date().toISOString(),
  };
}

function requireAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = header.slice(7).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired session' });
    return;
  }
  (req as express.Request & { admin?: { loginId: string; jti: string } }).admin = {
    loginId: payload.sub,
    jti: payload.jti,
  };
  next();
}

async function startServer() {
  ensureDataDir();
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, uptimeSec: Math.floor(process.uptime()) });
  });

  // Public auth status check
  app.get('/api/auth/status', (_req, res) => {
    const envConfigured = isUsingEnvAuth();
    const stored = getStoredAuth();
    res.json({
      envConfigured,
      needsSetup: !envConfigured && !stored,
    });
  });

  // One-time first-run admin account setup (locked once claimed or when env secrets are set)
  app.post('/api/auth/setup', (req, res) => {
    if (isUsingEnvAuth()) {
      res.status(409).json({ error: 'Admin credentials are managed via environment secrets.' });
      return;
    }
    if (getStoredAuth()) {
      res.status(409).json({ error: 'Admin account is already configured.' });
      return;
    }
    const loginId = typeof req.body?.loginId === 'string' ? req.body.loginId.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (loginId.length < 3 || loginId.length > 48) {
      res.status(400).json({ error: 'Admin ID must be between 3 and 48 characters.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }
    const { salt, hash } = hashPassword(password);
    const now = new Date().toISOString();
    const record: StoredAdminAuth = {
      loginId,
      passwordSalt: salt,
      passwordHash: hash,
      createdAt: now,
      updatedAt: now,
    };
    atomicWriteJson(AUTH_FILE, record);
    const token = createSessionToken(loginId);
    res.status(201).json({ token, loginId, envConfigured: false });
  });

  // Admin login
  app.post('/api/auth/login', (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkLoginRateLimit(ip)) {
      res.status(429).json({ error: 'Too many login attempts. Please wait a minute.' });
      return;
    }
    const envConfigured = isUsingEnvAuth();
    const stored = getStoredAuth();
    if (!envConfigured && !stored) {
      res.status(400).json({ error: 'Please complete first-run admin setup first.' });
      return;
    }
    const loginId = typeof req.body?.loginId === 'string' ? req.body.loginId.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!loginId || !password || !verifyCredentials(loginId, password)) {
      res.status(401).json({ error: 'Invalid Admin ID or Password.' });
      return;
    }
    const token = createSessionToken(loginId);
    res.json({ token, loginId, envConfigured });
  });

  app.get('/api/auth/me', requireAuth, (req, res) => {
    const admin = (req as express.Request & { admin?: { loginId: string } }).admin;
    res.json({ loginId: admin?.loginId, envConfigured: isUsingEnvAuth() });
  });

  app.post('/api/auth/logout', requireAuth, (req, res) => {
    const admin = (req as express.Request & { admin?: { jti: string } }).admin;
    if (admin?.jti) revokedTokenIds.add(admin.jti);
    res.json({ ok: true });
  });

  app.post('/api/auth/change-credentials', requireAuth, (req, res) => {
    if (isUsingEnvAuth()) {
      res.status(403).json({
        error: 'Credentials are controlled by environment secrets (ADMIN_LOGIN_ID / ADMIN_PASSWORD). Update them in Settings -> Secrets.',
      });
      return;
    }
    const stored = getStoredAuth();
    if (!stored) {
      res.status(400).json({ error: 'Admin account not initialized.' });
      return;
    }
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newLoginId = typeof req.body?.newLoginId === 'string' ? req.body.newLoginId.trim() : stored.loginId;
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (!verifyCredentials(stored.loginId, currentPassword)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    if (newLoginId.length < 3 || newLoginId.length > 48) {
      res.status(400).json({ error: 'Admin ID must be 3 to 48 characters.' });
      return;
    }
    const passwordToSave = newPassword || currentPassword;
    if (passwordToSave.length < 6 || passwordToSave.length > 128) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }
    const { salt, hash } = hashPassword(passwordToSave);
    const updated: StoredAdminAuth = {
      loginId: newLoginId,
      passwordSalt: salt,
      passwordHash: hash,
      createdAt: stored.createdAt,
      updatedAt: new Date().toISOString(),
    };
    atomicWriteJson(AUTH_FILE, updated);
    const token = createSessionToken(newLoginId);
    res.json({ ok: true, loginId: newLoginId, token });
  });

  // Protected POS state endpoints
  app.get('/api/state', requireAuth, (_req, res) => {
    res.json(getCafeState());
  });

  app.put('/api/state', requireAuth, (req, res) => {
    const clean = sanitizeCafeState(req.body);
    if (!clean) {
      res.status(400).json({ error: 'Invalid cafe state payload.' });
      return;
    }
    atomicWriteJson(STATE_FILE, clean);
    cachedCafeState = clean;
    res.json({ ok: true, updatedAt: clean.updatedAt });
  });

  app.post('/api/state/clear-test-data', requireAuth, (_req, res) => {
    const current = getCafeState();
    const rawSettings =
      current.settings && typeof current.settings === 'object'
        ? { ...(current.settings as Record<string, unknown>) }
        : {};
    if (typeof rawSettings.tagline === 'string' && /billiard/i.test(rawSettings.tagline)) {
      rawSettings.tagline = 'PS5 · PS4 · VR · Racing Wheel · Snack Bar';
    }
    const cleared: Record<string, unknown> = {
      ...current,
      activeSessions: [],
      customers: [],
      invoices: [],
      shifts: [],
      activeShift: null,
      inventoryLogs: [],
      nextInvoiceSeq: 1001,
      settings: rawSettings,
      updatedAt: new Date().toISOString(),
    };
    atomicWriteJson(STATE_FILE, cleared);
    cachedCafeState = cleared;
    res.json(cleared);
  });

  app.post('/api/state/reset-sample', requireAuth, (_req, res) => {
    const fresh = createInitialCafeState();
    atomicWriteJson(STATE_FILE, fresh);
    cachedCafeState = fresh;
    res.json(fresh);
  });

  // Serve generated images cleanly with browser caching
  const srcAssetsDir = path.resolve(__dirname, 'src/assets');
  if (fs.existsSync(srcAssetsDir)) {
    app.use('/src/assets', express.static(srcAssetsDir, { maxAge: '7d' }));
  }

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        maxAge: '7d',
        index: false,
      }),
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Next Level Gaming & Food Cafe server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
