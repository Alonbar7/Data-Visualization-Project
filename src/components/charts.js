// Chart builders for the statistics page. Colours come from meta.json palettes (same as the globe).
import * as Plot from "@observablehq/plot";
import * as d3 from "d3";
import {h} from "./controls.js";
import {fmtInt, fmtPct} from "./format.js";

const SPECIAL = ["Other", "Unknown"];

/** Rank entities (descending by `score`), keep top N, map the rest to "Other"; Unknown stays separate. */
export function topEntities(rows, key, score, n) {
  const totals = d3.rollup(rows, (v) => d3.sum(v, score), (d) => d[key]);
  const named = [...totals].filter(([k]) => !SPECIAL.includes(k)).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const keep = new Set(named.slice(0, n));
  const order = [...named.slice(0, n)];
  if (totals.has("Other") || named.length > n) order.push("Other");
  if (totals.has("Unknown")) order.push("Unknown");
  return {keep, order, map: (k) => (keep.has(k) ? k : k === "Unknown" ? "Unknown" : "Other")};
}

export function yearlyChart({yearly, palette, metric, colorBy, topN, isolated, onIsolate, width}) {
  const key = colorBy === "country" ? "country" : "operator_group";
  const field = metric === "launched" ? "launched" : "in_orbit";
  const lastYear = d3.max(yearly, (d) => d.year);
  const rankScore = metric === "launched" ? (d) => d.launched : (d) => (d.year === lastYear ? d.in_orbit : 0);
  const {order, map} = topEntities(yearly, key, rankScore, topN);

  const agg = d3.rollups(yearly, (v) => d3.sum(v, (d) => d[field]), (d) => d.year, (d) => map(d[key]))
    .flatMap(([year, es]) => es.map(([entity, count]) => ({year, entity, count})))
    .filter((d) => d.count > 0);
  const byYear = d3.rollup(agg, (v) => v.sort((a, b) => order.indexOf(a.entity) - order.indexOf(b.entity)), (d) => d.year);
  const shown = isolated && order.includes(isolated) ? agg.filter((d) => d.entity === isolated) : agg;
  const totals = [...d3.rollup(shown, (v) => d3.sum(v, (d) => d.count), (d) => d.year)].map(([year, total]) => ({year, total}));
  const mid = lastYear - (lastYear - 1957) * 0.45;
  const left = totals.filter((d) => d.year <= mid), right = totals.filter((d) => d.year > mid);
  const color = (e) => palette[e] ?? palette.Other;
  const label = metric === "launched" ? "launched" : "in orbit at year end";
  const tipText = (year) => {
    const rows = (byYear.get(year) ?? []).filter((d) => !isolated || d.entity === isolated);
    const tot = d3.sum(rows, (d) => d.count);
    return `${year} — ${fmtInt(tot)} ${label}\n` + rows.slice().sort((a, b) => b.count - a.count).slice(0, 10)
      .map((d) => `${d.entity}: ${fmtInt(d.count)} (${fmtPct(d.count / tot, 0)})`).join("\n");
  };

  const chart = Plot.plot({
    width, height: 440, marginLeft: 56, marginBottom: 36, style: {background: "transparent", color: "#e6edf7", fontSize: "12px"},
    x: {label: null, tickFormat: "d", interval: 1, ticks: d3.range(1960, lastYear + 1, 5)},
    y: {label: `Satellites ${label}`, grid: true, tickFormat: "s"},
    color: {domain: order, range: order.map(color)},
    marks: [
      Plot.barY(shown, {x: "year", y: "count", fill: "entity", order: (d) => order.indexOf(d.entity), insetLeft: 0.5, insetRight: 0.5,
        title: (d) => `${d.entity}\n${d.year}: ${fmtInt(d.count)}`}),
      Plot.ruleY([0]),
      Plot.ruleX(totals, Plot.pointerX({x: "year", stroke: "#ffb454", strokeOpacity: 0.7})),
      ...[[left, "top-left"], [right, "top-right"]].map(([data, anchor]) =>
        Plot.tip(data, Plot.pointerX({x: "year", y: "total", title: (d) => tipText(d.year), anchor, lineHeight: 1.25,
          fill: "#070d18", stroke: "#4cc9f0", fillOpacity: 0.96})))
    ]
  });

  const legend = h("div", {class: "chart-legend", role: "group", "aria-label": "Legend – click to isolate"},
    order.map((e) => h("button", {type: "button", class: isolated && isolated !== e ? "off" : "", title: "Click to isolate",
      onClick: () => onIsolate(isolated === e ? null : e)},
      h("span", {class: "sw", style: `background:${color(e)}`}), e)));
  return h("div", {}, chart, legend);
}

