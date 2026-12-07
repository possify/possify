export type Category = string;
export type CustomerTier = 'customer' | 'agen' | 'member';
export type BusinessType = 'general' | 'retail' | 'fnb' | 'wholesale';

export interface Ingredient {
  id: string;
  name: string;
  unit: string; // e.g., 'kg', 'gram', 'liter', 'ml', 'pcs'
  stock: number;
  minStock: number;
  costPerUnit: number;
  updatedAt?: string;
}

export interface ProductRecipeItem {
  ingredientId: string;
  amount: number; // Takaran bahan yang terpotong per 1 satuan jual produk
}

export interface Product {
  id: string;
  name: string;
  category: Category;
  barcode: string;
  buyPrice: number;
  sellPrice: number; // Harga Jual Customer Umum
  agentPrice?: number; // Harga Jual Agen / Reseller
  memberPrice?: number; // Harga Jual Member / Khusus
  stock: number;
  unit: string;
  itemType?: 'retail' | 'recipe'; // 'retail' = produk jadi, 'recipe' = menu masakan/bahan baku
  recipe?: ProductRecipeItem[];
  image?: string;
  color?: string;
}

export interface CartItem {
  product: Product;
  quantity: number;
  discountPercent?: number;
  selectedPrice?: number;
  priceTier?: CustomerTier;
  note?: string;
}

export type PaymentMethod = 'TUNAI' | 'QRIS' | 'TRANSFER' | 'DEBIT';

export interface Transaction {
  id: string;
  invoiceNumber: string;
  createdAt: string;
  cashierName: string;
  customerName: string;
  customerTier?: CustomerTier;
  items: {
    productId: string;
    productName: string;
    quantity: number;
    sellPrice: number;
    subtotal: number;
    priceTier?: CustomerTier;
    note?: string;
  }[];
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  amountPaid: number;
  changeAmount: number;
  note?: string;
  shiftId?: string;
}

export interface StoreSettings {
  storeName: string;
  address: string;
  phone: string;
  cashierName: string;
  taxPercent: number; // e.g., 0% or 11%
  enableTax: boolean;
  receiptFooter: string;
  currency: string;
  paperSize: '58mm' | '80mm';
  printMode?: 'browser' | 'escpos';
  printerConnection?: 'usb' | 'bluetooth';
  autoPrintReceipt?: boolean;
  autoOpenCashDrawer?: boolean;
  autoCutReceipt?: boolean;
  qrisImage?: string; // Data URL or URL of uploaded QRIS
  enableMultiTierPricing?: boolean; // Modul berbayar: Multi-tier harga agen & member
  unlockedFeatures?: string[]; // Daftar feature_code yang sudah dibeli/aktif (misal: ['multi_tier_pricing'])
  customCategories?: string[]; // Kategori tambahan milik toko (Add-On custom_categories)
  // Konfigurasi Payment Gateway Midtrans Mandiri per Toko
  enableTableOnlinePayment?: boolean;
  midtransMerchantId?: string;
  midtransClientKey?: string;
  midtransServerKey?: string;
  midtransServerKeyMasked?: string;
  hasMidtransServerKey?: boolean;
  midtransIsProduction?: boolean;
  multiTierModulePrice?: number; // Biaya lisensi dalam Rupiah (default: 99000)
  // Konfigurasi Kitchen Display System (KDS Add-On)
  kdsPin?: string;
  kdsToken?: string;
  kdsAutoSendPos?: boolean;
  kdsSlaWarningMinutes?: number;
  kdsSlaDangerMinutes?: number;
  // Konfigurasi Home Delivery (Pesan dari Rumah Add-On)
  enableHomeDelivery?: boolean;
  deliveryFlatFee?: number;
  deliveryFreeMinOrder?: number;
  deliveryAllowCod?: boolean;
  // Konfigurasi Booking / Reservasi Meja + Pre-Order Add-On
  enableTableReservation?: boolean;
  reservationRequireDp?: boolean;
  reservationDpAmount?: number;
  reservationAllowPreOrder?: boolean;
  reservationDurationMinutes?: number;
  reservationOpenTime?: string; // e.g. '10:00'
  reservationCloseTime?: string; // e.g. '21:00'
  // Konfigurasi Master Daftar Meja & Kapasitas (Add-On table_layout_config)
  storeTables?: StoreTableConfig[];
  // Konfigurasi Operasional Kasir & Keuangan (Add-On advanced_reports)
  requireCashierShift?: boolean;
  blindCloseShift?: boolean;
  // Jenis Usaha untuk filter relevansi Add-On
  businessType?: BusinessType;
}

