import {
  BarChart3,
  Boxes,
  LayoutDashboard,
  Package,
  Receipt,
  Scale,
  Settings2,
  ShoppingBag,
  Truck,
  UserCog,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { CompanyPermission } from "@/lib/rbac";

export interface NavItemConfig {
  label: string;
  href: string;
  icon: LucideIcon;
  description: string;
  requiredPermission?: CompanyPermission;
}

export interface NavGroupConfig {
  label: string;
  items: NavItemConfig[];
}

export const DASHBOARD_NAV_GROUPS: NavGroupConfig[] = [
  {
    label: "Overview",
    items: [
      {
        label: "Dashboard",
        href: "/",
        icon: LayoutDashboard,
        description: "Financial summary, trends, and activity",
      },
    ],
  },
  {
    label: "Operations",
    items: [
      {
        label: "Customers",
        href: "/customers",
        icon: Users,
        description: "Customer accounts, contacts, addresses, and history",
      },
      {
        label: "Suppliers",
        href: "/suppliers",
        icon: Truck,
        description: "Vendor directory, contacts, addresses, and purchases",
      },
      {
        label: "Products",
        href: "/products",
        icon: Boxes,
        description: "Product catalog, SKUs, pricing, tax, and stock settings",
      },
      {
        label: "Sales",
        href: "/sales",
        icon: ShoppingBag,
        description: "Quotations, sales orders, invoices, and customer payments",
      },
      {
        label: "Purchasing",
        href: "/purchasing",
        icon: Truck,
        description: "Purchase orders, goods receipts, supplier bills, and payments",
      },
      {
        label: "Inventory",
        href: "/inventory",
        icon: Package,
        description: "Stock levels, SKUs, and reorder alerts",
      },
      {
        label: "Expenses",
        href: "/expenses",
        icon: Receipt,
        description: "Operating costs and vendor approvals",
        requiredPermission: "accounting:read",
      },
      {
        label: "Accounting",
        href: "/accounting",
        icon: Scale,
        description:
          "Chart of accounts, double-entry journals, ledger, and financial statements",
        requiredPermission: "accounting:read",
      },
    ],
  },
  {
    label: "Administration",
    items: [
      {
        label: "Reports",
        href: "/reports",
        icon: BarChart3,
        description: "P&L comparison and category analytics",
        requiredPermission: "accounting:read",
      },
      {
        label: "Company Settings",
        href: "/settings",
        icon: Settings2,
        description: "Company profile, branches, team roles, and health",
      },
      {
        label: "User Profile",
        href: "/profile",
        icon: UserCog,
        description: "Account profile, password, active sessions, and workspaces",
      },
    ],
  },
];

export function getRouteMeta(pathname: string): NavItemConfig {
  for (const group of DASHBOARD_NAV_GROUPS) {
    for (const item of group.items) {
      if (item.href === "/") {
        if (pathname === "/") return item;
      } else if (pathname === item.href || pathname.startsWith(`${item.href}/`)) {
        return item;
      }
    }
  }
  return DASHBOARD_NAV_GROUPS[0].items[0];
}
