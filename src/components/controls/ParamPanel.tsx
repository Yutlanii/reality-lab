import { useState } from 'react';
import type { SimulationEngine } from '../../simulations/core/engine';
import { levelVisible, shownSpec, type ExperienceLevel, type ParamSpec } from '../../simulations/core/types';
import { Icon } from '../Icon';
import { NumberControl, SelectControl, ToggleControl } from './controls';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyEngine = SimulationEngine<any, any>;

/** Renders every scalar parameter of a model, grouped and filtered by experience level. */
export function ParamPanel({ engine, level, hiddenKeys = [] }: { engine: AnyEngine; level: ExperienceLevel; hiddenKeys?: string[] }) {
  const { model } = engine;
  const params = engine.params as Record<string, unknown>;
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() => Object.fromEntries(model.groups.map((g) => [g.id, !!g.collapsed])));
  // Parameters that do not apply to the current configuration (e.g. C in a resistor-only circuit).
  const inactive = model.inactiveParams?.(engine.params) ?? [];
  const visible = (s: ParamSpec) => levelVisible(s.level, level) && !hiddenKeys.includes(s.key) && !inactive.includes(s.key);

  const typeable = model.params.some((s) => s.kind === 'number' && s.limits && visible(s));

  return (
    <div className="param-panel">
      {typeable && <p className="ctl__help param-panel__hint"><Icon name="info" size={14} /> Los deslizadores cubren los valores habituales. Para valores mucho mayores o menores, escríbelos en la casilla (admite 3e8 = 3·10⁸).</p>}
      {model.groups.map((g) => {
        const specs = model.params.filter((s) => s.group === g.id && visible(s));
        if (specs.length === 0) return null;
        const isCollapsed = collapsed[g.id];
        return (
          <section key={g.id} className="ctl-group">
            <h3 className="ctl-group__title">
              <button type="button" className="ctl-group__toggle" aria-expanded={!isCollapsed} onClick={() => setCollapsed((c) => ({ ...c, [g.id]: !c[g.id] }))}>
                <Icon name={isCollapsed ? 'chevronRight' : 'chevronDown'} size={14} />
                {g.label}
              </button>
            </h3>
            {!isCollapsed && (
              <div className="ctl-group__body">
                {specs.map((spec) => {
                  const v = params[spec.key];
                  switch (spec.kind) {
                    case 'number':
                      return <NumberControl key={spec.key} spec={shownSpec(spec, params)} value={v as number} onChange={(n) => engine.update(spec.key, n)} />;
                    case 'boolean':
                      return <ToggleControl key={spec.key} spec={spec} value={v as boolean} onChange={(b) => engine.update(spec.key, b)} />;
                    case 'select':
                      return <SelectControl key={spec.key} spec={spec} value={v as string} onChange={(s) => engine.update(spec.key, s)} />;
                  }
                })}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
