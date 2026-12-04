"use client";

import * as React from "react";
import { BarChart3, TrendingUp } from "lucide-react";
import { EmptyState } from "@/components/shared/state-views";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TIMEFRAME_LABELS } from "@/data/mock-business-data";
import { formatCompactCurrency, formatCurrency, formatNumber } from "@/lib/format";
import type { TimeframeKey, TrendPoint } from "@/types/dashboard";
import { cn } from "@/lib/utils";

export interface RevenueTrendsChartProps {
  trends: Record<TimeframeKey, TrendPoint[]>;
  currency?: string;
}

type ChartMetricMode = "financial" | "orders";

const SVG_WIDTH = 720;
const SVG_HEIGHT = 250;
const PADDING = { top: 20, right: 20, bottom: 34, left: 56 };
const PLOT_WIDTH = SVG_WIDTH - PADDING.left - PADDING.right;
const PLOT_HEIGHT = SVG_HEIGHT - PADDING.top - PADDING.bottom;

function buildSmoothLinePath(coords: Array<{ x: number; y: number }>): string {
  if (coords.length === 0) return "";
  if (coords.length === 1) return `M ${coords[0].x} ${coords[0].y}`;

  return coords
    .map((point, index) => {
      if (index === 0) return `M ${point.x} ${point.y}`;
      const prev = coords[index - 1];
      const controlX = (prev.x + point.x) / 2;
      return `C ${controlX} ${prev.y}, ${controlX} ${point.y}, ${point.x} ${point.y}`;
    })
    .join(" ");
}

function buildAreaPath(
  coords: Array<{ x: number; y: number }>,
  baselineY: number
): string {
  if (coords.length === 0) return "";
  const line = buildSmoothLinePath(coords);
  const last = coords[coords.length - 1];
  const first = coords[0];
  return `${line} L ${last.x} ${baselineY} L ${first.x} ${baselineY} Z`;
}

