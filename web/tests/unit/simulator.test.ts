import { describe, expect, it } from "vitest";
import { analyse, segment, standardize } from "@/lib/analysis";
import { buildAnatomy, LIBRARY, makeSpeckleBank, renderFrame } from "@/lib/ultrasound";

const N = 192;
const scan = (ph: (typeof LIBRARY)[number]["ph"], lateral = 0) => {
  const a = buildAnatomy(ph, { lateral, depth_cm: 16 }, N);
  return { a, img: renderFrame(a, makeSpeckleBank(N, 2, 5), { gain: 1, frame: 3 }) };
};

describe("virtual ultrasound simulator", () => {
  it("renders a bounded image with a sector and a placenta", () => {
    const { a, img } = scan(LIBRARY[0].ph);
    expect(img.length).toBe(N * N);
    expect(Math.max(...img)).toBeLessThanOrEqual(1);
    expect(a.sector.reduce((s, v) => s + v, 0)).toBeGreaterThan(N * N * 0.3);
    expect(a.placenta.reduce((s, v) => s + v, 0)).toBeGreaterThan(N * N * 0.03);
  });
  it("is deterministic for a given phenotype seed and frame", () => {
    expect(Array.from(scan(LIBRARY[2].ph).img.slice(5000, 5100))).toEqual(Array.from(scan(LIBRARY[2].ph).img.slice(5000, 5100)));
  });
  it("classical segmentation overlaps the true placenta", () => {
    const { a, img } = scan(LIBRARY[0].ph), st = standardize(img, N, a.sector, 96), m = segment(st);
    const truth = standardize(Float32Array.from(a.placenta), N, a.sector, 96).img;
    let inter = 0, sm = 0, st2 = 0;
    for (let i = 0; i < m.length; i++) { const t = truth[i] > 0.5 ? 1 : 0; inter += m[i] & t; sm += m[i]; st2 += t; }
    expect((2 * inter) / (sm + st2)).toBeGreaterThan(0.6);
  });
  it("thickened, heterogeneous placentas score higher than normal ones (same mother)", () => {
    const clin = { gestational_age_weeks: 28, gravidity: 2, endemicity: "moderate", itn_use: true, iptp_doses: 2, hemoglobin_g_dl: 11.5, fundal_height_cm: 28 };
    const run = (ph: (typeof LIBRARY)[number]["ph"]) => { const { a, img } = scan(ph); return analyse({ img, N, sector: a.sector, depth_cm: 16 }, clin); };
    const normal = run(LIBRARY[0].ph), abnormal = run(LIBRARY[2].ph);
    expect(abnormal.biomarkers!.thickness_mm!).toBeGreaterThan(normal.biomarkers!.thickness_mm!);
    expect(abnormal.risk.placental_malaria_probability).toBeGreaterThan(normal.risk.placental_malaria_probability);
  });
  it("moving the placenta out of view lowers image quality", () => {
    const clin = { gestational_age_weeks: 28 };
    const centred = scan(LIBRARY[0].ph, 0), off = scan(LIBRARY[0].ph, 1);
    const q = (s: ReturnType<typeof scan>) => analyse({ img: s.img, N, sector: s.a.sector, depth_cm: 16 }, clin).image_quality;
    expect(q(off)).toBeLessThan(q(centred));
  });
});
