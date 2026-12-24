"use client";

import React from "react";
import type { GridColumnProps } from "./types";

/**
 * Declarative column marker used inside <GridRow>.
 * Renders children cleanly with structural grid span only (zero UI opinions).
 */
export function GridColumn({
  id,
  span = 12,
  mdSpan,
  smSpan,
  rowSpan,
  minHeight,
  children,
  className = "",
  style,
}: GridColumnProps) {
  return (
    <div
      data-dg-col={id}
      className={`dg-col ${className}`}
      style={{
        ["--dg-span" as string]: span,
        ["--dg-md-span" as string]: mdSpan ?? span,
        ["--dg-sm-span" as string]: smSpan ?? 12,
        gridRow: rowSpan ? `span ${rowSpan}` : undefined,
        minHeight:
          minHeight !== undefined
            ? typeof minHeight === "number"
              ? `${minHeight}px`
              : minHeight
            : undefined,
        ...style,
      }}
    >
      {children}
    </div>
  );
}