export function RevenueTrendsChart({
  trends,
  currency = "USD",
}: RevenueTrendsChartProps) {
  const [timeframe, setTimeframe] = React.useState<TimeframeKey>("12m");
  const [mode, setMode] = React.useState<ChartMetricMode>("financial");
  const [activeIndex, setActiveIndex] = React.useState<number | null>(null);

  const points = trends[timeframe];
  const resolvedActiveIndex =
    activeIndex !== null && activeIndex < points.length
      ? activeIndex
      : points.length > 0
        ? points.length - 1
        : null;

  const totals = React.useMemo(() => {
    return points.reduce(
      (acc, point) => ({
        revenue: acc.revenue + point.revenue,
        expenses: acc.expenses + point.expenses,
        orders: acc.orders + point.orders,
      }),
      { revenue: 0, expenses: 0, orders: 0 }
    );
  }, [points]);

  const maxValue = React.useMemo(() => {
    if (points.length === 0) return 100;
    const rawMax =
      mode === "financial"
        ? Math.max(...points.map((p) => Math.max(p.revenue, p.expenses)), 1000)
        : Math.max(...points.map((p) => p.orders), 10);
    return Math.ceil(rawMax * 1.12);
  }, [mode, points]);

  const yTicks = React.useMemo(() => {
    return [0, 0.25, 0.5, 0.75, 1].map((ratio) => {
      const value = Math.round(maxValue * ratio);
      const y = PADDING.top + PLOT_HEIGHT - ratio * PLOT_HEIGHT;
      return { value, y };
    });
  }, [maxValue]);

  const coordinates = React.useMemo(() => {
    const count = points.length;
    if (count === 0) return [];
    return points.map((point, index) => {
      const x =
        count === 1
          ? PADDING.left + PLOT_WIDTH / 2
          : PADDING.left + (index / (count - 1)) * PLOT_WIDTH;
      const revY = PADDING.top + PLOT_HEIGHT - (point.revenue / maxValue) * PLOT_HEIGHT;
      const expY = PADDING.top + PLOT_HEIGHT - (point.expenses / maxValue) * PLOT_HEIGHT;
      const ordY = PADDING.top + PLOT_HEIGHT - (point.orders / maxValue) * PLOT_HEIGHT;

      return { point, index, x, revY, expY, ordY };
    });
  }, [maxValue, points]);

  const selectedCoord =
    resolvedActiveIndex !== null && coordinates[resolvedActiveIndex]
      ? coordinates[resolvedActiveIndex]
      : (coordinates[coordinates.length - 1] ?? null);

  const baselineY = PADDING.top + PLOT_HEIGHT;
  const revenueLinePath = buildSmoothLinePath(
    coordinates.map((c) => ({ x: c.x, y: c.revY }))
  );
  const revenueAreaPath = buildAreaPath(
    coordinates.map((c) => ({ x: c.x, y: c.revY })),
    baselineY
  );
  const expensesLinePath = buildSmoothLinePath(
    coordinates.map((c) => ({ x: c.x, y: c.expY }))
  );

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="flex flex-col gap-3 pb-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <TrendingUp className="text-muted-foreground size-4" aria-hidden="true" />
            <CardTitle>Sales &amp; Revenue Trends</CardTitle>
          </div>
          <CardDescription>
            Compare gross sales revenue, operating expenses, and order volume over time.
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Tabs
            value={mode}
            onValueChange={(value) => {
              if (value === "financial" || value === "orders") {
                setMode(value);
              }
            }}
          >
            <TabsList>
              <TabsTrigger value="financial">Revenue</TabsTrigger>
              <TabsTrigger value="orders">Orders</TabsTrigger>
            </TabsList>
          </Tabs>

          <Tabs
            value={timeframe}
            onValueChange={(value) => {
              if (
                value === "7d" ||
                value === "30d" ||
                value === "90d" ||
                value === "12m"
              ) {
                setTimeframe(value);
                setActiveIndex(null);
              }
            }}
          >
            <TabsList>
              {(Object.keys(TIMEFRAME_LABELS) as TimeframeKey[]).map((key) => (
                <TabsTrigger key={key} value={key}>
                  {TIMEFRAME_LABELS[key]}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col justify-between gap-4">
        {points.length === 0 ? (
          <EmptyState
            compact
            icon={<BarChart3 className="size-5" aria-hidden="true" />}
            title="No sales trend history yet"
            description="Once orders or invoices are recorded in this workspace, revenue and expense trends will appear here."
          />
        ) : (
          <>
            <div className="bg-muted/30 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-xs">
              {selectedCoord ? (
                <>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span className="text-foreground font-semibold">
                      {selectedCoord.point.periodDetail}
                    </span>
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <span
                        aria-hidden="true"
                        className="size-2 rounded-full bg-(--chart-1)"
                      />
                      <span className="text-muted-foreground">Revenue:</span>
                      <span className="text-foreground font-medium">
                        {formatCurrency(selectedCoord.point.revenue, { currency })}
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <span
                        aria-hidden="true"
                        className="size-2 rounded-full bg-(--chart-3)"
                      />
                      <span className="text-muted-foreground">Expenses:</span>
                      <span className="text-foreground font-medium">
                        {formatCurrency(selectedCoord.point.expenses, { currency })}
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <span
                        aria-hidden="true"
                        className="size-2 rounded-full bg-(--chart-2)"
                      />
                      <span className="text-muted-foreground">Orders:</span>
                      <span className="text-foreground font-medium">
                        {formatNumber(selectedCoord.point.orders)}
                      </span>
                    </span>
                  </div>
                  <div className="text-muted-foreground tabular-nums">
                    Period net:{" "}
                    <span className="text-foreground font-medium">
                      {formatCurrency(
                        selectedCoord.point.revenue - selectedCoord.point.expenses,
                        { currency }
                      )}
                    </span>
                  </div>
                </>
              ) : null}
            </div>

            <div className="w-full overflow-x-auto">
              <svg
                role="img"
                aria-label={`${mode === "financial" ? "Revenue and expenses" : "Order volume"} chart for ${TIMEFRAME_LABELS[timeframe]}`}
                viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
                className="h-auto w-full min-w-130 select-none"
              >
                {yTicks.map((tick) => (
                  <g key={tick.value}>
                    <line
                      x1={PADDING.left}
                      x2={SVG_WIDTH - PADDING.right}
                      y1={tick.y}
                      y2={tick.y}
                      className="stroke-border"
                      strokeDasharray={tick.value === 0 ? undefined : "3 4"}
                      strokeWidth={1}
                    />
                    <text
                      x={PADDING.left - 8}
                      y={tick.y + 4}
                      textAnchor="end"
                      className="fill-muted-foreground font-mono text-[10px]"
                    >
                      {mode === "financial"
                        ? formatCompactCurrency(tick.value, currency)
                        : formatNumber(tick.value)}
                    </text>
                  </g>
                ))}

                {mode === "financial" ? (
                  <>
                    <path d={revenueAreaPath} fill="var(--chart-1)" fillOpacity={0.08} />
                    <path
                      d={expensesLinePath}
                      fill="none"
                      stroke="var(--chart-3)"
                      strokeWidth={2}
                      strokeDasharray="5 4"
                      strokeLinecap="round"
                    />
                    <path
                      d={revenueLinePath}
                      fill="none"
                      stroke="var(--chart-1)"
                      strokeWidth={2.5}
                      strokeLinecap="round"
                    />
                  </>
                ) : (
                  coordinates.map((coord) => {
                    const barWidth = Math.min(
                      36,
                      Math.max(14, PLOT_WIDTH / Math.max(coordinates.length * 1.8, 1))
                    );
                    const barHeight = Math.max(4, baselineY - coord.ordY);
                    const isSelected = selectedCoord?.index === coord.index;

                    return (
                      <rect
                        key={coord.point.label}
                        x={coord.x - barWidth / 2}
                        y={coord.ordY}
                        width={barWidth}
                        height={barHeight}
                        rx={5}
                        fill="var(--chart-2)"
                        fillOpacity={isSelected ? 1 : 0.72}
                      />
                    );
                  })
                )}

                {selectedCoord ? (
                  <line
                    x1={selectedCoord.x}
                    x2={selectedCoord.x}
                    y1={PADDING.top}
                    y2={baselineY}
                    className="stroke-border"
                    strokeWidth={1}
                  />
                ) : null}

                {coordinates.map((coord) => {
                  const isSelected = selectedCoord?.index === coord.index;
                  const hitWidth = PLOT_WIDTH / Math.max(coordinates.length, 1);

                  return (
                    <g key={coord.point.label}>
                      {mode === "financial" ? (
                        <>
                          <circle
                            cx={coord.x}
                            cy={coord.expY}
                            r={isSelected ? 4 : 2.5}
                            fill="var(--chart-3)"
                            className="stroke-card"
                            strokeWidth={1.5}
                          />
                          <circle
                            cx={coord.x}
                            cy={coord.revY}
                            r={isSelected ? 5 : 3}
                            fill="var(--chart-1)"
                            className="stroke-card"
                            strokeWidth={2}
                          />
                        </>
                      ) : null}

                      <text
                        x={coord.x}
                        y={SVG_HEIGHT - 10}
                        textAnchor="middle"
                        className={cn(
                          "text-[11px]",
                          isSelected
                            ? "fill-foreground font-semibold"
                            : "fill-muted-foreground"
                        )}
                      >
                        {coord.point.label}
                      </text>

                      <rect
                        x={coord.x - hitWidth / 2}
                        y={PADDING.top}
                        width={hitWidth}
                        height={PLOT_HEIGHT + 24}
                        fill="transparent"
                        className="cursor-pointer outline-none"
                        tabIndex={0}
                        role="button"
                        aria-label={`Inspect ${coord.point.periodDetail}: ${formatCurrency(
                          coord.point.revenue,
                          { currency }
                        )} revenue`}
                        onMouseEnter={() => setActiveIndex(coord.index)}
                        onFocus={() => setActiveIndex(coord.index)}
                        onClick={() => setActiveIndex(coord.index)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            setActiveIndex(coord.index);
                          }
                        }}
                      />
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-xs">
              <div className="text-muted-foreground flex flex-wrap items-center gap-4">
                <span>
                  {TIMEFRAME_LABELS[timeframe]} Total Revenue:{" "}
                  <strong className="text-foreground font-medium tabular-nums">
                    {formatCurrency(totals.revenue, { currency })}
                  </strong>
                </span>
                <span>
                  {TIMEFRAME_LABELS[timeframe]} Expenses:{" "}
                  <strong className="text-foreground font-medium tabular-nums">
                    {formatCurrency(totals.expenses, { currency })}
                  </strong>
                </span>
              </div>
              <span className="text-muted-foreground tabular-nums">
                Total Orders:{" "}
                <strong className="text-foreground font-medium">
                  {formatNumber(totals.orders)}
                </strong>
              </span>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
