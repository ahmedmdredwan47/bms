"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  buildEmptyCompanyDataset,
  DEFAULT_COMPANY_ID,
  SAMPLE_COMPANIES_DATA,
} from "@/data/mock-business-data";
import type {
  ActiveWorkspaceDTO,
  BranchSummaryDTO,
  CompanySummaryDTO,
} from "@/lib/auth/tenant";
import type {
  CompanyDataset,
  CustomerRecord,
  ExpenseRecord,
  InventoryItem,
  OrderRecord,
  TransactionRecord,
} from "@/types/dashboard";
import type {
  CreateCustomerInput,
  CreateExpenseInput,
  CreateInventoryItemInput,
  CreateOrderInput,
  CreateWorkspaceInput,
} from "@/validation/business.schema";

const STORAGE_KEY = "corebms.activeCompanyId";
const COMPANY_CHANGE_EVENT = "corebms:company-change";

function subscribeToCompanyStorage(callback: () => void): () => void {
  window.addEventListener("storage", callback);
  window.addEventListener(COMPANY_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(COMPANY_CHANGE_EVENT, callback);
  };
}

function readStoredCompanyId(): string {
  try {
    return window.localStorage.getItem(STORAGE_KEY) ?? DEFAULT_COMPANY_ID;
  } catch {
    return DEFAULT_COMPANY_ID;
  }
}

function formatCompanyAddressSummary(company: CompanySummaryDTO): string | null {
  const parts = [company.city, company.state, company.country].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : null;
}

function buildDatasetFromLiveCompany(
  company: CompanySummaryDTO,
  activeBranch: BranchSummaryDTO | null
): CompanyDataset {
  const baseDataset = buildEmptyCompanyDataset({
    id: company.id,
    name: company.name,
    slug: company.slug,
    industry: company.industry ?? "Business Operations",
    currency: company.currency,
    plan: activeBranch ? `${activeBranch.name} (${activeBranch.code})` : "Multi-Branch",
    memberCount: company.memberCount,
    fiscalQuarter: company.timezone,
    dataProvenance: "live_database",
    isEmptyWorkspace: false,
  });

  return {
    ...baseDataset,
    company: {
      ...baseDataset.company,
      timezone: company.timezone,
      logoUrl: company.logoUrl,
      addressSummary: formatCompanyAddressSummary(company),
      activeBranchName: activeBranch?.name ?? null,
      role: company.role,
    },
  };
}

interface CompanyContextValue {
  isLiveWorkspace: boolean;
  isSwitching: boolean;
  liveCompanies: CompanySummaryDTO[];
  activeLiveCompany: CompanySummaryDTO | null;
  activeBranch: BranchSummaryDTO | null;
  datasets: CompanyDataset[];
  activeCompanyId: string;
  activeDataset: CompanyDataset;
  setActiveCompanyId: (companyId: string) => void;
  setActiveBranchId: (branchId: string) => Promise<void>;
  createWorkspace: (input: CreateWorkspaceInput) => CompanyDataset;
  addOrder: (input: CreateOrderInput) => void;
  addExpense: (input: CreateExpenseInput) => void;
  addInventoryItem: (input: CreateInventoryItemInput) => void;
  addCustomer: (input: CreateCustomerInput) => void;
}

const CompanyContext = React.createContext<CompanyContextValue | null>(null);

function computeStockStatus(stockQty: number, reorderPoint: number) {
  if (stockQty <= 0) return "out_of_stock" as const;
  if (stockQty <= reorderPoint) return "low_stock" as const;
  return "in_stock" as const;
}

