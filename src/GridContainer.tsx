"use client";

import React, {
  Children,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  deserializeLayout,
  moveColumnInLayout,
  reconcileLayout,
  reorderRowsInLayout,
  serializeLayout,
  updateColumnSpanInLayout,
} from "./layoutUtils";
import type {
  GridColumnProps,
  GridColumnSchema,
  GridContainerProps,
  GridContextValue,
  GridDragState,
  GridLayoutSchema,
  GridRowProps,
  GridRowSchema,
  GridStorageAdapter,
} from "./types";

const GridContext = createContext<GridContextValue | null>(null);

export function useGridLayout(): GridContextValue {
  const ctx = useContext(GridContext);
  if (!ctx) {
    throw new Error("useGridLayout must be used within a <GridContainer />");
  }
  return ctx;
}

const defaultStorage: GridStorageAdapter = {
  getItem: (key) => {
    if (typeof window === "undefined") return null;
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem: (key, value) => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore quota / privacy errors
    }
  },
  removeItem: (key) => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore errors
    }
  },
};

function toCssSize(value: number | string | undefined): string | undefined {
  if (value === undefined) return undefined;
  return typeof value === "number" ? `${value}px` : value;
}

interface ExtractedDeclarativeTree {
  baseLayout: GridLayoutSchema;
  colElements: Map<string, React.ReactElement<GridColumnProps>>;
  rowPropsMap: Map<string, GridRowProps>;
  extraChildren: React.ReactNode[];
}

function isGridRowElement(node: React.ReactNode): node is React.ReactElement<GridRowProps> {
  if (!isValidElement<GridRowProps>(node)) return false;
  const type = node.type as { displayName?: string };
  return type?.displayName === "GridRow" || Boolean(node.props?.id);
}

function extractDeclarativeTree(
  children: React.ReactNode,
  totalColumns: number
): ExtractedDeclarativeTree {
  const rows: GridRowSchema[] = [];
  const colElements = new Map<string, React.ReactElement<GridColumnProps>>();
  const rowPropsMap = new Map<string, GridRowProps>();
  const extraChildren: React.ReactNode[] = [];

  Children.forEach(children, (rowChild, rowIdx) => {
    if (!isGridRowElement(rowChild)) {
      if (rowChild !== null && rowChild !== undefined && rowChild !== false) {
        extraChildren.push(rowChild);
      }
      return;
    }
    const rowId = rowChild.props.id || `row-${rowIdx}`;
    rowPropsMap.set(rowId, rowChild.props);

    const cols: GridColumnSchema[] = [];
    Children.forEach(rowChild.props.children, (colChild, colIdx) => {
      if (!isValidElement<GridColumnProps>(colChild)) return;
      const colId = colChild.props.id || `${rowId}-col-${colIdx}`;
      colElements.set(colId, colChild);
      cols.push({
        id: colId,
        span: colChild.props.span ?? totalColumns,
        mdSpan: colChild.props.mdSpan,
        smSpan: colChild.props.smSpan,
        rowSpan: colChild.props.rowSpan,
        minHeight: colChild.props.minHeight,
        meta: colChild.props.meta,
      });
    });

    rows.push({
      id: rowId,
      gap: rowChild.props.gap,
      minHeight: rowChild.props.minHeight,
      columns: cols,
    });
  });

  return {
    baseLayout: {
      version: 1,
      columns: totalColumns,
      rows,
    },
    colElements,
    rowPropsMap,
    extraChildren,
  };
}

