import type { GridColumnSchema, GridLayoutSchema, GridRowSchema } from "./types";

const COMPACT_PREFIX = "dg1:";

/**
 * Serializes a GridLayoutSchema into a compact, deterministic layout key string
 * that can be stored in localStorage, URL, or database and re-applied later.
 */
export function serializeLayout(layout: GridLayoutSchema): string {
  const compact = {
    v: layout.version,
    c: layout.columns,
    r: layout.rows.map((row) => ({
      i: row.id,
      k: row.columns.map((col) => ({
        i: col.id,
        s: col.span,
        ...(col.mdSpan !== undefined ? { m: col.mdSpan } : {}),
        ...(col.smSpan !== undefined ? { sm: col.smSpan } : {}),
        ...(col.rowSpan !== undefined ? { rs: col.rowSpan } : {}),
        ...(col.minHeight !== undefined ? { mh: col.minHeight } : {}),
      })),
    })),
  };
  return `${COMPACT_PREFIX}${JSON.stringify(compact)}`;
}

/**
 * Parses either a compact `dg1:...` layout key or a raw JSON GridLayoutSchema string.
 */
export function deserializeLayout(raw: string): GridLayoutSchema | null {
  if (!raw || typeof raw !== "string") return null;
  try {
    if (raw.startsWith(COMPACT_PREFIX)) {
      const parsed = JSON.parse(raw.slice(COMPACT_PREFIX.length)) as {
        v?: number;
        c?: number;
        r?: Array<{
          i: string;
          k: Array<{
            i: string;
            s: number;
            m?: number;
            sm?: number;
            rs?: number;
            mh?: number | string;
          }>;
        }>;
      };
      if (!Array.isArray(parsed.r)) return null;
      return {
        version: parsed.v ?? 1,
        columns: parsed.c ?? 12,
        rows: parsed.r.map((row) => ({
          id: String(row.i),
          columns: Array.isArray(row.k)
            ? row.k.map((col) => ({
                id: String(col.i),
                span: Number(col.s) || 12,
                ...(col.m !== undefined ? { mdSpan: col.m } : {}),
                ...(col.sm !== undefined ? { smSpan: col.sm } : {}),
                ...(col.rs !== undefined ? { rowSpan: col.rs } : {}),
                ...(col.mh !== undefined ? { minHeight: col.mh } : {}),
              }))
            : [],
        })),
      };
    }

    const parsed = JSON.parse(raw) as GridLayoutSchema;
    if (!parsed || !Array.isArray(parsed.rows)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Reconciles a persisted layout with the current code-defined base layout:
 * - Preserves saved row order, column-to-row placements, and column spans
 * - Drops columns that no longer exist in code
 * - Appends any newly added columns from code into their default row (or a new row)
 */
export function reconcileLayout(
  saved: GridLayoutSchema,
  base: GridLayoutSchema
): GridLayoutSchema {
  const baseColMap = new Map<string, GridColumnSchema>();
  const baseRowMap = new Map<string, GridRowSchema>();

  base.rows.forEach((row) => {
    baseRowMap.set(row.id, row);
    row.columns.forEach((col) => {
      baseColMap.set(col.id, col);
    });
  });

  const usedColIds = new Set<string>();
  const reconciledRows: GridRowSchema[] = [];

  saved.rows.forEach((savedRow) => {
    const baseRow = baseRowMap.get(savedRow.id);
    const cols: GridColumnSchema[] = [];
    savedRow.columns.forEach((savedCol) => {
      const baseCol = baseColMap.get(savedCol.id);
      if (!baseCol || usedColIds.has(savedCol.id)) return;
      usedColIds.add(savedCol.id);
      cols.push({
        ...baseCol,
        span: savedCol.span ?? baseCol.span,
        mdSpan: savedCol.mdSpan ?? baseCol.mdSpan,
        smSpan: savedCol.smSpan ?? baseCol.smSpan,
        rowSpan: savedCol.rowSpan ?? baseCol.rowSpan,
      });
    });

    if (cols.length > 0) {
      reconciledRows.push({
        id: savedRow.id,
        gap: baseRow?.gap ?? savedRow.gap,
        minHeight: baseRow?.minHeight ?? savedRow.minHeight,
        columns: cols,
      });
    }
  });

  // Append any new columns from base that weren't in saved layout
  base.rows.forEach((baseRow) => {
    const missingCols = baseRow.columns.filter((c) => !usedColIds.has(c.id));
    if (missingCols.length === 0) return;
    missingCols.forEach((c) => usedColIds.add(c.id));

    const existingTarget = reconciledRows.find((r) => r.id === baseRow.id);
    if (existingTarget) {
      existingTarget.columns.push(...missingCols);
    } else {
      reconciledRows.push({
        ...baseRow,
        columns: [...missingCols],
      });
    }
  });

  return {
    version: base.version,
    columns: base.columns,
    rows: reconciledRows,
  };
}

export function reorderRowsInLayout(
  layout: GridLayoutSchema,
  sourceRowId: string,
  targetRowId: string
): GridLayoutSchema {
  if (sourceRowId === targetRowId) return layout;
  const fromIdx = layout.rows.findIndex((r) => r.id === sourceRowId);
  const toIdx = layout.rows.findIndex((r) => r.id === targetRowId);
  if (fromIdx === -1 || toIdx === -1) return layout;

  const nextRows = [...layout.rows];
  const [moved] = nextRows.splice(fromIdx, 1);
  nextRows.splice(toIdx, 0, moved);
  return { ...layout, rows: nextRows };
}

export function moveColumnInLayout(
  layout: GridLayoutSchema,
  sourceColId: string,
  targetRowId: string,
  targetColId?: string
): GridLayoutSchema {
  if (sourceColId === targetColId) return layout;

  let movingCol: GridColumnSchema | null = null;
  let sourceRowId: string | null = null;
  let sourceIndexInRow = -1;
  let targetIndexInOriginalRow = -1;

  layout.rows.forEach((row) => {
    const sIdx = row.columns.findIndex((c) => c.id === sourceColId);
    if (sIdx !== -1) {
      movingCol = row.columns[sIdx];
      sourceRowId = row.id;
      sourceIndexInRow = sIdx;
    }
    if (row.id === targetRowId && targetColId) {
      targetIndexInOriginalRow = row.columns.findIndex((c) => c.id === targetColId);
    }
  });

  if (!movingCol) return layout;
  const colToInsert: GridColumnSchema = movingCol;
  const isMovingForwardInSameRow =
    sourceRowId === targetRowId &&
    targetIndexInOriginalRow !== -1 &&
    sourceIndexInRow < targetIndexInOriginalRow;

  const rowsWithoutSource = layout.rows.map((row) => {
    if (row.id !== sourceRowId) return row;
    return {
      ...row,
      columns: row.columns.filter((c) => c.id !== sourceColId),
    };
  });

  const nextRows = rowsWithoutSource
    .map((row) => {
      if (row.id !== targetRowId) return row;
      const nextCols = [...row.columns];
      if (targetColId) {
        const targetIdx = nextCols.findIndex((c) => c.id === targetColId);
        if (targetIdx !== -1) {
          const insertAt = isMovingForwardInSameRow ? targetIdx + 1 : targetIdx;
          nextCols.splice(insertAt, 0, colToInsert);
          return { ...row, columns: nextCols };
        }
      }
      nextCols.push(colToInsert);
      return { ...row, columns: nextCols };
    })
    .filter((row) => row.columns.length > 0);

  return { ...layout, rows: nextRows };
}

export function updateColumnSpanInLayout(
  layout: GridLayoutSchema,
  colId: string,
  nextSpan: number
): GridLayoutSchema {
  const clamped = Math.max(1, Math.min(layout.columns, Math.round(nextSpan)));
  return {
    ...layout,
    rows: layout.rows.map((row) => ({
      ...row,
      columns: row.columns.map((col) =>
        col.id === colId ? { ...col, span: clamped } : col
      ),
    })),
  };
}