export function CompanyProvider({
  children,
  initialWorkspace,
}: {
  children: React.ReactNode;
  initialWorkspace?: ActiveWorkspaceDTO;
}) {
  const router = useRouter();
  const isLiveWorkspace = Boolean(initialWorkspace);
  const [isSwitching, setIsSwitching] = React.useState(false);

  const [previewDatasets, setPreviewDatasets] =
    React.useState<CompanyDataset[]>(SAMPLE_COMPANIES_DATA);

  const storedCompanyId = React.useSyncExternalStore(
    subscribeToCompanyStorage,
    readStoredCompanyId,
    () => DEFAULT_COMPANY_ID
  );

  const liveCompanies = React.useMemo(
    () => initialWorkspace?.companies ?? [],
    [initialWorkspace]
  );

  const activeLiveCompany = React.useMemo(() => {
    if (!initialWorkspace) return null;
    return initialWorkspace.activeCompany ?? initialWorkspace.companies[0] ?? null;
  }, [initialWorkspace]);

  const activeBranch = React.useMemo(() => {
    if (!initialWorkspace) return null;
    return initialWorkspace.activeBranch ?? null;
  }, [initialWorkspace]);

  const liveDatasets = React.useMemo(() => {
    return liveCompanies.map((company) => {
      const branch =
        company.id === activeLiveCompany?.id
          ? activeBranch
          : (company.branches.find((b) => b.id === company.defaultBranchId) ??
            company.branches[0] ??
            null);
      return buildDatasetFromLiveCompany(company, branch);
    });
  }, [activeBranch, activeLiveCompany?.id, liveCompanies]);

  const datasets = isLiveWorkspace ? liveDatasets : previewDatasets;

  const activeCompanyId = React.useMemo(() => {
    if (isLiveWorkspace) {
      return activeLiveCompany?.id ?? liveCompanies[0]?.id ?? "";
    }
    return previewDatasets.some((d) => d.company.id === storedCompanyId)
      ? storedCompanyId
      : DEFAULT_COMPANY_ID;
  }, [
    activeLiveCompany?.id,
    isLiveWorkspace,
    liveCompanies,
    previewDatasets,
    storedCompanyId,
  ]);

  const setActiveCompanyId = React.useCallback(
    (companyId: string) => {
      if (isLiveWorkspace) {
        if (companyId === activeCompanyId) return;
        setIsSwitching(true);
        void fetch("/api/companies/active", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ companyId }),
        })
          .then((response) => {
            if (response.ok) {
              router.refresh();
            }
          })
          .finally(() => {
            setIsSwitching(false);
          });
        return;
      }

      try {
        window.localStorage.setItem(STORAGE_KEY, companyId);
        window.dispatchEvent(new Event(COMPANY_CHANGE_EVENT));
      } catch {
        // Ignore storage access restrictions
      }
    },
    [activeCompanyId, isLiveWorkspace, router]
  );

  const setActiveBranchId = React.useCallback(
    async (branchId: string) => {
      if (!isLiveWorkspace || !activeLiveCompany) return;
      if (branchId === activeBranch?.id) return;

      setIsSwitching(true);
      try {
        const response = await fetch("/api/companies/active-branch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            companyId: activeLiveCompany.id,
            branchId,
          }),
        });
        if (response.ok) {
          router.refresh();
        }
      } finally {
        setIsSwitching(false);
      }
    },
    [activeBranch?.id, activeLiveCompany, isLiveWorkspace, router]
  );

  const activeDataset = React.useMemo(() => {
    return datasets.find((item) => item.company.id === activeCompanyId) ?? datasets[0];
  }, [activeCompanyId, datasets]);

  const updateActiveDataset = React.useCallback(
    (updater: (current: CompanyDataset) => CompanyDataset) => {
      setPreviewDatasets((prev) =>
        prev.map((dataset) =>
          dataset.company.id === activeCompanyId ? updater(dataset) : dataset
        )
      );
    },
    [activeCompanyId]
  );

  const createWorkspace = React.useCallback(
    (input: CreateWorkspaceInput) => {
      const slug =
        input.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "") || "workspace";
      const id = `${slug}-${Date.now().toString(36)}`;
      const newDataset = buildEmptyCompanyDataset({
        id,
        name: input.name,
        slug,
        industry: input.industry,
        currency: "USD",
        plan: "Starter",
        memberCount: input.memberCount,
        fiscalQuarter: "Q4 2026",
        dataProvenance: "sample_preview",
        isEmptyWorkspace: true,
      });

      setPreviewDatasets((prev) => [...prev, newDataset]);
      setActiveCompanyId(id);
      return newDataset;
    },
    [setActiveCompanyId]
  );

  const addOrder = React.useCallback(
    (input: CreateOrderInput) => {
      updateActiveDataset((current) => {
        const orderIndex = 8843 + current.orders.length;
        const nextOrder: OrderRecord = {
          id: `ord-${Date.now().toString(36)}`,
          orderNumber: `ORD-${orderIndex}`,
          customerName: input.customerName,
          customerEmail: input.customerEmail,
          date: "2026-11-26",
          itemsCount: input.itemsCount,
          total: input.total,
          status: input.status,
          channel: input.channel,
        };
        const nextTxn: TransactionRecord = {
          id: `txn-${Date.now().toString(36)}`,
          reference: `INV-2026-${1049 + current.transactions.length}`,
          date: "2026-11-26",
          counterparty: input.customerName,
          category: input.channel,
          type: "sale",
          amount: input.total,
          status: input.status === "fulfilled" ? "paid" : input.status,
          paymentMethod: "Preview Entry",
          notes: `Preview order ${nextOrder.orderNumber} (${input.itemsCount} items).`,
        };

        return {
          ...current,
          company: { ...current.company, isEmptyWorkspace: false },
          summary: {
            ...current.summary,
            revenue: current.summary.revenue + input.total,
            orders: current.summary.orders + 1,
          },
          orders: [nextOrder, ...current.orders],
          transactions: [nextTxn, ...current.transactions],
          activities: [
            {
              id: `act-${Date.now().toString(36)}`,
              title: `Order ${nextOrder.orderNumber} recorded`,
              description: `${input.customerName} (${input.channel}) — preview entry added.`,
              timestampLabel: "Just now",
              actor: "Preview Session",
              category: "order",
              statusLabel: input.status,
            },
            ...current.activities,
          ],
        };
      });
    },
    [updateActiveDataset]
  );

  const addExpense = React.useCallback(
    (input: CreateExpenseInput) => {
      updateActiveDataset((current) => {
        const refNumber = 815 + current.expenses.length;
        const reference = `EXP-2026-0${refNumber}`;
        const nextExpense: ExpenseRecord = {
          id: `exp-${Date.now().toString(36)}`,
          reference,
          vendor: input.vendor,
          category: input.category,
          date: "2026-11-26",
          amount: input.amount,
          status: input.status,
          submittedBy: "Preview Session",
          notes: input.notes?.trim() || "Recorded in visual preview workspace.",
        };
        const nextTxn: TransactionRecord = {
          id: `txn-${Date.now().toString(36)}`,
          reference,
          date: "2026-11-26",
          counterparty: input.vendor,
          category: input.category,
          type: "expense",
          amount: input.amount,
          status: input.status === "pending" ? "pending" : "paid",
          paymentMethod: "Preview Entry",
          notes: nextExpense.notes,
        };

        return {
          ...current,
          company: { ...current.company, isEmptyWorkspace: false },
          summary: {
            ...current.summary,
            expenses: current.summary.expenses + input.amount,
          },
          expenses: [nextExpense, ...current.expenses],
          transactions: [nextTxn, ...current.transactions],
          activities: [
            {
              id: `act-${Date.now().toString(36)}`,
              title: `Expense ${reference} logged`,
              description: `${input.vendor} (${input.category}) — preview entry added.`,
              timestampLabel: "Just now",
              actor: "Preview Session",
              category: "expense",
              statusLabel: input.status,
            },
            ...current.activities,
          ],
        };
      });
    },
    [updateActiveDataset]
  );

  const addInventoryItem = React.useCallback(
    (input: CreateInventoryItemInput) => {
      updateActiveDataset((current) => {
        const status = computeStockStatus(input.stockQty, input.reorderPoint);
        const nextItem: InventoryItem = {
          id: `inv-${Date.now().toString(36)}`,
          sku: input.sku,
          name: input.name,
          category: input.category,
          unitPrice: input.unitPrice,
          stockQty: input.stockQty,
          reorderPoint: input.reorderPoint,
          warehouse: input.warehouse,
          status,
        };
        const addedValue = input.unitPrice * input.stockQty;
        const lowIncrement = status === "in_stock" ? 0 : 1;

        return {
          ...current,
          company: { ...current.company, isEmptyWorkspace: false },
          summary: {
            ...current.summary,
            inventoryValue: current.summary.inventoryValue + addedValue,
            totalSkus: current.summary.totalSkus + 1,
            lowStockCount: current.summary.lowStockCount + lowIncrement,
          },
          inventory: [nextItem, ...current.inventory],
          activities: [
            {
              id: `act-${Date.now().toString(36)}`,
              title: `SKU ${input.sku} added`,
              description: `${input.name} (${input.stockQty} units at ${input.warehouse}).`,
              timestampLabel: "Just now",
              actor: "Preview Session",
              category: "inventory",
            },
            ...current.activities,
          ],
        };
      });
    },
    [updateActiveDataset]
  );

  const addCustomer = React.useCallback(
    (input: CreateCustomerInput) => {
      updateActiveDataset((current) => {
        const nextCustomer: CustomerRecord = {
          id: `cust-${Date.now().toString(36)}`,
          name: input.name,
          company: input.company,
          email: input.email,
          segment: input.segment,
          totalOrders: 0,
          lifetimeSpend: 0,
          lastOrderDate: "2026-11-26",
          status: "active",
        };

        return {
          ...current,
          company: { ...current.company, isEmptyWorkspace: false },
          customers: [nextCustomer, ...current.customers],
          activities: [
            {
              id: `act-${Date.now().toString(36)}`,
              title: `Customer ${input.company} added`,
              description: `${input.name} (${input.segment}) added to preview directory.`,
              timestampLabel: "Just now",
              actor: "Preview Session",
              category: "team",
            },
            ...current.activities,
          ],
        };
      });
    },
    [updateActiveDataset]
  );

  const value = React.useMemo<CompanyContextValue>(
    () => ({
      isLiveWorkspace,
      isSwitching,
      liveCompanies,
      activeLiveCompany,
      activeBranch,
      datasets,
      activeCompanyId,
      activeDataset,
      setActiveCompanyId,
      setActiveBranchId,
      createWorkspace,
      addOrder,
      addExpense,
      addInventoryItem,
      addCustomer,
    }),
    [
      isLiveWorkspace,
      isSwitching,
      liveCompanies,
      activeLiveCompany,
      activeBranch,
      datasets,
      activeCompanyId,
      activeDataset,
      setActiveCompanyId,
      setActiveBranchId,
      createWorkspace,
      addOrder,
      addExpense,
      addInventoryItem,
      addCustomer,
    ]
  );

  return <CompanyContext value={value}>{children}</CompanyContext>;
}

export function useCompany(): CompanyContextValue {
  const ctx = React.use(CompanyContext);
  if (!ctx) {
    throw new Error("useCompany must be used inside a CompanyProvider");
  }
  return ctx;
}
