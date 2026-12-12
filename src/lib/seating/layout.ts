/**
 * Seat map layouts: a small, editable description of a venue that the organiser builds,
 * and a pure generator that turns it into seats, tables and standing areas with
 * positions. Used by the organiser builder (live preview), the server (saving) and the
 * demo seed, so all three always agree.
 */
export type SeatedSection = {
  key: string; name: string; kind: "seated"; tier: string | null;
  rows: number; seatsPerRow: number; growth: number; // extra seats per row going back
  startRow: string; aisles: number[]; curve: number; // 0 = straight, 1 = strongly curved
  accessible: string[]; blocked: string[]; // "row:number" keys
};
export type StandingSection = { key: string; name: string; kind: "standing"; tier: string | null; capacity: number };
export type TableSection = { key: string; name: string; kind: "tables"; tier: string | null; tables: number; seatsPerTable: number };
export type SectionSpec = SeatedSection | StandingSection | TableSection;
export interface LayoutSpec { version: 1; sections: SectionSpec[] }

export interface GenSeat { section: string; row: string; number: number; x: number; y: number; tier: string | null; accessible: boolean; blocked: boolean }
export interface GenTable { section: string; label: string; seats: number; x: number; y: number; tier: string | null }
export interface GenArea { section: string; name: string; kind: "seated" | "standing" | "tables"; tier: string | null; capacity: number; x: number; y: number; w: number; h: number }
export interface Generated { seats: GenSeat[]; tables: GenTable[]; areas: GenArea[]; capacity: number }

export const PITCH = 28;
const ROW_GAP = 34;
const AISLE = 26;
const SECTION_GAP = 76;
export const TABLE_R = 24;
const TABLE_PITCH = 112;

/** Row labels A, B, C… skipping I and O (easily confused with 1 and 0), then AA, BB… */
export function rowLabels(start: string, count: number) {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ".split("");
  let i = Math.max(0, letters.indexOf(start.toUpperCase()));
  const out: string[] = [];
  for (let n = 0; n < count; n++, i++) out.push(i < letters.length ? letters[i] : letters[i % letters.length].repeat(Math.floor(i / letters.length) + 1));
  return out;
}

export const seatKey = (row: string, n: number) => `${row}:${n}`;

export function generate(spec: LayoutSpec): Generated {
  const seats: GenSeat[] = [], tables: GenTable[] = [], areas: GenArea[] = [];
  let y = 120;
  for (const s of spec.sections) {
    if (s.kind === "seated") {
      const labels = rowLabels(s.startRow || "A", clamp(s.rows, 1, 60));
      const acc = new Set(s.accessible), blk = new Set(s.blocked);
      let minX = Infinity, maxX = -Infinity;
      const top = y;
      const widest = Math.max(...labels.map((_, r) => clamp(Math.round(s.seatsPerRow + s.growth * r), 1, 120)));
      const maxHalf = (widest * PITCH + s.aisles.length * AISLE) / 2;
      labels.forEach((row, r) => {
        const count = clamp(Math.round(s.seatsPerRow + s.growth * r), 1, 120);
        const aisles = s.aisles.filter((a) => a > 0 && a < count).sort((a, b) => a - b);
        const width = count * PITCH + aisles.length * AISLE;
        let x = -width / 2 + PITCH / 2;
        for (let n = 1; n <= count; n++) {
          const cy = y + clamp(s.curve, 0, 1) * 0.0009 * (maxHalf * maxHalf - x * x); // rows wrap towards the stage at the ends
          seats.push({ section: s.key, row, number: n, x: Math.round(x), y: Math.round(cy), tier: s.tier, accessible: acc.has(seatKey(row, n)), blocked: blk.has(seatKey(row, n)) });
          minX = Math.min(minX, x); maxX = Math.max(maxX, x);
          x += PITCH;
          if (aisles.includes(n)) x += AISLE;
        }
        y += ROW_GAP;
      });
      const mine = seats.filter((x) => x.section === s.key);
      const bottom = Math.max(...mine.map((x) => x.y), top), first = Math.min(...mine.map((x) => x.y), top);
      areas.push({ section: s.key, name: s.name, kind: "seated", tier: s.tier, capacity: mine.filter((x) => !x.blocked).length, x: Math.round(minX - 16), y: first - 16, w: Math.round(maxX - minX + 32), h: bottom - first + 32 });
      y = bottom + SECTION_GAP;
    } else if (s.kind === "standing") {
      const w = 520, h = 120;
      areas.push({ section: s.key, name: s.name, kind: "standing", tier: s.tier, capacity: Math.max(0, Math.round(s.capacity)), x: -w / 2, y: y - 16, w, h });
      y += h + SECTION_GAP - 16;
    } else {
      const count = clamp(s.tables, 1, 200), perRow = Math.min(6, count);
      const rows = Math.ceil(count / perRow);
      const top = y;
      for (let i = 0; i < count; i++) {
        const r = Math.floor(i / perRow), c = i % perRow;
        const inRow = Math.min(perRow, count - r * perRow);
        const x = (c - (inRow - 1) / 2) * TABLE_PITCH;
        tables.push({ section: s.key, label: String(tables.length + 1), seats: clamp(s.seatsPerTable, 1, 20), x: Math.round(x), y: Math.round(y + 30 + r * TABLE_PITCH), tier: s.tier });
      }
      const w = perRow * TABLE_PITCH, h = rows * TABLE_PITCH;
      areas.push({ section: s.key, name: s.name, kind: "tables", tier: s.tier, capacity: count * clamp(s.seatsPerTable, 1, 20), x: -w / 2, y: top - 26, w, h });
      y = top + h + SECTION_GAP;
    }
  }
  return { seats, tables, areas, capacity: areas.reduce((a, b) => a + b.capacity, 0) };
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : lo));

let k = 0;
export const newKey = () => `s${Date.now().toString(36)}${(k++).toString(36)}`;
export function blankSection(kind: SectionSpec["kind"], tier: string | null): SectionSpec {
  if (kind === "standing") return { key: newKey(), name: "Standing", kind, tier, capacity: 200 };
  if (kind === "tables") return { key: newKey(), name: "Tables", kind, tier, tables: 8, seatsPerTable: 6 };
  return { key: newKey(), name: "Stalls", kind: "seated", tier, rows: 8, seatsPerRow: 16, growth: 0, startRow: "A", aisles: [4, 12], curve: 0.4, accessible: [], blocked: [] };
}
