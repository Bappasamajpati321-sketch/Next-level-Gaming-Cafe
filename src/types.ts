export type NavTab =
  | 'dashboard'
  | 'new-customer'
  | 'games'
  | 'inventory'
  | 'invoices'
  | 'customers'
  | 'shifts'
  | 'settings';

export type StationCategory = 'Console' | 'VR' | 'Racing' | 'PC' | 'Table Games' | 'Other';
export type StationStatus = 'available' | 'maintenance';
export type PricingMode = 'hourly' | 'package' | 'per_frame' | 'open';
export type BillingRounding = 'exact' | '1min' | '5min' | '15min' | '30min';
export type PaymentMethod = 'cash' | 'upi' | 'card' | 'split';

export interface GamePackage {
  id: string;
  label: string;
  durationMinutes: number;
  price: number;
}

export interface GameStation {
  id: string;
  name: string;
  category: StationCategory;
  consoleType?: string;
  hourlyRate: number;
  peakHourlyRate?: number;
  perFrameRate: number;
  minimumCharge: number;
  rounding: BillingRounding;
  packages: GamePackage[];
  status: StationStatus;
  description: string;
  imageUrl?: string;
  createdAt: string;
}

export type FoodCategory = string;

export interface FoodCategoryDef {
  id: string;
  name: string;
  description?: string;
  imageUrl?: string;
  sortOrder: number;
}

export interface FoodItem {
  id: string;
  name: string;
  category: FoodCategory;
  sku: string;
  price: number;
  costPrice: number;
  stock: number;
  lowStockThreshold: number;
  unit: string;
  imageUrl?: string;
  active: boolean;
}

export interface InventoryLog {
  id: string;
  itemId: string;
  itemName: string;
  change: number;
  previousStock: number;
  newStock: number;
  reason: 'sale' | 'restock' | 'adjustment' | 'refund' | 'session_remove';
  note?: string;
  timestamp: string;
}

export interface OrderItem {
  itemId: string;
  name: string;
  category: FoodCategory;
  unitPrice: number;
  costPrice: number;
  quantity: number;
}

export interface ActiveSession {
  id: string;
  stationId: string;
  stationName: string;
  stationCategory: StationCategory;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  pricingMode: PricingMode;
  rateSnapshot: {
    hourlyRate: number;
    perFrameRate: number;
    minimumCharge: number;
    rounding: BillingRounding;
    packageLabel?: string;
    packagePrice?: number;
    packageMinutes?: number;
  };
  startTime: number; // epoch ms
  plannedDurationMinutes: number | null; // null = open timer
  framesCount: number;
  isPaused: boolean;
  pausedAt: number | null;
  totalPausedMs: number;
  overtimeMode: boolean;
  warningShown: boolean;
  timeUpShown: boolean;
  foodOrders: OrderItem[];
  notes: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email?: string;
  notes: string;
  visits: number;
  totalSpent: number;
  lastVisitAt: string;
  createdAt: string;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  type: 'session' | 'food_only';
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  stationName?: string;
  stationCategory?: StationCategory;
  pricingMode?: PricingMode;
  startedAt?: string;
  endedAt: string;
  durationSeconds: number;
  framesCount?: number;
  gamingSubtotal: number;
  foodItems: OrderItem[];
  foodSubtotal: number;
  foodCostTotal: number;
  subtotal: number;
  discountType: 'flat' | 'percent';
  discountValue: number;
  discountAmount: number;
  taxPercent: number;
  taxAmount: number;
  grandTotal: number;
  paymentMethod: PaymentMethod;
  splitDetails?: {
    cash: number;
    digital: number;
  };
  amountTendered: number;
  changeDue: number;
  shiftId?: string;
  status: 'paid' | 'voided';
  voidReason?: string;
  notes?: string;
}

export interface ShiftRecord {
  id: string;
  label: string;
  startedAt: number; // epoch ms
  plannedEndAt: number; // epoch ms
  endedAt?: number;
  openingFloat: number;
  expectedCash: number;
  countedCash?: number;
  variance?: number;
  cashCollected: number;
  upiCollected: number;
  cardCollected: number;
  gamingRevenue: number;
  foodRevenue: number;
  discountsTotal: number;
  taxTotal: number;
  netRevenue: number;
  invoiceCount: number;
  status: 'open' | 'closed';
  warningShown?: boolean;
  notes?: string;
}

export interface CafeSettings {
  cafeName: string;
  tagline: string;
  address: string;
  phone: string;
  taxId: string;
  currencySymbol: string;
  taxEnabled: boolean;
  taxPercent: number;
  receiptPaperWidth: '80mm' | '58mm';
  receiptFooter: string;
  soundEnabled: boolean;
  timeUpPopupEnabled: boolean;
  preWarningMinutes: number;
  shiftDurationMinutes: number;
  shiftWarningMinutes: number;
  defaultOpeningFloat: number;
}

export interface CafeState {
  games: GameStation[];
  consoleTypes: string[];
  foodCategories: FoodCategoryDef[];
  foodItems: FoodItem[];
  inventoryLogs: InventoryLog[];
  activeSessions: ActiveSession[];
  customers: Customer[];
  invoices: Invoice[];
  shifts: ShiftRecord[];
  activeShift: ShiftRecord | null;
  settings: CafeSettings;
  nextInvoiceSeq: number;
  updatedAt: string;
}
