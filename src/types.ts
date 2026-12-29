import type { CSSProperties, ReactNode } from "react";

export interface GridColumnSchema {
  id: string;
  /** Column width span out of GridContainer.columns (default 12) */
  span: number;
  /** Optional responsive span on medium screens */
  mdSpan?: number;
  /** Optional responsive span on small screens */
  smSpan?: number;
  /** Optional row height span or minHeight */
  rowSpan?: number;
  minHeight?: number | string;
  /** Optional metadata for SDUI / custom renderers */
  meta?: Record<string, unknown>;
}

export interface GridRowSchema {
  id: string;
  columns: GridColumnSchema[];
  gap?: number | string;
  minHeight?: number | string;
}

export interface GridLayoutSchema {
  version: number;
  columns: number;
  rows: GridRowSchema[];
}

export interface GridStorageAdapter {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem?: (key: string) => void;
}

export interface GridContainerProps {
  /** Unique persistence key for saving/restoring this page's grid layout */
  layoutKey?: string;
  /** Controlled layout schema */
  layout?: GridLayoutSchema;
  /** Initial layout schema (when not using declarative GridRow/GridColumn children) */
  defaultLayout?: GridLayoutSchema;
  /** Fires whenever rows/columns are dragged, re-aligned, or resized */
  onLayoutChange?: (layout: GridLayoutSchema, serializedKey: string) => void;
  /** Enable drag-and-drop reordering & resizing @default false */
  editable?: boolean;
  /** Allow dragging rows to reorder @default true */
  allowRowDrag?: boolean;
  /** Allow resizing column spans @default true */
  allowColumnResize?: boolean;
  /** Show row/column edit handles and dashed outlines when editable @default true */
  showEditHandles?: boolean;
  /** Persist layout to storage when layoutKey is provided @default true */
  persistLayout?: boolean;
  /** Slide/re-align items live while dragging over targets @default true */
  liveSlide?: boolean;
  /** Total grid columns per row @default 12 */
  columns?: number;
  /** Gap between columns/rows in px or CSS string @default 16 */
  gap?: number | string;
  /** Custom row gap (defaults to gap) */
  rowGap?: number | string;
  /** Optional storage adapter (defaults to window.localStorage) */
  storage?: GridStorageAdapter;
  /** Schema-driven item renderer (optional alternative to declarative GridRow/GridColumn children) */
  renderItem?: (column: GridColumnSchema, row: GridRowSchema) => ReactNode;
  /** Declarative GridRow / GridColumn children */
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
}

export interface GridRowProps {
  id: string;
  gap?: number | string;
  minHeight?: number | string;
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
}

export interface GridColumnProps {
  id: string;
  /** Column span out of total grid columns (1..12) @default 12 */
  span?: number;
  mdSpan?: number;
  smSpan?: number;
  rowSpan?: number;
  minHeight?: number | string;
  meta?: Record<string, unknown>;
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
}

export interface GridDragState {
  type: "row" | "column";
  id: string;
  sourceRowId?: string;
}

export interface GridContextValue {
  layout: GridLayoutSchema;
  layoutCode: string;
  editable: boolean;
  liveSlide: boolean;
  totalColumns: number;
  gap: number | string;
  dragState: GridDragState | null;
  setDragState: (state: GridDragState | null) => void;
  moveRow: (sourceRowId: string, targetRowId: string) => void;
  moveColumn: (
    sourceColId: string,
    targetRowId: string,
    targetColId?: string
  ) => void;
  updateColumnSpan: (colId: string, nextSpan: number) => void;
  resetLayout: () => void;
  applyLayoutKey: (serializedKey: string) => boolean;
}