/** Donut with hover, centre total, top-N + Other. rows: [{name, value}] */
export function donut({rows, colorOf, topN, size = 380, label}) {
  const sorted = rows.filter((d) => d.value > 0).sort((a, b) => b.value - a.value);
  const named = sorted.filter((d) => !SPECIAL.includes(d.name));
  const head = named.slice(0, topN);
  const rest = d3.sum([...named.slice(topN), ...sorted.filter((d) => d.name === "Other")], (d) => d.value);
  const slices = [...head, ...(rest ? [{name: "Other", value: rest}] : []), ...sorted.filter((d) => d.name === "Unknown")];
  const total = d3.sum(slices, (d) => d.value);
  const R = size / 2, arc = d3.arc().innerRadius(R * 0.62).outerRadius(R - 4).padAngle(0.008).cornerRadius(3);
  const arcHover = d3.arc().innerRadius(R * 0.6).outerRadius(R).padAngle(0.008).cornerRadius(3);
  const pie = d3.pie().value((d) => d.value).sort(null)(slices);

  const svg = d3.create("svg").attr("viewBox", [-R, -R, size, size]).attr("width", size).attr("height", size).attr("role", "img")
    .attr("aria-label", `${label}: ${fmtInt(total)} satellites`);
  const centerBig = svg.append("text").attr("class", "donut-center").attr("text-anchor", "middle").attr("dy", "-0.1em")
    .attr("font-size", 38).attr("font-weight", 700).attr("fill", "#fff").text(fmtInt(total));
  const centerSub = svg.append("text").attr("class", "donut-center").attr("text-anchor", "middle").attr("dy", "1.8em")
    .attr("font-size", 13).attr("fill", "#8ea2bd").text("satellites");
  const tip = h("div", {class: "panel", style: "position:fixed;pointer-events:none;display:none;padding:8px 10px;font-size:12.5px;z-index:50"});
  const reset = () => { centerBig.text(fmtInt(total)); centerSub.text("satellites"); };

  svg.selectAll("path").data(pie).join("path").attr("d", arc).attr("fill", (d) => colorOf(d.data.name)).attr("stroke", "#000")
    .style("cursor", "pointer").style("transition", "opacity .15s")
    .on("pointerenter", function (e, d) {
      svg.selectAll("path").attr("opacity", 0.35); d3.select(this).attr("opacity", 1).attr("d", arcHover);
      centerBig.text(fmtInt(d.data.value)); centerSub.text(`${d.data.name} · ${fmtPct(d.data.value / total)}`);
      tip.style.display = "block";
    })
    .on("pointermove", (e, d) => {
      tip.innerHTML = `<b>${d.data.name}</b><br>${fmtInt(d.data.value)} satellites · ${fmtPct(d.data.value / total)}`;
      tip.style.left = `${e.clientX + 14}px`; tip.style.top = `${e.clientY + 14}px`;
    })
    .on("pointerleave", function () {
      svg.selectAll("path").attr("opacity", 1).attr("d", arc); tip.style.display = "none"; reset();
    });

  const legend = h("div", {class: "chart-legend", style: "flex-direction:column;gap:3px"},
    slices.map((s) => h("div", {style: "display:flex;gap:8px;align-items:center;font-size:13px"},
      h("span", {class: "sw", style: `background:${colorOf(s.name)}`}), h("span", {style: "min-width:190px"}, s.name),
      h("span", {style: "color:var(--muted);font-variant-numeric:tabular-nums"}, `${fmtInt(s.value)} · ${fmtPct(s.value / total)}`))));
  return h("div", {class: "donut-wrap"}, svg.node(), legend, tip);
}

