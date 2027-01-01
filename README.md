# @kherajsuthar/dynamic-grid

Headless, drag-and-drop, persistent 12-column dynamic grid layout system (`GridContainer`, `GridRow`, `GridColumn`) for **React.js**, **Next.js**, and **Electron.js**.

This package provides **pure grid structure only** (no UI opinions) — render any components inside `GridColumn`, drag rows or columns to re-align them, resize column spans, and persist/restore the layout automatically using a `layoutKey`.

![@kherajsuthar/dynamic-grid Preview](https://cdn.jsdelivr.net/npm/@kherajsuthar/dynamic-grid/assets/preview.jpg)

## Installation

```bash
npm i @kherajsuthar/dynamic-grid
```

## Quick Start

```tsx
import { GridContainer, GridRow, GridColumn } from "@kherajsuthar/dynamic-grid";
import "@kherajsuthar/dynamic-grid/styles.css";

export function HomeLayout() {
  return (
    <GridContainer
      layoutKey="home-sdui-v1"
      editable={true}
      onLayoutChange={(layout, layoutKey) => {
        console.log("Saved layout key:", layoutKey);
      }}
    >
      <GridRow id="row-hero">
        <GridColumn id="banner" span={8}>
          <YourBanner />
        </GridColumn>
        <GridColumn id="stats" span={4}>
          <YourStats />
        </GridColumn>
      </GridRow>

      <GridRow id="row-modules">
        <GridColumn id="jobs" span={4}><YourJobs /></GridColumn>
        <GridColumn id="hospitals" span={4}><YourHospitals /></GridColumn>
        <GridColumn id="academies" span={4}><YourAcademies /></GridColumn>
      </GridRow>
    </GridContainer>
  );
}
```

## Features
- **Declarative Components**: `GridContainer`, `GridRow`, `GridColumn`.
- **Drag & Move Rows and Columns**: Reorder rows vertically or drag columns within a row or across different rows.
- **Variable Column Sizes**: Any `span` (`1..12`), responsive `mdSpan` / `smSpan`, and `rowSpan` / `minHeight`.
- **Automatic Layout Key Persistence**: Saves & restores exact row/column order and spans via `layoutKey` (`localStorage` or custom `storage` adapter), plus `serializeLayout` / `deserializeLayout` and `useGridLayout()`.
