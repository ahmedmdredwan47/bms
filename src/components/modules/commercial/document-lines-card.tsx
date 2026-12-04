import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCurrency, formatQuantity } from "@/lib/format";

export interface DocumentLineDisplayRow {
  id: string;
  lineNumber: number;
  productId: string;
  productSku: string;
  productName: string;
  unitCode: string | null;
  description: string | null;
  quantity: number;
  unitAmount: number;
  discountType: "PERCENTAGE" | "FIXED";
  discountValue: number;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  lineTotal: number;
  extraColumns?: React.ReactNode;
}

export interface DocumentLinesCardProps {
  title?: string;
  unitAmountLabel?: string;
  currency: string;
  lines: DocumentLineDisplayRow[];
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  totalAmount: number;
  paidAmount?: number;
  balanceDue?: number;
  extraHeaderCells?: React.ReactNode;
}

export function DocumentLinesCard({
  title = "Line Items & Summary",
  unitAmountLabel = "Unit Price",
  currency,
  lines,
  subtotal,
  discountTotal,
  taxTotal,
  totalAmount,
  paidAmount,
  balanceDue,
  extraHeaderCells,
}: DocumentLinesCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-10 text-xs">#</TableHead>
                <TableHead className="text-xs">Product / SKU</TableHead>
                <TableHead className="text-right text-xs">Qty</TableHead>
                {extraHeaderCells}
                <TableHead className="text-right text-xs">{unitAmountLabel}</TableHead>
                <TableHead className="text-right text-xs">Discount</TableHead>
                <TableHead className="text-right text-xs">Tax</TableHead>
                <TableHead className="text-right text-xs">Line Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lines.map((line) => (
                <TableRow key={line.id}>
                  <TableCell className="text-muted-foreground text-xs tabular-nums">
                    {line.lineNumber}
                  </TableCell>
                  <TableCell>
                    <div className="space-y-0.5">
                      <Link
                        href={`/products/${line.productId}`}
                        className="text-foreground hover:text-primary font-medium underline-offset-4 hover:underline"
                      >
                        {line.productName}
                      </Link>
                      <div className="text-muted-foreground font-mono text-[11px]">
                        {line.productSku}
                      </div>
                      {line.description ? (
                        <div className="text-muted-foreground text-xs">
                          {line.description}
                        </div>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatQuantity(line.quantity, line.unitCode)}
                  </TableCell>
                  {line.extraColumns}
                  <TableCell className="text-right tabular-nums">
                    {formatCurrency(line.unitAmount, { currency, decimals: 2 })}
                  </TableCell>
                  <TableCell className="text-right text-xs tabular-nums">
                    {line.discountAmount > 0 ? (
                      <span className="text-amber-700 dark:text-amber-300">
                        -{formatCurrency(line.discountAmount, { currency, decimals: 2 })}
                      </span>
                    ) : (
                      "—"
                    )}
                  </TableCell>
                  <TableCell className="text-right text-xs tabular-nums">
                    {line.taxRate}% (
                    {formatCurrency(line.taxAmount, { currency, decimals: 2 })})
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {formatCurrency(line.lineTotal, { currency, decimals: 2 })}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        <div className="bg-muted/25 ml-auto max-w-xs space-y-1.5 rounded-xl border p-4 text-xs">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Subtotal (Gross)</span>
            <span className="tabular-nums">
              {formatCurrency(subtotal, { currency, decimals: 2 })}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Discounts</span>
            <span className="text-amber-700 tabular-nums dark:text-amber-300">
              -{formatCurrency(discountTotal, { currency, decimals: 2 })}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Tax Total</span>
            <span className="tabular-nums">
              {formatCurrency(taxTotal, { currency, decimals: 2 })}
            </span>
          </div>
          <div className="flex justify-between border-t pt-2 text-sm font-semibold">
            <span>Total</span>
            <span className="tabular-nums">
              {formatCurrency(totalAmount, { currency, decimals: 2 })}
            </span>
          </div>
          {typeof paidAmount === "number" && typeof balanceDue === "number" ? (
            <>
              <div className="flex justify-between pt-1">
                <span className="text-muted-foreground">Paid</span>
                <span className="text-emerald-700 tabular-nums dark:text-emerald-300">
                  {formatCurrency(paidAmount, { currency, decimals: 2 })}
                </span>
              </div>
              <div className="flex justify-between border-t pt-1.5 text-sm font-semibold">
                <span>Balance Due</span>
                <span className="tabular-nums">
                  {formatCurrency(balanceDue, { currency, decimals: 2 })}
                </span>
              </div>
            </>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