const DEAD_BANDS = [
  [0, 400, "Under 400 km"], [400, 500, "400–500 km"], [500, 600, "500–600 km"], [600, 700, "600–700 km"],
  [700, 800, "700–800 km"], [800, 1000, "800–1,000 km"], [1000, 1200, "1,000–1,200 km"], [1200, 1500, "1,200–1,500 km"],
  [1500, 2000, "1,500–2,000 km"], [2000, 20000, "2,000–20,000 km"], [20000, 30000, "20,000–30,000 km (nav.)"],
  [30000, 35600, "30,000–35,600 km"], [35600, 35990, "GEO (~35,786 km)"], [35990, 40000, "Above GEO (graveyard)"],
  [40000, Infinity, "Above 40,000 km"]
];

/** Mirrored bars per altitude band: inactive satellites to the left, active to the right, stacked by group. */
export function deadChart({sats, colorBy, hideSpaceX, palette, width}) {
  const groupOf = (d) => (d[colorBy] in palette ? d[colorBy] : "Other");
  const bandOf = (alt) => DEAD_BANDS.find(([lo, hi]) => alt >= lo && alt < hi)[2];
  const rows = sats.filter((d) => !d.decayed && d.alt != null && (!hideSpaceX || d.operator !== "SpaceX"));
  const bars = d3.rollups(rows, (v) => v.length, (d) => bandOf(d.alt), (d) => d.status, groupOf)
    .flatMap(([band, sides]) => sides.flatMap(([status, groups]) => groups.map(([group, n]) =>
      ({band, status, group, n, x: status === "inactive" ? -n : n}))));
  const order = Object.keys(palette).filter((k) => bars.some((d) => d.group === k));
  const sideTotals = d3.rollup(bars, (v) => d3.sum(v, (d) => d.n), (d) => d.band, (d) => d.status);
  const M = d3.max(sideTotals.values(), (m) => d3.max(m.values()));
  const bands = DEAD_BANDS.map(([, , label]) => label).filter((b) => sideTotals.has(b)).reverse(); // high orbits on top
  const shares = bands.map((band) => {
    const dead = sideTotals.get(band).get("inactive") ?? 0, live = sideTotals.get(band).get("active") ?? 0;
    return {band, text: fmtPct(dead / (dead + live), 0)};
  });

  const chart = Plot.plot({
    width, height: 34 * bands.length + 70, marginLeft: 168, marginRight: 64, marginTop: 30, marginBottom: 40,
    style: {background: "transparent", color: "#e6edf7", fontSize: "12px"},
    x: {label: "← Inactive satellites · Active satellites →", labelAnchor: "center", domain: [-M, M], tickFormat: (d) => fmtInt(Math.abs(d)), grid: true},
    y: {label: null, domain: bands, padding: 0.18},
    color: {domain: order, range: order.map((k) => palette[k])},
    marks: [
      Plot.barX(bars, {x: "x", y: "band", fill: "group", order, stroke: "#070d18", strokeWidth: 1,
        title: (d) => `${d.band}\n${d.status === "inactive" ? "Inactive" : "Active"} · ${d.group}: ${fmtInt(d.n)}`, tip: {fill: "#070d18", stroke: "#4cc9f0"}}),
      Plot.ruleX([0], {stroke: "#e6edf7", strokeOpacity: 0.6}),
      Plot.text(shares, {x: M, y: "band", text: "text", textAnchor: "start", dx: 10, fill: "#8ea2bd"}),
      Plot.text([{band: bands[0]}], {x: M, y: "band", text: () => "inactive", textAnchor: "start", dx: 10, dy: -20, fill: "#8ea2bd", fontWeight: 600})
    ]
  });
  const legend = h("div", {class: "chart-legend"}, order.map((k) =>
    h("span", {class: "legend-entry"}, h("span", {class: "sw", style: `background:${palette[k]}`}), k)));
  return h("div", {}, chart, legend);
}

const YEARS_PER_DAY = 1 / 365.25, MIN_GROUP = 100, MIN_AT_RISK = 30;
const ERA_COLORS = ["#4cc9f0", "#ffd166", "#f472b6", "#80ed99", "#a78bfa", "#fb923c"];
const ERAS = [[1980, "Before 1980"], [1990, "1980s"], [2000, "1990s"], [2010, "2000s"], [2020, "2010s"], [Infinity, "2020s"]];