export interface StoreTableConfig {
  id: string; // e.g. '01', 'VIP-01'
  name: string; // e.g. 'Meja 01'
  capacity: number; // e.g. 2, 4, 6, 8
  area: string; // e.g. 'Indoor AC', 'Outdoor', 'Ruang VIP / Grup'
  isBookable: boolean; // Tampil di halaman /booking publik atau khusus Walk-In
}

export type PromoMode = 'auto' | 'voucher' | 'new_menu';
export type PromoDiscountType = 'percent' | 'fixed';
export type PromoBannerTheme = 'ramadhan' | 'new_menu' | 'flash' | 'happy_hour';
export type PromoTargetScope = 'all' | 'category' | 'product';

export interface StorePromotion {
  id: string;
  storeId: string;
  title: string;
  description: string;
  mode: PromoMode;
  theme: PromoBannerTheme;
  voucherCode: string;
  discountType: PromoDiscountType;
  discountValue: number;
  maxDiscount: number; // 0 = tanpa batas
  minOrder: number; // 0 = tanpa minimal belanja
  targetScope: PromoTargetScope;
  targetValue: string; // nama kategori atau productId jika bukan 'all'
  badgeLabel: string;
  showBanner: boolean;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  quota: number | null; // null = unlimited
  usedCount: number;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type ReservationStatus = 'PENDING' | 'CONFIRMED' | 'SEATED' | 'COMPLETED' | 'NO_SHOW' | 'CANCELLED';

export interface ReservationPreOrderItem {
  productId: string;
  productName: string;
  category?: string;
  quantity: number;
  sellPrice: number;
  subtotal: number;
}

export interface TableReservation {
  id: string;
  storeId: string;
  bookingCode: string;
  customerName: string;
  customerPhone: string;
  partySize: number;
  tableId: string;
  tableName: string;
  reservationDate: string; // YYYY-MM-DD
  reservationTime: string; // HH:mm
  durationMinutes: number;
  cookTiming: 'on_arrival' | 'on_time';
  preOrderItems: ReservationPreOrderItem[];
  preOrderTotal: number;
  depositAmount: number;
  depositPaymentStatus: 'none' | 'pending' | 'paid' | 'failed';
  isPreOrderFullyPaid: boolean;
  status: ReservationStatus;
  note?: string;
  source: 'ONLINE' | 'MANUAL';
  createdAt: string;
  updatedAt?: string;
}

export type DeliveryFulfillmentStatus = 'new' | 'cooking' | 'delivering' | 'completed' | 'cancelled';

export interface DeliveryOrder {
  id: string;
  orderNumber: string;
  storeId: string;
  orderType: 'delivery' | 'pickup';
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  deliveryLat?: number | null;
  deliveryLng?: number | null;
  note?: string;
  items: Array<{
    productId: string;
    productName: string;
    category?: string;
    quantity: number;
    sellPrice: number;
    subtotal: number;
  }>;
  subtotal: number;
  taxAmount: number;
  deliveryFee: number;
  totalAmount: number;
  paymentMethod: 'online' | 'cod' | 'cashier';
  paymentStatus: 'pending' | 'paid' | 'failed' | 'expired';
  fulfillmentStatus: DeliveryFulfillmentStatus;
  syncedToTransaction?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export type KitchenOrderStatus = 'PENDING' | 'COOKING' | 'READY' | 'SERVED';
export type KitchenOrderSource = 'POS' | 'QR_ORDER';

export interface KitchenOrderItem {
  id: string;
  productId: string;
  productName: string;
  category?: string;
  quantity: number;
  note?: string;
  done: boolean;
}

export interface KitchenOrder {
  id: string;
  storeId: string;
  orderNumber: string;
  source: KitchenOrderSource;
  tableName: string;
  customerName?: string;
  note?: string;
  items: KitchenOrderItem[];
  status: KitchenOrderStatus;
  createdAt: string;
  startedAt?: string | null;
  readyAt?: string | null;
  servedAt?: string | null;
  updatedAt?: string;
}

export interface AuthUser {
  id: string;
  store_id?: string;
  display_name: string;
  name?: string;
  email: string;
  username?: string;
  role: 'owner' | 'cashier';
  pin?: string;
  has_pin?: boolean;
  password?: string;
}

export type TableStatus = 'AVAILABLE' | 'OCCUPIED' | 'BILLING' | 'RESERVED' | 'CLEANING';

export interface StoreTable {
  id: string; // e.g. '01', '02'
  name: string; // 'Meja 01'
  capacity?: number; // Hanya diisi & ditampilkan saat Add-On Kelola Meja (table_layout_config) aktif
  area?: string; // e.g. 'Indoor AC', 'Outdoor'
  isBookable?: boolean;
  status: TableStatus;
  customerName?: string;
  cartItems?: CartItem[];
  subtotal?: number;
  totalAmount?: number;
  duration?: string;
  updatedAt?: string;
  // Sinkronisasi Self-Order (QR Meja /order)
  qrOrderIds?: string[];
  qrOrderNumbers?: string[];
  qrPaymentStatus?: 'unpaid' | 'paid_online';
  qrPaidAmount?: number;
  qrNote?: string;
  // Sinkronisasi Booking / Reservasi Meja
  reservationId?: string;
  reservationCode?: string;
  reservationTime?: string;
  reservationPax?: number;
  reservationDepositPaid?: number;
  reservationPreOrderFullyPaid?: boolean;
}

export interface CashierShift {
  id: string;
  storeId: string;
  userId?: string;
  cashierName: string;
  openedAt: string;
  closedAt?: string | null;
  openingCash: number;
  expectedCash: number;
  actualCash?: number | null;
  difference?: number | null;
  totalCashSales: number;
  totalNonCashSales: number;
  totalCashIn: number;
  totalCashOut: number;
  status: 'OPEN' | 'CLOSED';
  note?: string;
}

export interface CashMovement {
  id: string;
  storeId: string;
  shiftId?: string | null;
  expenseId?: string | null;
  type: 'IN' | 'OUT';
  category: string;
  amount: number;
  note?: string;
  createdBy: string;
  createdAt: string;
}

export interface OperationalExpense {
  id: string;
  storeId: string;
  expenseDate: string; // YYYY-MM-DD
  category: string;
  amount: number;
  paymentSource: 'Laci Kasir' | 'Transfer/Bank' | string;
  note?: string;
  createdBy: string;
  createdAt: string;
}

export interface RecurringExpense {
  id: string;
  storeId: string;
  category: string;
  amount: number;
  paymentSource: string;
  note?: string;
  dayOfMonth: number;
  isActive: boolean;
  lastGeneratedMonth?: string | null;
  createdBy: string;
  createdAt: string;
}

export interface Employee {
  id: string;
  storeId: string;
  userId?: string | null;
  name: string;
  position: string;
  phone?: string;
  pin?: string;
  salaryType: 'monthly' | 'daily';
  baseSalary: number;
  dailyAllowance: number;
  isActive: boolean;
  joinedAt: string;
  createdAt?: string;
}

export interface EmployeeAttendance {
  id: string;
  storeId: string;
  employeeId: string;
  employeeName?: string;
  attendanceDate: string;
  clockIn?: string | null;
  clockOut?: string | null;
  status: 'PRESENT' | 'LATE' | 'LEAVE';
  lateMinutes: number;
  overtimeMinutes: number;
  source: 'PIN' | 'SHIFT' | 'MANUAL';
  note?: string;
}

export interface EmployeeAdvance {
  id: string;
  storeId: string;
  employeeId: string;
  employeeName?: string;
  advanceDate: string;
  amount: number;
  paymentSource: string;
  status: 'UNPAID' | 'DEDUCTED';
  cashMovementId?: string | null;
  note?: string;
  createdBy: string;
  createdAt?: string;
}

export interface EmployeePayroll {
  id: string;
  storeId: string;
  employeeId: string;
  employeeName?: string;
  employeePosition?: string;
  employeePhone?: string;
  periodMonth: string; // YYYY-MM
  daysPresent: number;
  baseSalary: number;
  allowanceTotal: number;
  overtimeTotal: number;
  advanceDeduction: number;
  otherDeduction: number;
  netSalary: number;
  paymentSource: string;
  status: 'DRAFT' | 'PAID';
  expenseId?: string | null;
  paidAt?: string | null;
  note?: string;
}
