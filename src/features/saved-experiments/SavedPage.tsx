import { useState } from 'react';
import { useStore } from '../../app/engine-hooks';
import { navigate } from '../../app/router';
import { savedStore } from '../../persistence/app-state';
import { newId, parseImport, safeFileName, serializeBundle, serializeExperiment, type ExperimentFile } from '../../persistence/experiment-file';
import { getLab, LABS, MODELS } from '../../simulations/registry';
import { Icon } from '../../components/Icon';
import { confirmAction, Dialog, toast } from '../../components/overlays/overlays';
import { downloadText, pickTextFile } from '../../utilities/download';
import { formatDate } from '../../utilities/format';

export function SavedPage() {
  const saved = useStore(savedStore);
  const [filter, setFilter] = useState<string>('all');
  const [editing, setEditing] = useState<ExperimentFile | null>(null);
  const [report, setReport] = useState<{ errors: string[]; warnings: string[]; count: number } | null>(null);
  const list = filter === 'all' ? saved : saved.filter((e) => e.simulationId === filter);

  const doImport = async () => {
    const f = await pickTextFile();
    if (!f) return;
    if (!f.text) { toast('error', 'Archivo demasiado grande o vacío'); return; }
    const res = parseImport(f.text, MODELS);
    if (res.experiments.length) {
      // Avoid id collisions with existing entries.
      const ids = new Set(savedStore.get().map((e) => e.id));
      const incoming = res.experiments.map((e) => (ids.has(e.id) ? { ...e, id: newId() } : e));
      savedStore.set((s) => [...incoming, ...s]);
    }
    setReport({ errors: res.errors, warnings: res.warnings, count: res.experiments.length });
  };

  const duplicate = (e: ExperimentFile) => {
    const now = new Date().toISOString();
    savedStore.set((s) => [{ ...structuredClone(e), id: newId(), title: `${e.title} (copia)`, createdAt: now, updatedAt: now }, ...s]);
    toast('success', 'Experimento duplicado');
  };

  const remove = async (e: ExperimentFile) => {
    if (await confirmAction('Eliminar experimento', `¿Eliminar “${e.title}”? Esta acción no se puede deshacer.`, 'Eliminar')) {
      savedStore.set((s) => s.filter((x) => x.id !== e.id));
      toast('info', 'Experimento eliminado');
    }
  };

  return (
    <div className="page">
      <header className="page__head">
        <div>
          <p className="eyebrow">Tus experimentos</p>
          <h1>Guardados</h1>
          <p className="page__lead">Configuraciones guardadas en este equipo. El formato es JSON versionado (<code>reality-lab-experiment</code>), validado al importar.</p>
        </div>
        <div className="page__actions">
          <button type="button" className="btn" onClick={doImport}><Icon name="upload" size={16} />Importar</button>
          <button type="button" className="btn" disabled={saved.length === 0} onClick={() => downloadText(`reality-lab-experimentos-${new Date().toISOString().slice(0, 10)}.json`, serializeBundle(saved))}><Icon name="download" size={16} />Exportar todo</button>
        </div>
      </header>

      <div className="chip-row" role="group" aria-label="Filtrar por laboratorio">
        <button type="button" className={`chip ${filter === 'all' ? 'is-active' : ''}`} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>Todos ({saved.length})</button>
        {LABS.map((l) => {
          const n = saved.filter((e) => e.simulationId === l.model.id).length;
          return <button key={l.model.id} type="button" className={`chip ${filter === l.model.id ? 'is-active' : ''}`} aria-pressed={filter === l.model.id} onClick={() => setFilter(l.model.id)}>{l.model.meta.shortTitle} ({n})</button>;
        })}
      </div>

      {list.length === 0 ? (
        <div className="empty">
          <Icon name="folder" size={32} />
          <h2>No hay experimentos guardados</h2>
          <p className="muted">Abre un laboratorio y pulsa “Guardar”, o importa un archivo <code>.json</code>.</p>
        </div>
      ) : (
        <ul className="saved-list">
          {list.map((e) => {
            const lab = getLab(e.simulationId);
            return (
              <li key={e.id} className="saved" style={{ ['--lab-accent' as string]: lab ? `var(${lab.model.meta.accent})` : 'var(--text-3)' }}>
                <div className="saved__main">
                  <span className="saved__lab">{lab?.model.meta.title ?? e.simulationId}</span>
                  <h3 className="saved__title">{e.title}</h3>
                  {e.notes && <p className="saved__notes">{e.notes}</p>}
                  <p className="saved__dates muted small">Creado {formatDate(e.createdAt)}{e.updatedAt !== e.createdAt ? ` · modificado ${formatDate(e.updatedAt)}` : ''} · nivel {e.view.level}</p>
                </div>
                <div className="saved__actions">
                  <button type="button" className="btn btn--primary btn--sm" onClick={() => navigate({ name: 'lab', id: e.simulationId, saved: e.id })} disabled={!lab} aria-label={`Abrir ${e.title}`}><Icon name="play" size={14} />Abrir</button>
                  <button type="button" className="icon-btn" onClick={() => setEditing(e)} aria-label={`Renombrar ${e.title}`} title="Renombrar y editar notas"><Icon name="edit" /></button>
                  <button type="button" className="icon-btn" onClick={() => duplicate(e)} aria-label={`Duplicar ${e.title}`} title="Duplicar"><Icon name="copy" /></button>
                  <button type="button" className="icon-btn" onClick={() => downloadText(`${safeFileName(e.title)}.rlab.json`, serializeExperiment(e))} aria-label={`Exportar ${e.title}`} title="Exportar"><Icon name="download" /></button>
                  <button type="button" className="icon-btn icon-btn--danger" onClick={() => remove(e)} aria-label={`Eliminar ${e.title}`} title="Eliminar"><Icon name="trash" /></button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <EditDialog file={editing} onClose={() => setEditing(null)} />

      <Dialog open={!!report} title="Resultado de la importación" onClose={() => setReport(null)} footer={<button type="button" className="btn btn--primary" onClick={() => setReport(null)}>Aceptar</button>}>
        {report && (
          <div className="import-report">
            <p><strong>{report.count}</strong> experimento(s) importado(s).</p>
            {report.errors.length > 0 && <><h3 className="text-critical">Errores</h3><ul className="bullets">{report.errors.map((e, i) => <li key={i}>{e}</li>)}</ul></>}
            {report.warnings.length > 0 && <><h3>Avisos</h3><ul className="bullets">{report.warnings.map((e, i) => <li key={i}>{e}</li>)}</ul></>}
          </div>
        )}
      </Dialog>
    </div>
  );
}

function EditDialog({ file, onClose }: { file: ExperimentFile | null; onClose: () => void }) {
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [lastId, setLastId] = useState<string | null>(null);
  if (file && file.id !== lastId) { setLastId(file.id); setTitle(file.title); setNotes(file.notes); }
  const save = () => {
    if (!file) return;
    savedStore.set((s) => s.map((e) => (e.id === file.id ? { ...e, title: title.trim() || e.title, notes, updatedAt: new Date().toISOString() } : e)));
    setLastId(null);
    onClose();
  };
  return (
    <Dialog open={!!file} title="Renombrar experimento" onClose={() => { setLastId(null); onClose(); }}
      footer={<><button type="button" className="btn btn--ghost" onClick={() => { setLastId(null); onClose(); }}>Cancelar</button><button type="button" className="btn btn--primary" onClick={save}>Guardar cambios</button></>}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label className="field"><span className="field__label">Título</span><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} autoFocus /></label>
        <label className="field"><span className="field__label">Notas</span><textarea className="input" rows={5} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={20000} /></label>
      </form>
    </Dialog>
  );
}
