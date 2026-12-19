/**
 * Units of the electric field lab. The scene works in "scene units" (±20 of them) and
 * the charges are numbers in the chosen charge unit. Field lines and equipotentials
 * do not depend on the scale, so one scene serves for an atom (pm, e) or a thundercloud
 * (km, C): only the physical values are rescaled.
 *
 * `fieldAt` (field.ts) takes positions in metres and charges in µC. With positions in
 * units of L metres and charges in units of Q coulombs, the physical values are
 *   E = E_raw · (Q/µC) / L²,   V = V_raw · (Q/µC) / L.
 */
import { fieldAt, MICRO, type Charge } from './field';

export type LengthUnit = 'fm' | 'pm' | 'nm' | 'µm' | 'mm' | 'cm' | 'm' | 'km' | 'Mm';
export type ChargeUnit = 'e' | 'nC' | 'µC' | 'mC' | 'C';

export const LENGTH_UNITS: Record<LengthUnit, { label: string; metres: number }> = {
  fm: { label: 'fm (femtómetro, núcleos)', metres: 1e-15 },
  pm: { label: 'pm (picómetro, átomos)', metres: 1e-12 },
  nm: { label: 'nm (nanómetro, moléculas)', metres: 1e-9 },
  'µm': { label: 'µm (micrómetro, células)', metres: 1e-6 },
  mm: { label: 'mm (milímetro)', metres: 1e-3 },
  cm: { label: 'cm (centímetro)', metres: 1e-2 },
  m: { label: 'm (metro)', metres: 1 },
  km: { label: 'km (kilómetro, tormentas)', metres: 1e3 },
  Mm: { label: 'Mm (1000 km, planetas)', metres: 1e6 },
};

/** Elementary charge (C), exact in the SI since 2019. */
export const E_CHARGE = 1.602176634e-19;

export const CHARGE_UNITS: Record<ChargeUnit, { label: string; coulombs: number }> = {
  e: { label: 'e (carga del protón)', coulombs: E_CHARGE },
  nC: { label: 'nC (nanoculombio)', coulombs: 1e-9 },
  'µC': { label: 'µC (microculombio)', coulombs: 1e-6 },
  mC: { label: 'mC (miliculombio)', coulombs: 1e-3 },
  C: { label: 'C (culombio)', coulombs: 1 },
};

export interface UnitParams {
  lengthUnit: LengthUnit;
  chargeUnit: ChargeUnit;
}

/** Metres per scene unit. */
export const metresPer = (p: UnitParams): number => LENGTH_UNITS[p.lengthUnit]?.metres ?? 1;
/** Coulombs per charge unit. */
export const coulombsPer = (p: UnitParams): number => CHARGE_UNITS[p.chargeUnit]?.coulombs ?? MICRO;
/** Multiplier from the raw field (metres, µC) to the physical field (N/C). */
export const fieldScale = (p: UnitParams): number => coulombsPer(p) / MICRO / metresPer(p) ** 2;
/** Multiplier from the raw potential (metres, µC) to the physical potential (V). */
export const potentialScale = (p: UnitParams): number => coulombsPer(p) / MICRO / metresPer(p);

/** Physical field and potential (N/C, V) at a point given in scene units. */
export function physicalField(p: UnitParams & { charges: readonly Charge[] }, x: number, y: number, core?: number) {
  const f = core === undefined ? fieldAt(p.charges, x, y) : fieldAt(p.charges, x, y, core);
  const e = fieldScale(p), v = potentialScale(p);
  return { Ex: f.Ex * e, Ey: f.Ey * e, V: f.V * v, masked: f.masked };
}

/**
 * Units that fit a configuration given in SI (lengths in m, charges in µC): the largest
 * length unit in which every coordinate stays within the scene (≤ 20 units), and the
 * largest charge unit in which every charge stays within the editor's range.
 */
export function unitsFor(lengthsM: number[], chargesMicro: number[]): UnitParams {
  const L = Math.max(...lengthsM.map(Math.abs), 0);
  const Q = Math.max(...chargesMicro.map(Math.abs), 0) * MICRO;
  const lengths = (Object.keys(LENGTH_UNITS) as LengthUnit[]);
  const charges = (Object.keys(CHARGE_UNITS) as ChargeUnit[]);
  // Prefer the everyday units when they fit.
  const lengthUnit = L === 0 || (L <= 20 && L >= 0.05) ? 'm' : lengths.find((u) => L / LENGTH_UNITS[u].metres <= 20) ?? 'Mm';
  const chargeUnit = Q === 0 || (Q <= 1000 * MICRO && Q >= 1e-3 * MICRO) ? 'µC' : [...charges].reverse().find((u) => Q / CHARGE_UNITS[u].coulombs >= 0.5 && Q / CHARGE_UNITS[u].coulombs <= 1000) ?? (Q > 1 ? 'C' : 'e');
  return { lengthUnit, chargeUnit };
}
