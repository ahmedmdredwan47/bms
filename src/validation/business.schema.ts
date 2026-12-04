import { z } from "zod";

export const createWorkspaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Company name must be at least 2 characters")
    .max(80, "Company name must be at most 80 characters"),
  industry: z
    .string()
    .trim()
    .min(2, "Select or enter an industry")
    .max(60, "Industry is too long"),
  memberCount: z
    .number({ error: "Enter team size" })
    .int("Team size must be a whole number")
    .min(1, "At least 1 team member is required")
    .max(5000, "Team size cannot exceed 5,000"),
});

export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;

export const createOrderSchema = z.object({
  customerName: z
    .string()
    .trim()
    .min(2, "Customer name is required")
    .max(80, "Customer name is too long"),
  customerEmail: z
    .string()
    .trim()
    .email("Enter a valid customer email")
    .max(120, "Email is too long"),
  itemsCount: z
    .number({ error: "Enter item count" })
    .int("Item count must be a whole number")
    .min(1, "Order must include at least 1 item")
    .max(10000, "Item count is too large"),
  total: z
    .number({ error: "Enter an order total" })
    .positive("Order total must be greater than zero")
    .max(10000000, "Order total is too large"),
  channel: z.enum(["Direct B2B", "Online Store", "Wholesale Portal", "POS"]),
  status: z.enum(["paid", "pending", "processing", "fulfilled"]),
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;

export const createExpenseSchema = z.object({
  vendor: z
    .string()
    .trim()
    .min(2, "Vendor name is required")
    .max(80, "Vendor name is too long"),
  category: z.enum([
    "Payroll & Benefits",
    "Logistics & Freight",
    "Cloud & Software",
    "Facilities & Utilities",
    "Marketing",
    "Supplies",
  ]),
  amount: z
    .number({ error: "Enter expense amount" })
    .positive("Amount must be greater than zero")
    .max(5000000, "Amount is too large"),
  status: z.enum(["approved", "pending", "reimbursed"]),
  notes: z.string().trim().max(240, "Notes must be under 240 characters").optional(),
});

export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;

export const createInventoryItemSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(3, "SKU must be at least 3 characters")
    .max(24, "SKU must be at most 24 characters")
    .transform((value) => value.toUpperCase()),
  name: z
    .string()
    .trim()
    .min(2, "Product name is required")
    .max(90, "Product name is too long"),
  category: z
    .string()
    .trim()
    .min(2, "Category is required")
    .max(50, "Category is too long"),
  unitPrice: z
    .number({ error: "Enter unit price" })
    .positive("Unit price must be greater than zero")
    .max(1000000, "Unit price is too large"),
  stockQty: z
    .number({ error: "Enter stock quantity" })
    .int("Stock quantity must be a whole number")
    .min(0, "Quantity cannot be negative")
    .max(1000000, "Quantity is too large"),
  reorderPoint: z
    .number({ error: "Enter reorder threshold" })
    .int("Reorder threshold must be a whole number")
    .min(0, "Threshold cannot be negative")
    .max(100000, "Threshold is too large"),
  warehouse: z.enum(["North Hub", "Central Depot", "East Fulfillment"]),
});

export type CreateInventoryItemInput = z.infer<typeof createInventoryItemSchema>;

export const createCustomerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Contact name is required")
    .max(80, "Contact name is too long"),
  company: z
    .string()
    .trim()
    .min(2, "Company name is required")
    .max(90, "Company name is too long"),
  email: z
    .string()
    .trim()
    .email("Enter a valid email address")
    .max(120, "Email is too long"),
  segment: z.enum(["Enterprise", "Mid-Market", "SMB", "Retail Partner"]),
});

export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;
