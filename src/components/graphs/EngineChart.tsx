import { useCallback, useMemo, useState } from 'react';
import type { SimulationEngine } from '../../simulations/core/engine';
import type { ChartSpec, ProfileChart } from '../../simulations/core/types';
import { color } from '../../rendering/theme';
import type { PlotSeries } from '../../rendering/charts/plot';
import { formatNumber } from '../../utilities/format';
import { downloadText } from '../../utilities/download';
import { PlotCanvas, type PlotData } from './PlotCanvas';
import { Icon } from '../Icon';
import { useEngineFrames } from '../../app/engine-hooks';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyEngine = SimulationEngine<any, any>;

export const RUN_COLORS = ['--run-1', '--run-2', '--run-3', '--run-4', '--run-5', '--run-6'];
export const runColor = (id: number): string => RUN_COLORS[(id - 1) % RUN_COLORS.length]!;

interface Props {
  engine: AnyEngine;
  spec: ChartSpec;
  showRuns: boolean;
  height?: number;
}

/** Time-series (or x–y) chart fed by the engine's recorder, with archived runs as ghost curves. */
export function EngineChart({ engine, spec, showRuns, height = 170 }: Props) {
  const [table, setTable] = useState(false);
  const seriesSpecs = engine.model.series;
  const tu = engine.model.timeUnit;
  const timeUnit = typeof tu === 'function' ? tu(engine.params) : tu ?? 's';
  const unitOf = useCallback((id: string) => (id === 't' ? timeUnit : seriesSpecs.find((s) => s.id === id)?.unit ?? ''), [seriesSpecs, timeUnit]);
  const labelOf = useCallback((id: string) => (id === 't' ? 't' : seriesSpecs.find((s) => s.id === id)?.label ?? id), [seriesSpecs]);
  const colorOf = (id: string) => seriesSpecs.find((s) => s.id === id)?.color ?? '--text-2';

  const getData = useCallback((): PlotData => {
    const rec = engine.recorder;
    const xs = rec.get(spec.x);
    const series: PlotSeries[] = [];
    if (showRuns) {
      for (const run of engine.runs) {
        const rx = run.data[spec.x];
        if (!rx) continue;
        for (const id of spec.y) {
          const ry = run.data[id];
          if (ry) series.push({ id: `run${run.id}-${id}`, label: `${run.label} · ${labelOf(id)}`, color: color(runColor(run.id)), x: rx, y: ry, ghost: true, dashed: true });
        }
      }
    }
    for (const id of spec.y) series.push({ id, label: labelOf(id), color: color(colorOf(id)), x: xs, y: rec.get(id) });
    const units: Record<string, string> = {};
    for (const id of spec.y) units[id] = unitOf(id);
    return {
      series,
      options: { xUnit: unitOf(spec.x), yUnit: unitOf(spec.y[0]!), symmetric: spec.symmetric, equalAspect: spec.x === 'x' && spec.y.length === 1 && spec.y[0] === 'y' && unitOf('x') === unitOf('y') },
      xLabel: labelOf(spec.x),
      units,
      monotonicX: spec.x === 't',
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, spec, showRuns, labelOf, unitOf]);

  const subscribe = useCallback((fn: () => void) => {
    const a = engine.onFrame(fn);
    const b = engine.onChange(fn);
    return () => { a(); b(); };
  }, [engine]);

  const exportCsv = () => {
    const rec = engine.recorder;
    const cols = [spec.x, ...spec.y];
    const header = cols.map((c) => `${labelOf(c)} (${unitOf(c)})`).join(',');
    const data = cols.map((c) => rec.get(c));
    const lines = [header];
    for (let i = 0; i < rec.length; i++) lines.push(data.map((d) => String(d[i])).join(','));
    downloadText(`${engine.model.id}-${spec.id}.csv`, lines.join('\n'), 'text/csv');
  };

  const multi = spec.y.length > 1;
  const runsShown = showRuns && engine.runs.length > 0;

  return (
    <figure className="chart">
      <figcaption className="chart__head">
        <span className="chart__title">{spec.title}</span>
        <span className="chart__unit">{unitOf(spec.y[0]!) || '—'}</span>
        <span className="chart__spacer" />
        <button type="button" className="icon-btn icon-btn--sm" onClick={() => setTable((t) => !t)} aria-pressed={table} title={table ? 'Ver gráfica' : 'Ver tabla de datos'} aria-label={table ? 'Ver gráfica' : 'Ver tabla de datos'}>
          <Icon name={table ? 'chart' : 'table'} />
        </button>
        <button type="button" className="icon-btn icon-btn--sm" onClick={exportCsv} title="Exportar CSV" aria-label="Exportar datos en CSV">
          <Icon name="download" />
        </button>
      </figcaption>
      {(multi || runsShown) && (
        <div className="chart__legend" aria-label="Leyenda">
          {spec.y.map((id) => (
            <span key={id} className="legend-item"><span className="swatch" style={{ background: color(colorOf(id)) }} />{labelOf(id)}</span>
          ))}
          {runsShown && engine.runs.map((r) => (
            <span key={r.id} className="legend-item legend-item--ghost"><span className="swatch swatch--dashed" style={{ borderColor: color(runColor(r.id)) }} />{r.label}</span>
          ))}
        </div>
      )}
      {table ? (
        <DataTable engine={engine} cols={[spec.x, ...spec.y]} labelOf={labelOf} unitOf={unitOf} height={height} />
      ) : (
        <div className="chart__plot-wrap">
          <PlotCanvas getData={getData} subscribe={subscribe} version={`${spec.id}-${showRuns}-${engine.runs.length}`} height={height} ariaLabel={`Gráfica: ${spec.title}`} />
          <EmptyHint engine={engine} spec={spec} showRuns={showRuns} />
        </div>
      )}
    </figure>
  );
}

function EmptyHint({ engine, spec, showRuns }: { engine: AnyEngine; spec: ChartSpec; showRuns: boolean }) {
  useEngineFrames(engine, 4);
  const ys = spec.y.map((id) => engine.recorder.get(id));
  const hasData = engine.recorder.length >= 2 && ys.some((y) => y.some((v) => Number.isFinite(v)));
  if (hasData || (showRuns && engine.runs.length > 0)) return null;
  return <div className="chart__empty"><span>Sin datos todavía · pulsa <Icon name="play" size={12} /> para registrar la ejecución</span></div>;
}

function DataTable({ engine, cols, labelOf, unitOf, height }: { engine: AnyEngine; cols: string[]; labelOf: (id: string) => string; unitOf: (id: string) => string; height: number }) {
  const rec = engine.recorder;
  const n = rec.length;
  const rows = useMemo(() => {
    const max = 120;
    const stride = Math.max(1, Math.ceil(n / max));
    const data = cols.map((c) => rec.get(c));
    const out: number[][] = [];
    for (let i = 0; i < n; i += stride) out.push(data.map((d) => d[i]!));
    if (n > 0 && (n - 1) % stride !== 0) out.push(data.map((d) => d[n - 1]!));
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n, rec.version, cols.join()]);
  return (
    <div className="data-table" style={{ maxHeight: height }}>
      <table>
        <thead>
          <tr>{cols.map((c) => <th key={c} scope="col">{labelOf(c)}{unitOf(c) ? ` (${unitOf(c)})` : ''}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>{r.map((v, j) => <td key={j}>{formatNumber(v, 6)}</td>)}</tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="muted">Sin datos todavía.</p>}
    </div>
  );
}

/** Static chart computed from the parameters (sweeps, profiles). */
export function ProfileChartView({ chart, height = 170 }: { chart: ProfileChart; height?: number }) {
  const getData = useCallback((): PlotData => {
    const series: PlotSeries[] = chart.series.map((s) => ({ id: s.id, label: s.label, color: color(s.color), x: s.x, y: s.y, dashed: s.dashed, markers: s.markers }));
    const units: Record<string, string> = {};
    for (const s of chart.series) units[s.id] = chart.yUnit;
    return { series, options: { xUnit: chart.xUnit, yUnit: chart.yUnit, logY: chart.logY, markerX: chart.markerX }, xLabel: chart.xLabel, units, monotonicX: true };
  }, [chart]);
  return (
    <figure className="chart">
      <figcaption className="chart__head">
        <span className="chart__title">{chart.title}</span>
        <span className="chart__unit">{chart.yUnit}{chart.logY ? ' · log' : ''}</span>
      </figcaption>
      {chart.series.length > 1 && (
        <div className="chart__legend">
          {chart.series.map((s) => (
            <span key={s.id} className="legend-item">
              <span className={s.dashed ? 'swatch swatch--dashed' : 'swatch'} style={s.dashed ? { borderColor: color(s.color) } : { background: color(s.color) }} />
              {s.label}
            </span>
          ))}
        </div>
      )}
      <PlotCanvas getData={getData} version={chart} height={height} ariaLabel={`Gráfica: ${chart.title}`} />
      {chart.note && <p className="chart__note">{chart.note}</p>}
    </figure>
  );
}
