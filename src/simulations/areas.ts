/**
 * Areas of physics, in teaching order. Each lab declares one in `meta.area`;
 * the library, Resolver, Academia and home page group their content by area.
 */
export interface Area { id: string; title: string }

export const AREAS: Area[] = [
  { id: 'mecanica', title: 'Mecánica' },
  { id: 'oscilaciones', title: 'Oscilaciones y ondas' },
  { id: 'gravitacion', title: 'Gravitación' },
  { id: 'electromagnetismo', title: 'Electromagnetismo' },
  { id: 'optica', title: 'Óptica' },
  { id: 'termodinamica', title: 'Termodinámica' },
  { id: 'moderna', title: 'Física moderna' },
];

export function areaOf(title: string): Area {
  return AREAS.find((a) => a.title === title) ?? { id: 'otros', title };
}

/** Group items by area, keeping the area order and dropping empty areas. */
export function groupByArea<T>(items: T[], areaTitle: (t: T) => string): { area: Area; items: T[] }[] {
  const out = AREAS.map((area) => ({ area, items: items.filter((i) => areaTitle(i) === area.title) }));
  const known = new Set(AREAS.map((a) => a.title));
  const rest = items.filter((i) => !known.has(areaTitle(i)));
  if (rest.length) out.push({ area: { id: 'otros', title: 'Otros' }, items: rest });
  return out.filter((g) => g.items.length > 0);
}
