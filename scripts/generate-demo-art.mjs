// Generates original abstract poster artwork for demo events (no stock imagery).
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

const out = path.resolve(process.argv[2] ?? "public/demo");
mkdirSync(out, { recursive: true });

function rng(seed) {
  let s = [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

const palettes = {
  music: ["#120a2e", "#5b2bff", "#ff3ea5", "#d7ff3a"],
  nightlife: ["#0b0a1a", "#7a2cff", "#ff5ac8", "#36d1ff"],
  food: ["#1a0e06", "#ff7a2f", "#ffc857", "#d7ff3a"],
  arts: ["#0d1117", "#2f80ff", "#ff6b6b", "#f9f871"],
  workshop: ["#141008", "#c08a5a", "#f2d0a4", "#d7ff3a"],
  networking: ["#07131a", "#1fb5a8", "#7ef0d8", "#d7ff3a"],
  social: ["#1a0710", "#ff4f79", "#ffb86b", "#d7ff3a"],
  community: ["#07140c", "#2bbf6a", "#b8f171", "#fef3c7"],
  sports: ["#06121f", "#1e6bff", "#00e0ff", "#d7ff3a"],
  festival: ["#1a0a00", "#ff5e00", "#ffcd00", "#9b6bff"],
  comedy: ["#140a1f", "#ffcd00", "#ff6b9d", "#d7ff3a"],
};

function beams(r, p) {
  let s = "";
  for (let i = 0; i < 9; i++) {
    const x = 100 + r() * 1000, w = 30 + r() * 120;
    s += `<polygon points="${x},-50 ${x + w},-50 ${600 + (r() - 0.5) * 900},1550 ${560 + (r() - 0.5) * 900},1550" fill="${p[1 + (i % 3)]}" opacity="${0.08 + r() * 0.18}" filter="url(#b)"/>`;
  }
  for (let i = 0; i < 70; i++) s += `<circle cx="${r() * 1200}" cy="${900 + r() * 600}" r="${2 + r() * 4}" fill="#fff" opacity="${r() * 0.5}"/>`;
  s += `<path d="M0 1500 L0 1180 ${Array.from({ length: 24 }, (_, i) => `L${i * 52} ${1180 + Math.sin(i) * 30 - r() * 120}`).join(" ")} L1200 1200 L1200 1500Z" fill="#000" opacity="0.85"/>`;
  return s;
}
function orbs(r, p) {
  let s = "";
  for (let i = 0; i < 6; i++) s += `<circle cx="${r() * 1200}" cy="${r() * 1500}" r="${180 + r() * 420}" fill="${p[1 + (i % 3)]}" opacity="${0.35 + r() * 0.4}" filter="url(#b)"/>`;
  return s;
}
function rings(r, p) {
  let s = "";
  const cx = 300 + r() * 600, cy = 400 + r() * 700;
  for (let i = 14; i > 0; i--) s += `<circle cx="${cx}" cy="${cy}" r="${i * 55}" fill="none" stroke="${p[1 + (i % 3)]}" stroke-width="${6 + r() * 18}" opacity="${0.25 + r() * 0.5}"/>`;
  return s;
}
function grid(r, p) {
  let s = "";
  for (let y = 0; y < 10; y++) for (let x = 0; x < 8; x++) {
    if (r() > 0.55) continue;
    const c = p[1 + Math.floor(r() * 3)];
    const shape = r() > 0.5 ? `<rect x="${x * 150 + 15}" y="${y * 150 + 15}" width="120" height="120" rx="${r() > 0.5 ? 60 : 18}" fill="${c}" opacity="${0.5 + r() * 0.5}"/>`
      : `<path d="M${x * 150 + 15} ${y * 150 + 135} A120 120 0 0 1 ${x * 150 + 135} ${y * 150 + 15} L${x * 150 + 135} ${y * 150 + 135}Z" fill="${c}" opacity="${0.5 + r() * 0.5}"/>`;
    s += shape;
  }
  return s;
}
function waves(r, p) {
  let s = "";
  for (let i = 0; i < 12; i++) {
    const y = 200 + i * 110, a = 40 + r() * 90;
    s += `<path d="M-50 ${y} C 250 ${y - a}, 450 ${y + a}, 650 ${y} S 1050 ${y - a}, 1250 ${y}" fill="none" stroke="${p[1 + (i % 3)]}" stroke-width="${10 + r() * 30}" stroke-linecap="round" opacity="${0.35 + r() * 0.5}"/>`;
  }
  return s;
}
const motifs = { beams, orbs, rings, grid, waves };

export function poster(name, kind, motif) {
  const r = rng(name);
  const p = palettes[kind];
  const body = motifs[motif](r, p);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1500" preserveAspectRatio="xMidYMid slice">
<defs><filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="40"/></filter>
<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p[0]}"/><stop offset="1" stop-color="#050506"/></linearGradient>
<linearGradient id="v" x1="0" y1="0" x2="0" y2="1"><stop offset="0.45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.55"/></linearGradient>
<filter id="n"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.06 0"/></filter></defs>
<rect width="1200" height="1500" fill="url(#g)"/>${body}<rect width="1200" height="1500" filter="url(#n)"/><rect width="1200" height="1500" fill="url(#v)"/></svg>`;
}

export const demoArt = [
  ["rooftop-sessions", "music", "beams"], ["house-nights", "nightlife", "beams"], ["vinyl-market", "arts", "grid"],
  ["pasta-wine-supper", "food", "orbs"], ["ceramics-workshop", "workshop", "rings"], ["founders-breakfast", "networking", "grid"],
  ["sea-swim-social", "community", "waves"], ["jazz-courtyard", "music", "rings"], ["street-food-festival", "festival", "orbs"],
  ["comedy-cellar", "comedy", "rings"], ["gallery-late", "arts", "waves"], ["five-a-side-cup", "sports", "grid"],
  ["supper-club-galway", "food", "waves"], ["birthday-rooftop", "social", "orbs"], ["synth-workshop", "workshop", "grid"],
  ["belfast-techno", "nightlife", "waves"], ["london-design-talks", "networking", "orbs"], ["park-run-picnic", "community", "orbs"],
  ["manchester-indie-night", "music", "orbs"], ["cork-poetry-evening", "arts", "rings"], ["hero", "music", "beams"],
];

for (const [name, kind, motif] of demoArt) writeFileSync(path.join(out, `${name}.svg`), poster(name, kind, motif));
console.log(`Wrote ${demoArt.length} posters to ${out}`);
