import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createStore } from '../../persistence/store';
import { useStore } from '../../app/engine-hooks';
import { Icon } from '../Icon';

/* ---------------------------------------------------------------- toasts */

export interface Toast {
  id: number;
  kind: 'info' | 'success' | 'warning' | 'error';
  title: string;
  body?: string;
}

const toastStore = createStore<Toast[]>([]);
let toastId = 0;

export function toast(kind: Toast['kind'], title: string, body?: string, ms = 4200): void {
  const id = ++toastId;
  toastStore.set((t) => [...t.slice(-3), { id, kind, title, body }]);
  window.setTimeout(() => toastStore.set((t) => t.filter((x) => x.id !== id)), ms);
}

const TOAST_ICON: Record<Toast['kind'], string> = { info: 'info', success: 'checkCircle', warning: 'warning', error: 'warning' };

export function Toaster() {
  const toasts = useStore(toastStore);
  return (
    <div className="toaster" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast--${t.kind}`}>
          <Icon name={TOAST_ICON[t.kind]} />
          <div>
            <div className="toast__title">{t.title}</div>
            {t.body && <div className="toast__body">{t.body}</div>}
          </div>
          <button type="button" className="icon-btn icon-btn--sm" aria-label="Cerrar aviso" onClick={() => toastStore.set((x) => x.filter((y) => y.id !== t.id))}><Icon name="x" size={14} /></button>
        </div>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- modal dialog */

export function Dialog({ open, title, onClose, children, footer, wide = false }: { open: boolean; title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className={`dialog ${wide ? 'dialog--wide' : ''}`} aria-labelledby={id} onClose={onClose} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      {open && (
        <>
          <header className="dialog__head">
            <h2 id={id}>{title}</h2>
            <button type="button" className="icon-btn" aria-label="Cerrar" onClick={onClose}><Icon name="x" /></button>
          </header>
          <div className="dialog__body">{children}</div>
          {footer && <footer className="dialog__foot">{footer}</footer>}
        </>
      )}
    </dialog>
  );
}

/* ---------------------------------------------------------------- confirm */

interface ConfirmState { open: boolean; title: string; body: string; action: string; resolve?: (ok: boolean) => void }
const confirmStore = createStore<ConfirmState>({ open: false, title: '', body: '', action: '' });

export function confirmAction(title: string, body: string, action = 'Confirmar'): Promise<boolean> {
  return new Promise((resolve) => confirmStore.set({ open: true, title, body, action, resolve }));
}

export function ConfirmHost() {
  const st = useStore(confirmStore);
  const close = (ok: boolean) => {
    st.resolve?.(ok);
    confirmStore.set({ open: false, title: '', body: '', action: '' });
  };
  return (
    <Dialog open={st.open} title={st.title} onClose={() => close(false)}
      footer={<>
        <button type="button" className="btn btn--ghost" onClick={() => close(false)}>Cancelar</button>
        <button type="button" className="btn btn--danger" onClick={() => close(true)} autoFocus>{st.action}</button>
      </>}>
      <p>{st.body}</p>
    </Dialog>
  );
}