export function GridContainer({
  layoutKey,
  layout: controlledLayout,
  defaultLayout,
  onLayoutChange,
  editable = false,
  allowRowDrag = true,
  allowColumnResize = true,
  showEditHandles = true,
  persistLayout = true,
  liveSlide = true,
  columns = 12,
  gap = 16,
  rowGap,
  storage = defaultStorage,
  renderItem,
  children,
  className = "",
  style,
}: GridContainerProps) {
  const { baseLayout, colElements, rowPropsMap, extraChildren } = useMemo(() => {
    if (children) {
      return extractDeclarativeTree(children, columns);
    }
    return {
      baseLayout: defaultLayout ?? { version: 1, columns, rows: [] },
      colElements: new Map<string, React.ReactElement<GridColumnProps>>(),
      rowPropsMap: new Map<string, GridRowProps>(),
      extraChildren: [] as React.ReactNode[],
    };
  }, [children, defaultLayout, columns]);

  const [internalLayout, setInternalLayout] = useState<GridLayoutSchema>(baseLayout);
  const [dragState, setDragState] = useState<GridDragState | null>(null);
  const [dragOverRowId, setDragOverRowId] = useState<string | null>(null);
  const [dragOverColId, setDragOverColId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const prevRectsRef = useRef<Map<string, DOMRect>>(new Map());
  const dragSnapshotRef = useRef<GridLayoutSchema | null>(null);
  const didDropRef = useRef<boolean>(false);
  const lastSlideTargetRef = useRef<string | null>(null);
  const dragStateRef = useRef<GridDragState | null>(null);
  dragStateRef.current = dragState;

  const baseStructureKey = useMemo(
    () =>
      baseLayout.rows
        .map((r) => `${r.id}:${r.columns.map((c) => `${c.id}@${c.span}`).join(",")}`)
        .join("|"),
    [baseLayout]
  );
  const baseLayoutRef = useRef(baseLayout);
  baseLayoutRef.current = baseLayout;

  // Hydrate persisted layout from layoutKey before paint, only when layoutKey or structure changes
  const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;
  useIsoLayoutEffect(() => {
    if (controlledLayout) return;
    const currentBase = baseLayoutRef.current;
    if (!persistLayout || !layoutKey) {
      const nextCode = serializeLayout(currentBase);
      setInternalLayout((prev) => (serializeLayout(prev) === nextCode ? prev : currentBase));
      return;
    }
    const raw = storage.getItem(layoutKey);
    const next = (() => {
      if (!raw) return currentBase;
      const parsed = deserializeLayout(raw);
      return parsed ? reconcileLayout(parsed, currentBase) : currentBase;
    })();
    const nextCode = serializeLayout(next);
    setInternalLayout((prev) => (serializeLayout(prev) === nextCode ? prev : next));
  }, [layoutKey, controlledLayout, persistLayout, storage, baseStructureKey]);

  const activeLayout = controlledLayout ?? internalLayout;
  const layoutCode = useMemo(() => serializeLayout(activeLayout), [activeLayout]);

  // Smooth FLIP animation when rows/columns shift positions (when liveSlide is enabled)
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || typeof window === "undefined") return;

    const elements = container.querySelectorAll<HTMLElement>("[data-dg-row], [data-dg-col]");
    const nextRects = new Map<string, DOMRect>();

    elements.forEach((el) => {
      const rowKey = el.dataset.dgRow ? `row:${el.dataset.dgRow}` : null;
      const colKey = el.dataset.dgCol ? `col:${el.dataset.dgCol}` : null;
      const key = rowKey ?? colKey;
      if (!key) return;

      const newRect = el.getBoundingClientRect();
      nextRects.set(key, newRect);

      if (!liveSlide) return;
      const currentDrag = dragStateRef.current;
      // Avoid double-transform: when dragging a row, animate rows only; when dragging a column, animate columns only
      if (currentDrag?.type === "row" && colKey) return;
      if (currentDrag?.type === "column" && rowKey) return;

      if (
        currentDrag &&
        ((rowKey && currentDrag.type === "row" && currentDrag.id === el.dataset.dgRow) ||
          (colKey && currentDrag.type === "column" && currentDrag.id === el.dataset.dgCol))
      ) {
        return;
      }

      const prevRect = prevRectsRef.current.get(key);
      if (!prevRect) return;

      const dx = prevRect.left - newRect.left;
      const dy = prevRect.top - newRect.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;

      el.style.transition = "none";
      el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;

      // Force reflow then animate to target position
      void el.offsetWidth;
      el.style.transition = "transform 240ms cubic-bezier(0.22, 1, 0.36, 1)";
      el.style.transform = "translate3d(0, 0, 0)";
    });

    prevRectsRef.current = nextRects;
  }, [layoutCode, liveSlide]);

  const commitLayout = useCallback(
    (next: GridLayoutSchema) => {
      if (!controlledLayout) {
        setInternalLayout(next);
      }
      const code = serializeLayout(next);
      if (persistLayout && layoutKey) {
        storage.setItem(layoutKey, code);
      }
      onLayoutChange?.(next, code);
    },
    [controlledLayout, persistLayout, layoutKey, storage, onLayoutChange]
  );

  const moveRow = useCallback(
    (sourceRowId: string, targetRowId: string) => {
      commitLayout(reorderRowsInLayout(activeLayout, sourceRowId, targetRowId));
    },
    [activeLayout, commitLayout]
  );

  const moveColumn = useCallback(
    (sourceColId: string, targetRowId: string, targetColId?: string) => {
      commitLayout(
        moveColumnInLayout(activeLayout, sourceColId, targetRowId, targetColId)
      );
    },
    [activeLayout, commitLayout]
  );

  const updateColumnSpan = useCallback(
    (colId: string, nextSpan: number) => {
      commitLayout(updateColumnSpanInLayout(activeLayout, colId, nextSpan));
    },
    [activeLayout, commitLayout]
  );

  const resetLayout = useCallback(() => {
    if (layoutKey) {
      storage.removeItem?.(layoutKey);
    }
    commitLayout(baseLayout);
  }, [layoutKey, storage, commitLayout, baseLayout]);

  const applyLayoutKey = useCallback(
    (serializedKey: string): boolean => {
      const parsed = deserializeLayout(serializedKey);
      if (!parsed) return false;
      commitLayout(reconcileLayout(parsed, baseLayout));
      return true;
    },
    [commitLayout, baseLayout]
  );

  const contextValue = useMemo<GridContextValue>(
    () => ({
      layout: activeLayout,
      layoutCode,
      editable,
      liveSlide,
      totalColumns: columns,
      gap,
      dragState,
      setDragState,
      moveRow,
      moveColumn,
      updateColumnSpan,
      resetLayout,
      applyLayoutKey,
    }),
    [
      activeLayout,
      layoutCode,
      editable,
      liveSlide,
      columns,
      gap,
      dragState,
      moveRow,
      moveColumn,
      updateColumnSpan,
      resetLayout,
      applyLayoutKey,
    ]
  );

  const clearDrag = (restoreIfCancelled = false) => {
    if (
      restoreIfCancelled &&
      liveSlide &&
      !didDropRef.current &&
      dragSnapshotRef.current &&
      !controlledLayout
    ) {
      setInternalLayout(dragSnapshotRef.current);
    }
    dragSnapshotRef.current = null;
    didDropRef.current = false;
    lastSlideTargetRef.current = null;
    setDragState(null);
    setDragOverRowId(null);
    setDragOverColId(null);
  };

  return (
    <GridContext.Provider value={contextValue}>
      <div
        ref={containerRef}
        className={`dg-container ${editable ? "dg-editable" : ""} ${
          editable && !showEditHandles ? "dg-no-handles" : ""
        } ${liveSlide ? "dg-live-slide" : ""} ${className}`}
        style={{
          ["--dg-cols" as string]: columns,
          ["--dg-gap" as string]: toCssSize(gap),
          ["--dg-row-gap" as string]: toCssSize(rowGap ?? gap),
          ...style,
        }}
      >
        {extraChildren.length > 0 && extraChildren}
        {activeLayout.rows.map((row) => {
          const rProps = rowPropsMap.get(row.id);
          const isRowDropTarget =
            editable && dragState?.type === "row" && dragOverRowId === row.id && dragState.id !== row.id;
          const isColRowDropTarget =
            editable && dragState?.type === "column" && dragOverRowId === row.id && !dragOverColId;

          return (
            <div
              key={row.id}
              data-dg-row={row.id}
              className={`dg-row-wrapper ${isRowDropTarget ? "dg-row-drop-target" : ""} ${
                isColRowDropTarget ? "dg-row-col-drop-target" : ""
              } ${rProps?.className ?? ""}`}
              style={rProps?.style}
              onDragOver={(e) => {
                if (!editable || !dragState) return;
                e.preventDefault();
                setDragOverRowId(row.id);

                if (liveSlide && !controlledLayout) {
                  if (dragState.type === "row" && dragState.id !== row.id) {
                    const key = `row:${dragState.id}->${row.id}`;
                    if (lastSlideTargetRef.current !== key) {
                      lastSlideTargetRef.current = key;
                      setInternalLayout((prev) =>
                        reorderRowsInLayout(prev, dragState.id, row.id)
                      );
                    }
                  } else if (
                    dragState.type === "column" &&
                    !row.columns.some((c) => c.id === dragState.id)
                  ) {
                    const key = `col-row:${dragState.id}->${row.id}`;
                    if (lastSlideTargetRef.current !== key) {
                      lastSlideTargetRef.current = key;
                      setInternalLayout((prev) =>
                        moveColumnInLayout(prev, dragState.id, row.id)
                      );
                    }
                  }
                }
              }}
              onDragLeave={() => {
                if (dragOverRowId === row.id) setDragOverRowId(null);
              }}
              onDrop={(e) => {
                if (!editable || !dragState) return;
                e.preventDefault();
                didDropRef.current = true;
                if (liveSlide && !controlledLayout) {
                  commitLayout(activeLayout);
                } else if (dragState.type === "row") {
                  moveRow(dragState.id, row.id);
                } else if (dragState.type === "column") {
                  moveColumn(dragState.id, row.id);
                }
                clearDrag(false);
              }}
            >
              {editable && allowRowDrag && showEditHandles && (
                <div
                  className="dg-row-bar"
                  draggable
                  onDragStart={(e) => {
                    e.stopPropagation();
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", row.id);
                    const rowWrapperEl = e.currentTarget.closest<HTMLElement>("[data-dg-row]");
                    if (rowWrapperEl && typeof e.dataTransfer.setDragImage === "function") {
                      e.dataTransfer.setDragImage(rowWrapperEl, 24, 18);
                    }
                    dragSnapshotRef.current = activeLayout;
                    didDropRef.current = false;
                    lastSlideTargetRef.current = null;
                    setDragState({ type: "row", id: row.id });
                  }}
                  onDragEnd={() => clearDrag(true)}
                  title="Drag row to reorder"
                >
                  <span className="dg-drag-grip" aria-hidden="true">
                    ⋮⋮
                  </span>
                  <span className="dg-row-label">Row: {row.id}</span>
                </div>
              )}

              <div
                className="dg-row"
                style={{
                  ["--dg-gap" as string]: toCssSize(row.gap ?? gap),
                  minHeight: toCssSize(row.minHeight),
                }}
              >
                {row.columns.map((col) => {
                  const colEl = colElements.get(col.id);
                  const colProps = colEl?.props;
                  const isColDropTarget =
                    editable &&
                    dragState?.type === "column" &&
                    dragOverColId === col.id &&
                    dragState.id !== col.id;
                  const isDraggingThis =
                    editable && dragState?.type === "column" && dragState.id === col.id;

                  return (
                    <div
                      key={col.id}
                      data-dg-col={col.id}
                      draggable={editable}
                      onDragStart={(e) => {
                        if (!editable) return;
                        e.stopPropagation();
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", col.id);
                        dragSnapshotRef.current = activeLayout;
                        didDropRef.current = false;
                        lastSlideTargetRef.current = null;
                        setDragState({
                          type: "column",
                          id: col.id,
                          sourceRowId: row.id,
                        });
                      }}
                      onDragOver={(e) => {
                        if (!editable || dragState?.type !== "column") return;
                        e.preventDefault();
                        e.stopPropagation();
                        setDragOverRowId(row.id);
                        setDragOverColId(col.id);

                        if (liveSlide && !controlledLayout && dragState.id !== col.id) {
                          const key = `col:${dragState.id}->${row.id}:${col.id}`;
                          if (lastSlideTargetRef.current !== key) {
                            lastSlideTargetRef.current = key;
                            setInternalLayout((prev) =>
                              moveColumnInLayout(prev, dragState.id, row.id, col.id)
                            );
                          }
                        }
                      }}
                      onDragLeave={(e) => {
                        e.stopPropagation();
                        if (dragOverColId === col.id) setDragOverColId(null);
                      }}
                      onDrop={(e) => {
                        if (!editable || dragState?.type !== "column") return;
                        e.preventDefault();
                        e.stopPropagation();
                        didDropRef.current = true;
                        if (liveSlide && !controlledLayout) {
                          commitLayout(activeLayout);
                        } else {
                          moveColumn(dragState.id, row.id, col.id);
                        }
                        clearDrag(false);
                      }}
                      onDragEnd={() => clearDrag(true)}
                      className={`dg-col ${isColDropTarget ? "dg-col-drop-target" : ""} ${
                        isDraggingThis ? "dg-col-dragging" : ""
                      } ${colProps?.className ?? ""}`}
                      style={{
                        ["--dg-span" as string]: col.span,
                        ["--dg-md-span" as string]: col.mdSpan ?? col.span,
                        ["--dg-sm-span" as string]: col.smSpan ?? columns,
                        gridRow: col.rowSpan ? `span ${col.rowSpan}` : undefined,
                        minHeight: toCssSize(col.minHeight),
                        ...colProps?.style,
                      }}
                    >
                      {editable && showEditHandles && (
                        <div className="dg-col-controls">
                          <span className="dg-col-handle" title="Drag column to move">
                            ⋮⋮ {col.id}
                          </span>
                          {allowColumnResize && (
                            <div className="dg-span-controls">
                              <button
                                type="button"
                                className="dg-span-btn"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  updateColumnSpan(col.id, col.span - 1);
                                }}
                                disabled={col.span <= 1}
                                title="Decrease column span"
                              >
                                −
                              </button>
                              <span className="dg-span-value">{col.span}/{columns}</span>
                              <button
                                type="button"
                                className="dg-span-btn"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  updateColumnSpan(col.id, col.span + 1);
                                }}
                                disabled={col.span >= columns}
                                title="Increase column span"
                              >
                                +
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      <div className="dg-col-content">
                        {renderItem ? renderItem(col, row) : colProps?.children}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </GridContext.Provider>
  );
}
