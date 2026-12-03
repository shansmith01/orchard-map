import { useState } from "react";
import { layoutStats, pairSpans, vineSexes, type Bay, type Layout, type Row, type Vine } from "../../../lib/layout";
import { NoteBadge } from "../../../lib/NoteBadge";
import type { Props } from "./print.server";
import "../../style.css";

// A4 portrait sheets, measured in millimetres. Rows run down the page like in the editor,
// and each sheet holds up to BAYS_PER_SHEET bays of every row in its group. Each row of
// posts sits on the centre line of its own column, and bays are the cells between them.
const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 10;
const HEADER_H = 17;
const LABEL_H = 6; // row names above the columns
const FOOTER_H = 10; // legend
const MAP_TOP = MARGIN + HEADER_H + LABEL_H;
const MAP_W = PAGE_W - 2 * MARGIN;
const MAP_H = PAGE_H - MAP_TOP - MARGIN - FOOTER_H;
const BAYS_PER_SHEET = 40;
const MIN_ROW_MM = 9; // rows are widened to at least this, so vines and bay numbers stay legible

type Column = { row: Row; rowIndex: number; firstBay: number; bays: Bay[]; startM: number };
type Sheet = { columns: Column[]; firstBay: number; lastBay: number; startM: number };

function paginate(layout: Layout) {
  const chunkCount = Math.ceil(Math.max(0, ...layout.rows.map((r) => r.bays.length)) / BAYS_PER_SHEET);
  const columnFor = (row: Row, rowIndex: number, firstBay: number): Column => ({
    row,
    rowIndex,
    firstBay,
    bays: row.bays.slice(firstBay, firstBay + BAYS_PER_SHEET),
    startM: row.offsetM + row.bays.slice(0, firstBay).reduce((n, b) => n + b.lengthM, 0),
  });
  const span = (columns: Column[]) => {
    const filled = columns.filter((c) => c.bays.length > 0);
    const startM = Math.min(...filled.map((c) => c.startM));
    const endM = Math.max(...filled.map((c) => c.startM + c.bays.reduce((n, b) => n + b.lengthM, 0)));
    return { startM, lengthM: endM - startM, lastBay: filled[0].firstBay + Math.max(...filled.map((c) => c.bays.length)) };
  };

  // One along-row scale for every sheet: the longest stretch of 40 bays (with any stagger
  // between rows) fills the page height. Rows are widened across the page when needed.
  let longestM = 1;
  for (let c = 0; c < chunkCount; c++)
    longestM = Math.max(longestM, span(layout.rows.map((r, i) => columnFor(r, i, c * BAYS_PER_SHEET))).lengthM);
  const yScale = MAP_H / longestM;
  const xScale = Math.max(yScale, MIN_ROW_MM / layout.rowSpacingM);

  // Fill each sheet with as many rows as fit across it. Each sheet after the first repeats
  // the previous sheet's last row, so the bays between those two rows are printed too.
  const rows = layout.rows.map((row, rowIndex) => ({ row, rowIndex }));
  const perSheet = Math.max(2, Math.floor(MAP_W / (layout.rowSpacingM * xScale) + 1e-6));
  const groups: { row: Row; rowIndex: number }[][] = [];
  for (let start = 0; start === 0 || start < rows.length - 1; start += perSheet - 1) groups.push(rows.slice(start, start + perSheet));

  const sheets: Sheet[] = [];
  for (const group of groups) {
    const chunks = Math.ceil(Math.max(0, ...group.map(({ row }) => row.bays.length)) / BAYS_PER_SHEET);
    for (let c = 0; c < chunks; c++) {
      const columns = group.map(({ row, rowIndex }) => columnFor(row, rowIndex, c * BAYS_PER_SHEET));
      const { startM, lastBay } = span(columns);
      sheets.push({ columns, firstBay: c * BAYS_PER_SHEET, lastBay, startM });
    }
  }
  return { sheets, xScale, yScale };
}

