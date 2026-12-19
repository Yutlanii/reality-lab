import katex from 'katex';
import { memo, useMemo } from 'react';

/** KaTeX rendering (no eval, no network). Errors render the source instead of throwing. */
export const Tex = memo(function Tex({ tex, display = false, className = '' }: { tex: string; display?: boolean; className?: string }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(tex, { displayMode: display, throwOnError: false, strict: 'ignore', output: 'htmlAndMathml' });
    } catch {
      return tex;
    }
  }, [tex, display]);
  return <span className={`tex ${display ? 'tex--display' : ''} ${className}`} dangerouslySetInnerHTML={{ __html: html }} />;
});
