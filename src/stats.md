---
title: Statistics
toc: false
---

# Statistics

```js
import {yearlyChart, donut, deadChart, survivalChart} from "./components/charts.js";
import {makeColors} from "./components/colors.js";

const meta = await FileAttachment("data/meta.json").json();
const colors = makeColors(meta);
const yearly = Array.from(await FileAttachment("data/yearly.parquet").parquet(), (d) => ({
  year: d.year, country: d.country, operator_group: d.operator_group, purpose: d.purpose,
  launched: d.launched, in_orbit: d.in_orbit_end_of_year}));
const breakdowns = Array.from(await FileAttachment("data/breakdowns.parquet").parquet(), (d) => ({
  dimension: d.dimension, name: d.name, in_orbit: Number(d.in_orbit), all_time: Number(d.all_time)}));
const sats = Array.from(await FileAttachment("data/satellites.parquet").parquet(), (d) => ({
  country: d.country, operator: d.operator, purpose: d.purpose, orbit_class: d.orbit_class, status: d.status,
  alt: d.perigee_km == null ? null : (d.perigee_km + d.apogee_km) / 2, launchYear: +d.launch_date.slice(0, 4),
  launchDay: d.launch_day, decayDay: d.decay_day, decayed: d.decay_day !== meta.no_decay_day}));
```

<div class="chart-card">

## Satellites through the years

<p class="note">Stacked bars per year. Hover a year for its breakdown; click a legend entry to isolate it. Colours match the globe.</p>

```js
const metric = view(Inputs.radio(new Map([["Launched per year", "launched"], ["In orbit at year end", "in_orbit"]]), {value: "launched", label: "Metric"}));
const colorBy = view(Inputs.radio(new Map([["Country", "country"], ["Company", "company"]]), {value: "country", label: "Color by"}));
const topN = view(Inputs.range([3, 14], {value: 8, step: 1, label: "Top N"}));
```

```js
const isolated = Mutable(null);
const setIsolated = (v) => (isolated.value = v);
```

```js
// changing what the colours mean clears any isolation
colorBy; metric; topN;
setIsolated(null);
```

```js
display(yearlyChart({
  yearly, metric, colorBy, topN, isolated, onIsolate: setIsolated, width,
  palette: colorBy === "country" ? meta.palettes.country : meta.palettes.operator_group
}));
```

</div>

<div class="chart-card">

## Who owns what

<p class="note">Share of satellites by company, country or purpose. Slices beyond the top N are grouped as “Other”.</p>

```js
const dim = view(Inputs.radio(new Map([["Company", "operator_group"], ["Country", "country"], ["Purpose", "purpose"]]), {value: "operator_group", label: "Break down by"}));
const scope = view(Inputs.radio(new Map([["In orbit today", "in_orbit"], ["All-time", "all_time"]]), {value: "in_orbit", label: "Count"}));
const pieN = view(Inputs.range([3, 14], {value: 8, step: 1, label: "Top N slices"}));
```

```js
const paletteFor = {operator_group: meta.palettes.operator_group, country: meta.palettes.country, purpose: meta.palettes.purpose}[dim];
display(donut({
  rows: breakdowns.filter((d) => d.dimension === dim).map((d) => ({name: d.name, value: d[scope]})),
  colorOf: (n) => paletteFor[n] ?? paletteFor.Other ?? "#6b7280",
  topN: pieN, label: `${scope === "in_orbit" ? "In orbit today" : "All-time"} by ${dim}`
}));
```

</div>

<div class="chart-card">

## Where the dead satellites are

<p class="note">Satellites in orbit today by altitude: inactive ones to the left of the centre line, working ones to the right. The column on the right is the share of each band that is inactive. Dead satellites gather just above the geostationary belt (GEO), where old ones are moved at the end of their life to free their slot. SpaceX is hidden by default; its 11,000+ active Starlinks at 400–600 km would shrink everything else to slivers. Hover a bar for its count.</p>

```js
const deadColorBy = view(Inputs.radio(new Map([["Purpose", "purpose"], ["Country", "country"]]), {value: "purpose", label: "Color by"}));
const deadHideSpaceX = view(Inputs.toggle({label: "Hide SpaceX", value: true}));
```

```js
display(deadChart({sats, colorBy: deadColorBy, hideSpaceX: deadHideSpaceX, palette: meta.palettes[deadColorBy], width}));
```

</div>

<div class="chart-card">

## How long satellites stay up

<p class="note">The share of satellites still in orbit a given number of years after launch. This measures staying up, not working: dead satellites count as long as they have not come down. Satellites still in orbit are handled as survival analysis (Kaplan-Meier), so recent launches do not skew the curves, and a line stops once fewer than 30 satellites remain to measure. Groups under 100 satellites are left out.</p>

```js
const survivalBy = view(Inputs.radio(new Map([["Launch era", "era"], ["Purpose", "purpose"], ["Orbit class", "orbit_class"]]), {value: "era", label: "Compare by"}));
const survivalHideSpaceX = view(Inputs.toggle({label: "Hide SpaceX"}));
```

```js
display(survivalChart({sats, groupBy: survivalBy, hideSpaceX: survivalHideSpaceX, palettes: meta.palettes, snapshotDay: meta.snapshot_day, width}));
```

</div>