export default function PrintBlock({ block, orchardName }: Props) {
  const [visible, setVisible] = useState({ female: true, male: true });
  const filterLabel = visible.female && visible.male ? "All vines" : visible.female ? "Female vines only" : visible.male ? "Male vines only" : "No vines · map only";
  const layout = {
    ...block.layout,
    rows: block.layout.rows.map((row) => ({
      ...row,
      bays: row.bays.map((bay) => ({ ...bay, vines: bay.vines.filter((vine) => visible[vine.sex]) })),
    })),
  };
  const { sheets, xScale, yScale } = paginate(layout);
  const notes = block.layout.rows.flatMap((row, rowIndex) =>
    row.bays.flatMap((bay, bayIndex) =>
      [...bay.vines].sort((a, b) => a.y - b.y).flatMap((vine, vineIndex) =>
        visible[vine.sex] && vine.note.trim() ? [{ id: vine.id, row: row.name || `Row ${rowIndex + 1}`, bay: bayIndex + 1, vine: vineIndex + 1, note: vine.note }] : [],
      ),
    ),
  );
  // Six entries leave room for full-length notes and row labels without shrinking the type.
  const noteSheets = Array.from({ length: Math.ceil(notes.length / 6) }, (_, i) => notes.slice(i * 6, (i + 1) * 6));
  const totalSheets = sheets.length + noteSheets.length;
  // Block totals, whatever the vine filter shows. Density spreads every vine over the canopy area.
  const stats = layoutStats(block.layout);
  const bayLengths = block.layout.rows.flatMap((row) => row.bays.map((bay) => bay.lengthM));
  const metres = (m: number) => `${+m.toFixed(2)} m`;
  const bayLength = bayLengths.length === 0 ? "–" : Math.min(...bayLengths) === Math.max(...bayLengths)
    ? metres(bayLengths[0]) : `${+Math.min(...bayLengths).toFixed(2)}–${metres(Math.max(...bayLengths))}`;
  const count = (n: number) => n.toLocaleString("en-NZ", { maximumFractionDigits: 0 });
  const spacingLine = `Row spacing ${metres(block.layout.rowSpacingM)} · Bay length ${bayLength} · ${(stats.areaM2 / 10000).toFixed(2)} ha`;
  const totalsLine = `${count(stats.female)} female · ${count(stats.male)} male` +
    (stats.areaM2 > 0 ? ` · avg ${count((stats.female + stats.male) / (stats.areaM2 / 10000))} vines/ha` : "");
  const printedOn = new Date().toLocaleDateString("en-NZ", { day: "numeric", month: "short", year: "numeric" });

  return (
    <div className="print-view">
      <header className="print-bar">
        <a href={`/blocks/${block.id}`} className="back">
          ← Back to editor
        </a>
        <div className="print-filters" role="group" aria-label="Show vines in PDF">
          <span className="muted">Show</span>
          {vineSexes.map((sex) => (
            <button key={sex} className={`tool tool-${sex} vine-toggle`} aria-pressed={visible[sex]}
              onClick={() => setVisible((current) => ({ ...current, [sex]: !current[sex] }))}>
              <span className="tool-icon" aria-hidden="true" />
              {sex === "female" ? "Females" : "Males"}
            </button>
          ))}
        </div>
        <span className="muted">
          {totalSheets} A4 {totalSheets === 1 ? "sheet" : "sheets"} · up to {BAYS_PER_SHEET} bays per row per sheet
        </span>
        <span className="spacer" />
        <span className="muted small">In the print dialog, choose “Save as PDF”.</span>
        <button className="primary" onClick={() => window.print()}>
          Download PDF
        </button>
      </header>

      {sheets.length === 0 && <p className="print-empty muted">This block has no bays yet.</p>}

      {sheets.map((sheet, i) => {
        const rows = sheet.columns.map((c) => c.row.name || `Row ${c.rowIndex + 1}`);
        const rowRange = rows.length > 1 ? `${rows[0]} – ${rows[rows.length - 1]}` : rows[0];
        return (
          <section className="sheet" key={i}>
            <svg viewBox={`0 0 ${PAGE_W} ${PAGE_H}`} role="img" aria-label={`Sheet ${i + 1}: ${rowRange}, bays ${sheet.firstBay + 1}–${sheet.lastBay}`}>
              <text className="sheet-title" x={MARGIN} y={MARGIN + 4}>
                {orchardName} · {block.name}
              </text>
              <text className="sheet-sub" x={MARGIN} y={MARGIN + 9}>
                {rowRange} · Bays {sheet.firstBay + 1}–{sheet.lastBay}
              </text>
              <text className="sheet-sub" x={PAGE_W - MARGIN} y={MARGIN + 4} textAnchor="end">
                Sheet {i + 1} of {totalSheets}
              </text>
              <text className="sheet-sub" x={PAGE_W - MARGIN} y={MARGIN + 9} textAnchor="end">
                Printed {printedOn}
              </text>
              <text className="sheet-sub" x={MARGIN} y={MARGIN + 14}>
                {spacingLine}
              </text>
              <text className="sheet-sub" x={PAGE_W - MARGIN} y={MARGIN + 14} textAnchor="end">
                {totalsLine}
              </text>

              {(() => {
                const w = layout.rowSpacingM * xScale;
                const columns = sheet.columns.map((col, c) => {
                  let y = col.startM;
                  const spans = col.bays.map((bay, b) => {
                    const span = { bay, index: col.firstBay + b, y, h: bay.lengthM };
                    y += bay.lengthM;
                    return span;
                  });
                  return { col, lineX: MARGIN + (c + 0.5) * w, spans };
                });
                const toY = (m: number) => MAP_TOP + (m - sheet.startM) * yScale;
                return (
                  <>
                    {columns.slice(1).map((right, c) =>
                      pairSpans(columns[c].spans, right.spans).map(([l]) => (
                        <PrintCell key={l.bay.id} number={l.index + 1} x={columns[c].lineX} y={toY(l.y)} w={w} h={l.h * yScale} alt={l.index % 2 === 1} />
                      )),
                    )}
                    {columns.map(({ col, lineX, spans }, c) => (
                      <g key={col.row.id}>
                        <text
                          className="sheet-row-label"
                          x={lineX}
                          y={MAP_TOP - 2}
                          fontSize={Math.min(2.8, (w * 0.9) / (rows[c].length * 0.7))}
                        >
                          {rows[c]}
                        </text>
                        {spans.map((span) => (
                          <PrintSpan key={span.bay.id} bay={span.bay} x={lineX} y={toY(span.y)} h={span.h * yScale} w={w} />
                        ))}
                      </g>
                    ))}
                  </>
                );
              })()}

              <PrintLegend y={PAGE_H - MARGIN - 3} filterLabel={filterLabel} />
            </svg>
          </section>
        );
      })}
      {noteSheets.map((entries, i) => (
        <section className="sheet notes-sheet" key={`notes-${i}`} aria-label={`Vine notes ${i + 1}`}>
          <header className="notes-heading">
            <h2>{orchardName} · {block.name}</h2>
            <span>Sheet {sheets.length + i + 1} of {totalSheets}</span>
          </header>
          <div className="notes-heading">
            <h3>Vine notes</h3>
            <span>Printed {printedOn}</span>
          </div>
          <p>{filterLabel}. Vines are numbered from the top of each bay, including hidden vines and vines without notes.</p>
          <table>
            <colgroup><col style={{ width: "22%" }} /><col style={{ width: "9%" }} /><col style={{ width: "9%" }} /><col /></colgroup>
            <thead><tr><th>Row</th><th>Bay</th><th>Vine</th><th>Note</th></tr></thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id}><td>{entry.row}</td><td>{entry.bay}</td><td>{entry.vine}</td><td>{entry.note}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}

function PrintCell({ number, x, y, w, h, alt }: { number: number; x: number; y: number; w: number; h: number; alt: boolean }) {
  return (
    <g>
      <rect className={`sheet-bay ${alt ? "alt" : ""}`} x={x} y={y} width={w} height={h} />
      <text className="sheet-bay-number" x={x + w / 2} y={y + h / 2} fontSize={Math.min(2, h * 0.4, w * 0.3)}>
        {number}
      </text>
    </g>
  );
}

// One row's posts and vines between two neighbouring posts; x is the row's line.
function PrintSpan({ bay, x, y, w, h }: { bay: Bay; x: number; y: number; w: number; h: number }) {
  const r = Math.min(1.5, w * 0.18, h * 0.24);
  const pole = Math.min(0.7, h * 0.12);
  return (
    <g>
      {[y, y + h].map((py, i) => (
        <rect key={i} className="pole" x={x - pole / 2} y={py - pole / 2} width={pole} height={pole} />
      ))}
      {bay.vines.map((v) => (
        <PrintVine key={v.id} vine={v} cx={x} cy={y + v.y * h} r={r} />
      ))}
    </g>
  );
}

function PrintVine({ vine, cx, cy, r }: { vine: Pick<Vine, "sex" | "status"> & Partial<Pick<Vine, "note">>; cx: number; cy: number; r: number }) {
  const ring = r * 1.5;
  return (
    <g className={`sheet-vine ${vine.sex} status-${vine.status}`}>
      <circle className="dot" cx={cx} cy={cy} r={r} strokeWidth={r * 0.25} />
      {vine.status === "psa" && <circle className="psa" cx={cx} cy={cy} r={ring} strokeWidth={r * 0.35} />}
      {vine.status === "new" && (
        <circle className="new" cx={cx} cy={cy} r={ring} strokeWidth={r * 0.3} strokeDasharray={`${r * 0.6} ${r * 0.4}`} />
      )}
      {vine.status === "dead" && (
        <path
          className="dead"
          strokeWidth={r * 0.35}
          d={`M${cx - ring} ${cy - ring}L${cx + ring} ${cy + ring}M${cx + ring} ${cy - ring}L${cx - ring} ${cy + ring}`}
        />
      )}
      {vine.status === "unknown" && (
        <text className="unknown" x={cx + r * 1.2} y={cy - r * 0.6} fontSize={r * 2}>
          ?
        </text>
      )}
      {vine.note?.trim() && <NoteBadge cx={cx} cy={cy} r={r} />}
    </g>
  );
}

function PrintLegend({ y, filterLabel }: { y: number; filterLabel: string }) {
  const items: [string, Pick<Vine, "sex" | "status">][] = [
    ["Female", { sex: "female", status: "ok" }],
    ["Male", { sex: "male", status: "ok" }],
    ["PSA", { sex: "female", status: "psa" }],
    ["Dead", { sex: "female", status: "dead" }],
    ["New / replant", { sex: "female", status: "new" }],
    ["Unknown", { sex: "female", status: "unknown" }],
  ];
  let x = MARGIN + 2;
  return (
    <g className="sheet-legend">
      {items.map(([label, vine]) => {
        const cx = x;
        x += 4.5 + label.length * 1.6 + 6; // rough width of 3 mm text
        return (
          <g key={label}>
            <PrintVine vine={vine} cx={cx} cy={y} r={1.5} />
            <text x={cx + 4.5} y={y}>
              {label}
            </text>
          </g>
        );
      })}
      <rect className="pole" x={x - 0.35} y={y - 0.35} width={0.7} height={0.7} />
      <text x={x + 3.5} y={y}>
        Pole
      </text>
      <NoteBadge cx={MARGIN} cy={y - 7} r={1.2} />
      <text x={MARGIN + 5} y={y - 4.5}>Has note</text>
      <text x={PAGE_W - MARGIN} y={y - 4.5} textAnchor="end">{filterLabel}</text>
    </g>
  );
}