/** Kaplan-Meier estimate on a monthly grid; satellites still up count as censored, not as lifetimes. */
function survivalCurve(rows, snapshotDay) {
  const lives = rows.map((d) => ({t: Math.max(0, (d.decayed ? d.decayDay : snapshotDay) - d.launchDay) * YEARS_PER_DAY, decayed: d.decayed}))
    .sort((a, b) => a.t - b.t || b.decayed - a.decayed);
  const curve = [{t: 0, s: 1}];
  let s = 1, atRisk = lives.length, month = 1;
  for (const life of lives) {
    if (atRisk < MIN_AT_RISK) break; // the tail rests on too few satellites to mean anything
    while (month / 12 < life.t) curve.push({t: month++ / 12, s});
    if (life.decayed) s *= 1 - 1 / atRisk;
    atRisk--;
  }
  curve.push({t: month / 12, s});
  return curve;
}

/** Share of satellites still in orbit by years since launch, one line per group. */
export function survivalChart({sats, groupBy, hideSpaceX, palettes, snapshotDay, width}) {
  const rows = sats.filter((d) => !hideSpaceX || d.operator !== "SpaceX");
  const group = {
    era: {of: (d) => ERAS.find(([end]) => d.launchYear < end)[1], order: ERAS.map(([, label]) => label), color: (k) => ERA_COLORS[ERAS.findIndex(([, label]) => label === k)]},
    purpose: {of: (d) => d.purpose, order: Object.keys(palettes.purpose).filter((k) => !SPECIAL.includes(k)), color: (k) => palettes.purpose[k]},
    orbit_class: {of: (d) => d.orbit_class, order: ["LEO", "MEO", "GEO", "HEO"], color: (k) => palettes.orbit_class[k]}
  }[groupBy];
  const byGroup = d3.group(rows, group.of);
  const series = group.order.filter((k) => (byGroup.get(k)?.length ?? 0) >= MIN_GROUP)
    .map((name) => ({name, n: byGroup.get(name).length, curve: survivalCurve(byGroup.get(name), snapshotDay)}));
  const lines = series.flatMap(({name, curve}) => curve.map((p) => ({...p, group: name})));
  const maxT = d3.max(lines, (d) => d.t);
  const steps = d3.range(0, Math.ceil(maxT * 4) + 1).map((i) => ({t: i / 4, s: 1}));
  const at = (curve, t) => (t > curve[curve.length - 1].t ? null : curve[d3.bisectRight(curve.map((p) => p.t), t) - 1].s);
  const tipText = (t) => [`${t} years after launch`, ...series.map(({name, curve}) => [name, at(curve, t)]).filter(([, s]) => s != null)
    .sort((a, b) => b[1] - a[1]).map(([name, s]) => `${name}: ${fmtPct(s, 0)}`)].join("\n");

  const chart = Plot.plot({
    width, height: 420, marginLeft: 56, marginBottom: 44, marginTop: 30, marginRight: 18,
    style: {background: "transparent", color: "#e6edf7", fontSize: "12px"},
    x: {label: "Years since launch", domain: [0, maxT], grid: true},
    y: {label: "Still in orbit", domain: [0, 1], tickFormat: (d) => `${Math.round(d * 100)}%`, grid: true},
    color: {domain: series.map((d) => d.name), range: series.map((d) => group.color(d.name))},
    marks: [
      Plot.line(lines, {x: "t", y: "s", z: "group", stroke: "group", strokeWidth: 2, curve: "step-after"}),
      ...(series.length <= 4 ? [Plot.text(lines, Plot.selectLast({x: "t", y: "s", z: "group", text: "group", textAnchor: "end", dy: -9,
        fill: "#e6edf7", stroke: "#000", strokeWidth: 3}))] : []),
      Plot.ruleX(steps, Plot.pointerX({x: "t", stroke: "#ffb454", strokeOpacity: 0.7})),
      ...[[steps.filter((d) => d.t <= maxT / 2), "top-left"], [steps.filter((d) => d.t > maxT / 2), "top-right"]].map(([data, anchor]) =>
        Plot.tip(data, Plot.pointerX({x: "t", y: "s", title: (d) => tipText(d.t), anchor, lineHeight: 1.25,
          fill: "#070d18", stroke: "#4cc9f0", fillOpacity: 0.96})))
    ]
  });
  const legend = h("div", {class: "chart-legend"}, series.map(({name, n}) =>
    h("span", {class: "legend-entry"}, h("span", {class: "sw", style: `background:${group.color(name)}`}), `${name} (${fmtInt(n)})`)));
  return h("div", {}, chart, legend);
}
