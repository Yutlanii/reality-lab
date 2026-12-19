import { useSyncExternalStore } from 'react';

/** Tiny hash router (works from file:// and inside the desktop webview). */
export type Route =
  | { name: 'home' }
  | { name: 'library' }
  | { name: 'lab'; id: string; experiment?: string; saved?: string; params?: string; view?: '2d' | '3d' }
  | { name: 'academy' }
  | { name: 'lesson'; course: string; lesson: string }
  | { name: 'solve'; topic?: string }
  | { name: 'problem'; id: string }
  | { name: 'experiments' }
  | { name: 'saved' }
  | { name: 'progress' }
  | { name: 'settings' };

export function parseHash(hash: string): Route {
  const h = hash.replace(/^#\/?/, '');
  const [path = '', query = ''] = h.split('?');
  const params = new URLSearchParams(query);
  const parts = path.split('/').filter(Boolean);
  switch (parts[0]) {
    case undefined:
    case '':
      return { name: 'home' };
    case 'library':
      return { name: 'library' };
    case 'lab':
      if (parts[1]) {
        const v = params.get('view');
        return { name: 'lab', id: decodeURIComponent(parts[1]), experiment: params.get('exp') ?? undefined, saved: params.get('saved') ?? undefined, params: params.get('p') ?? undefined, view: v === '3d' || v === '2d' ? v : undefined };
      }
      return { name: 'library' };
    case 'academy':
      if (parts[1] && parts[2]) return { name: 'lesson', course: decodeURIComponent(parts[1]), lesson: decodeURIComponent(parts[2]) };
      return { name: 'academy' };
    case 'solve':
      if (parts[1]) return { name: 'problem', id: decodeURIComponent(parts[1]) };
      return { name: 'solve', topic: params.get('topic') ?? undefined };
    case 'experiments':
      return { name: 'experiments' };
    case 'saved':
      return { name: 'saved' };
    case 'progress':
      return { name: 'progress' };
    case 'settings':
      return { name: 'settings' };
    default:
      return { name: 'home' };
  }
}

export function href(route: Route): string {
  switch (route.name) {
    case 'home': return '#/';
    case 'lab': {
      const q = new URLSearchParams();
      if (route.experiment) q.set('exp', route.experiment);
      if (route.saved) q.set('saved', route.saved);
      if (route.params) q.set('p', route.params);
      if (route.view) q.set('view', route.view);
      const qs = q.toString();
      return `#/lab/${encodeURIComponent(route.id)}${qs ? '?' + qs : ''}`;
    }
    case 'lesson': return `#/academy/${encodeURIComponent(route.course)}/${encodeURIComponent(route.lesson)}`;
    case 'problem': return `#/solve/${encodeURIComponent(route.id)}`;
    case 'solve': return route.topic ? `#/solve?topic=${encodeURIComponent(route.topic)}` : '#/solve';
    default: return `#/${route.name}`;
  }
}

export function navigate(route: Route): void {
  window.location.hash = href(route);
}

const subscribe = (fn: () => void) => {
  window.addEventListener('hashchange', fn);
  return () => window.removeEventListener('hashchange', fn);
};

export function useHash(): string {
  return useSyncExternalStore(subscribe, () => window.location.hash, () => '');
}
