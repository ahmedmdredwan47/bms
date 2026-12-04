import "server-only";

import type { ZodType } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import type {
  AddressTypeValue,
  RecordStatusValue,
  SortDirectionValue,
  StatusFilterValue,
} from "@/validation/common.schema";

export type CatalogServiceErrorCode =
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "ARCHIVED_READ_ONLY"
  | "CUSTOMER_CODE_EXISTS"
  | "SUPPLIER_CODE_EXISTS"
  | "SKU_ALREADY_EXISTS"
  | "CATEGORY_NOT_FOUND"
  | "CATEGORY_EXISTS"
  | "UNIT_NOT_FOUND"
  | "UNIT_EXISTS"
  | "SUPPLIER_NOT_FOUND";

export class CatalogServiceError extends Error {
  readonly code: CatalogServiceErrorCode;
  readonly status: 400 | 404 | 409;
  readonly issues?: Record<string, string[]>;

  constructor(
    code: CatalogServiceErrorCode,
    message: string,
    status: 400 | 404 | 409,
    issues?: Record<string, string[]>
  ) {
    super(message);
    this.name = "CatalogServiceError";
    this.code = code;
    this.status = status;
    this.issues = issues;
  }
}

export interface PaginationMetaDTO {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface PaginatedResultDTO<
  T,
  S extends Record<string, number> = Record<string, number>,
> {
  items: T[];
  pagination: PaginationMetaDTO;
  summary: S;
}

export interface AddressDTO {
  id: string;
  type: AddressTypeValue;
  label: string | null;
  attention: string | null;
  phone: string | null;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  state: string | null;
  postalCode: string | null;
  country: string;
  isDefault: boolean;
}

export interface EntityAuditEventDTO {
  id: string;
  action: string;
  actorName: string | null;
  actorEmail: string | null;
  createdAt: string;
  metadata: unknown;
}

export function isPrismaUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

export function parseOrThrow<TOutput>(
  schema: ZodType<TOutput>,
  input: unknown,
  fallbackMessage = "Validation failed."
): TOutput {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.length > 0 ? issue.path.join(".") : "_form";
      if (!fieldErrors[key]) {
        fieldErrors[key] = [];
      }
      fieldErrors[key].push(issue.message);
    }
    throw new CatalogServiceError(
      "INVALID_INPUT",
      parsed.error.issues[0]?.message ?? fallbackMessage,
      400,
      fieldErrors
    );
  }
  return parsed.data;
}

export function buildRecordStatusFilter(
  status: StatusFilterValue
): Prisma.EnumRecordStatusFilter | RecordStatusValue | undefined {
  if (status === "ALL") {
    return undefined;
  }
  if (status === "non_archived") {
    return { not: "ARCHIVED" };
  }
  return status;
}

export function computePaginationWindow(
  requestedPage: number,
  pageSize: number,
  total: number
): PaginationMetaDTO & { skip: number; take: number } {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, requestedPage), totalPages);
  const skip = (page - 1) * pageSize;

  return {
    page,
    pageSize,
    total,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1,
    skip,
    take: pageSize,
  };
}

export function decimalToNumber(
  value: Prisma.Decimal | number | null | undefined
): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  return typeof value === "number" ? value : Number(value.toString());
}

export function requiredDecimalToNumber(value: Prisma.Decimal | number): number {
  return typeof value === "number" ? value : Number(value.toString());
}

export function buildDeterministicSort<K extends string, TOrderBy>(
  sortBy: K,
  sortDir: SortDirectionValue,
  columnMap: Record<K, (dir: SortDirectionValue) => TOrderBy>,
  tieBreaker: TOrderBy
): TOrderBy[] {
  const resolver = columnMap[sortBy];
  return [resolver(sortDir), tieBreaker];
}

export function mapAddressToDTO(address: {
  id: string;
  type: AddressTypeValue;
  label: string | null;
  attention: string | null;
  phone: string | null;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  state: string | null;
  postalCode: string | null;
  country: string;
  isDefault: boolean;
}): AddressDTO {
  return {
    id: address.id,
    type: address.type,
    label: address.label,
    attention: address.attention,
    phone: address.phone,
    addressLine1: address.addressLine1,
    addressLine2: address.addressLine2,
    city: address.city,
    state: address.state,
    postalCode: address.postalCode,
    country: address.country,
    isDefault: address.isDefault,
  };
}
