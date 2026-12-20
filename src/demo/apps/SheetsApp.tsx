import { useState } from 'react';
import { Check, Grid3X3, Sigma } from 'lucide-react';

const COLS = ['A', 'B', 'C', 'D'] as const;
const ROWS = [1, 2, 3, 4, 5, 6, 7, 8] as const;

type CellRef = `${(typeof COLS)[number]}${(typeof ROWS)[number]}`;

const INITIAL_CELLS: Record<string, string> = {
  A1: 'Category',
  B1: 'Planned',
  C1: 'Actual',
  D1: 'Variance',
  A2: 'Venue',
  B2: '4500',
  C2: '4200',
  D2: '=B2-C2',
  A3: 'Catering',
  B3: '1800',
  C3: '1950',
  D3: '=B3-C3',
  A4: 'Design',
  B4: '2500',
  C4: '2300',
  D4: '=B4-C4',
  A5: 'Speakers',
  B5: '1500',
  C5: '1500',
  D5: '=B5-C5',
  A6: 'Marketing',
  B6: '2200',
  C6: '1800',
  D6: '=B6-C6',
  A7: 'Total',
  B7: '=SUM(B2:B6)',
  C7: '=SUM(C2:C6)',
  D7: '=B7-C7',
  A8: 'Notes',
  B8: '',
  C8: '',
  D8: '',
};

const NUMBER_FORMAT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

function toNumber(value: string): number | null {
  const cleaned = value.replace(/,/g, '').trim();
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function columnIndex(col: string): number {
  return COLS.indexOf(col as (typeof COLS)[number]);
}

function evalCell(ref: string, cells: Record<string, string>, seen: Set<string>): string {
  if (seen.has(ref)) return '#CYCLE!';
  const raw = cells[ref] ?? '';
  if (!raw.startsWith('=')) return raw;

  const formula = raw.slice(1).trim().toUpperCase();
  const sum = formula.match(/^SUM\(([A-D])(\d):([A-D])(\d)\)$/);
  if (sum) {
    const startCol = columnIndex(sum[1]);
    const endCol = columnIndex(sum[3]);
    const startRow = Number(sum[2]);
    const endRow = Number(sum[4]);
    if (startCol < 0 || endCol < 0 || startRow > endRow || endCol > 3 || startRow < 1 || endRow > 8) return '#REF!';
    const nextSeen = new Set(seen).add(ref);
    let total = 0;
    for (let r = startRow; r <= endRow; r += 1) {
      for (let c = Math.min(startCol, endCol); c <= Math.max(startCol, endCol); c += 1) {
        const value = toNumber(evalCell(`${COLS[c]}${r}`, cells, nextSeen));
        if (value !== null) total += value;
      }
    }
    return String(total);
  }

  const simple = formula.match(/^([A-D][1-8])([+-])([A-D][1-8])$/);
  if (simple) {
    const nextSeen = new Set(seen).add(ref);
    const left = toNumber(evalCell(simple[1], cells, nextSeen));
    const right = toNumber(evalCell(simple[3], cells, nextSeen));
    if (left === null || right === null) return '#VALUE!';
    return String(simple[2] === '+' ? left + right : left - right);
  }

  const plain = toNumber(formula);
  if (plain !== null) return String(plain);
  return '#VALUE!';
}

function displayValue(ref: string, cells: Record<string, string>): string {
  const value = evalCell(ref, cells, new Set());
  if (value.startsWith('#')) return value;
  const n = toNumber(value);
  if (n !== null) return NUMBER_FORMAT.format(n);
  return value;
}

export function SheetsApp() {
  const [cells, setCells] = useState<Record<string, string>>(INITIAL_CELLS);
  const [selected, setSelected] = useState<CellRef>('A1');

  const rawSelected = cells[selected] ?? '';
  const selectedDisplay = displayValue(selected, cells);

  return (
    <div className="sheets-app">
      <header className="sheets-head">
        <div className="sheets-title">
          <span className="sheets-mark">
            <Grid3X3 size={17} strokeWidth={2.2} />
          </span>
          <div>
            <strong>Q1 Launch Budget</strong>
            <span>Sheet1 · Auto-saved locally</span>
          </div>
        </div>
        <span className="saved-chip">
          <Check size={13} strokeWidth={2.8} /> All changes saved
        </span>
      </header>

      <div className="sheets-formula-bar">
        <span className="sheets-cell-name" aria-label="Selected cell">
          {selected}
        </span>
        <span className="sheets-fx">fx</span>
        <span className="sheets-formula" title="Formula or value">
          {rawSelected || selectedDisplay || ' '}
        </span>
        <span className="sheets-sigma">
          <Sigma size={14} /> {selectedDisplay}
        </span>
      </div>

      <div className="sheets-grid-wrap">
        <div className="sheets-grid" role="grid" aria-label="Q1 Launch Budget spreadsheet">
          <div className="sheets-corner" />
          {COLS.map((col) => (
            <div className="sheets-col-head" key={col}>
              {col}
            </div>
          ))}
          {ROWS.map((row) => (
            <div className="sheets-row-fragment" key={row} style={{ display: 'contents' }}>
              <div className="sheets-row-head">{row}</div>
              {COLS.map((col) => {
                const ref = `${col}${row}` as CellRef;
                const isActive = selected === ref;
                const isHeader = row === 1;
                const isTotal = row === 7 && col === 'A';
                const numeric = col !== 'A' || isTotal;
                return (
                  <div className={`sheets-cell ${isActive ? 'active' : ''} ${isHeader ? 'header' : ''}`} key={ref}>
                    <input
                      data-agent={`sheets.cell.${ref}`}
                      data-agent-name={`Cell ${ref}`}
                      data-agent-role="textbox"
                      data-agent-app="sheets"
                      aria-label={`Cell ${ref}`}
                      className={numeric ? 'numeric' : ''}
                      value={displayValue(ref, cells)}
                      spellCheck={false}
                      autoComplete="off"
                      onFocus={() => setSelected(ref)}
                      onChange={(event) => {
                        const value = event.target.value;
                        setCells((current) => ({ ...current, [ref]: value }));
                      }}
                    />
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <footer className="sheets-foot">
        <span>8 rows · 4 columns</span>
        <span className="sheets-foot-tip">
          <span className="sheets-foot-key">fx</span> Try typing a formula such as =B2-C2
        </span>
      </footer>
    </div>
  );
}
