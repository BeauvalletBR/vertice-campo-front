import { describe, expect, it } from "vitest";

import { aggregateYieldGoalRows, buildYieldComparisonRowLayout } from "@/modules/rendimento/utils/dashboardReport";
import type { YieldComparisonExportRecord } from "@/modules/rendimento/utils/dashboardReport";
import type { TraceabilityMatrixRow } from "@/modules/rendimento/utils/traceabilityReport";

describe("rendimento dashboard weekly goal aggregation", () => {
  it("groups the same product by week and weights its yield by processed weight", () => {
    const rows = aggregateYieldGoalRows([
      {
        id: "test-1-product-1",
        testId: "test-1",
        productId: "product-1",
        hierarchyOrder: 1,
        week: "2026.43",
        standard: "CONTRA FILE MI",
        pieces: 20,
        referenceWeight: 200,
        productWeight: 16,
        yieldPercent: 8,
        goal: 8,
      },
      {
        id: "test-2-product-1",
        testId: "test-2",
        productId: "product-1",
        hierarchyOrder: 1,
        week: "2026.43",
        standard: "CONTRA FILE MI",
        pieces: 14,
        referenceWeight: 140,
        productWeight: 10.5,
        yieldPercent: 7.5,
        goal: 8,
      },
      {
        id: "test-3-product-1",
        testId: "test-3",
        productId: "product-1",
        hierarchyOrder: 1,
        week: "2026.44",
        standard: "CONTRA FILE MI",
        pieces: 10,
        referenceWeight: 100,
        productWeight: 8.1,
        yieldPercent: 8.1,
        goal: 8,
      },
    ]);

    expect(rows).toHaveLength(2);
    const week43 = rows.find((row) => row.week === "2026.43");
    expect(week43?.pieces).toBe(34);
    expect(week43?.yieldPercent).toBeCloseTo((26.5 / 340) * 100, 6);
    expect(week43?.difference).toBeCloseTo(8 - (26.5 / 340) * 100, 6);
  });
});

const comparisonRecord = (
  testNumber: number,
  rows: TraceabilityMatrixRow[],
): YieldComparisonExportRecord => ({
  testNumber,
  date: `2026-11-${testNumber}`,
  productName: "FRALDA SUJA",
  bandName: "Todas",
  bandColor: "#173D6E",
  matrix: { id: String(testNumber), title: "Fralda", pieceOrders: [1], rows },
  visiblePieceIndexes: [0],
  referenceValues: [50],
});

describe("rendimento dashboard comparison export layout", () => {
  it("aligns equal products even when another test has extra intermediate rows", () => {
    const input: TraceabilityMatrixRow = { id: "input", comparisonKey: "input", label: "PESO DA ENTRADA", kind: "input", values: [50], total: 50, yieldPercent: null };
    const dirty: TraceabilityMatrixRow = { id: "dirty", comparisonKey: "product|dirty|0", productId: "dirty", label: "FRALDA SUJA", kind: "product", values: [2], total: 2, yieldPercent: 4 };
    const clean: TraceabilityMatrixRow = { id: "clean", comparisonKey: "final|clean|2", productId: "clean", label: "FRALDA UK", kind: "final", values: [1.5], total: 1.5, yieldPercent: 3 };
    const extraDiscard: TraceabilityMatrixRow = { id: "discard", comparisonKey: "discard|dirty|RECORTE|1", label: "Recorte", kind: "discard", depth: 1, values: [0.2], total: 0.2, yieldPercent: null };

    const layout = buildYieldComparisonRowLayout([
      comparisonRecord(1, [input, dirty, clean]),
      comparisonRecord(2, [input, dirty, extraDiscard, clean]),
    ]);

    expect(layout.map((row) => row.definition.label)).toEqual([
      "PESO DA ENTRADA",
      "FRALDA SUJA",
      "Recorte",
      "FRALDA UK",
    ]);
    expect(layout.find((row) => row.definition.label === "FRALDA UK")?.rowsByRecord)
      .toEqual([clean, clean]);
  });
});
