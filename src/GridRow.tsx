"use client";

import React from "react";
import type { GridRowProps } from "./types";

/**
 * Declarative row marker used inside <GridContainer>.
 * Also works standalone as a 12-column CSS grid row.
 */
export function GridRow({
  id,
  gap,
  minHeight,
  children,
  className = "",
  style,
}: GridRowProps) {
  return (
    <div
      data-dg-row={id}
      className={`dg-row ${className}`}
      style={{
        ...(gap !== undefined
          ? { ["--dg-gap" as string]: typeof gap === "number" ? `${gap}px` : gap }
          : {}),
        ...(minHeight !== undefined
          ? { minHeight: typeof minHeight === "number" ? `${minHeight}px` : minHeight }
          : {}),
        ...style,
      }}
    >
      {children}
    </div>
  );
}

GridRow.displayName = "GridRow";
