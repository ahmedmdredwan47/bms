import type { CompanyRole } from "@/lib/rbac";

export type DataProvenance = "sample_preview" | "live_database";

export type TimeframeKey = "7d" | "30d" | "90d" | "12m";

export type TransactionType = "sale" | "expense" | "purchase" | "refund";

export type TransactionStatus =
  "paid" | "pending" | "processing" | "overdue" | "cancelled";

export type OrderStatus = "paid" | "pending" | "processing" | "fulfilled" | "cancelled";

export type StockStatus = "in_stock" | "low_stock" | "out_of_stock";

export type ExpenseStatus = "approved" | "pending" | "reimbursed" | "rejected";

export type CustomerStatus = "active" | "pending" | "inactive";

export type ActivityCategory = "order" | "payment" | "inventory" | "expense" | "team";

export interface CompanyProfile {
  id: string;
  name: string;
  slug: string;
  industry: string;
  currency: string;
  timezone?: string;
  logoUrl?: string | null;
  addressSummary?: string | null;
  activeBranchName?: string | null;
  role?: CompanyRole;
  plan: string;
  memberCount: number;
  fiscalQuarter: string;
  dataProvenance: DataProvenance;
  isEmptyWorkspace?: boolean;
}

export interface DashboardSummaryMetrics {
  revenue: number;
  revenueDeltaPct: number;
  expenses: number;
  expensesDeltaPct: number;
  orders: number;
  ordersDeltaPct: number;
  inventoryValue: number;
  lowStockCount: number;
  totalSkus: number;
  netMarginPct: number;
}

export interface TrendPoint {
  label: string;
  periodDetail: string;
  revenue: number;
  expenses: number;
  orders: number;
}

export interface CategoryBreakdownItem {
  label: string;
  amount: number;
  sharePct: number;
  colorToken: string;
}

export interface TransactionRecord {
  id: string;
  reference: string;
  date: string;
  counterparty: string;
  category: string;
  type: TransactionType;
  amount: number;
  status: TransactionStatus;
  paymentMethod: string;
  notes: string;
}

export interface ActivityEvent {
  id: string;
  title: string;
  description: string;
  timestampLabel: string;
  actor: string;
  category: ActivityCategory;
  statusLabel?: string;
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  date: string;
  itemsCount: number;
  total: number;
  status: OrderStatus;
  channel: string;
}

export interface InventoryItem {
  id: string;
  sku: string;
  name: string;
  category: string;
  unitPrice: number;
  stockQty: number;
  reorderPoint: number;
  warehouse: string;
  status: StockStatus;
}

export interface ExpenseRecord {
  id: string;
  reference: string;
  vendor: string;
  category: string;
  date: string;
  amount: number;
  status: ExpenseStatus;
  submittedBy: string;
  notes: string;
}

export interface CustomerRecord {
  id: string;
  name: string;
  company: string;
  email: string;
  segment: string;
  totalOrders: number;
  lifetimeSpend: number;
  lastOrderDate: string;
  status: CustomerStatus;
}

export interface CompanyDataset {
  company: CompanyProfile;
  summary: DashboardSummaryMetrics;
  trends: Record<TimeframeKey, TrendPoint[]>;
  expenseBreakdown: CategoryBreakdownItem[];
  transactions: TransactionRecord[];
  activities: ActivityEvent[];
  orders: OrderRecord[];
  inventory: InventoryItem[];
  expenses: ExpenseRecord[];
  customers: CustomerRecord[];
}
