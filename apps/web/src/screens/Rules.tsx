import { Link } from 'react-router';
import manual from '../../../../docs/manual.md?raw';
import { Shell } from '../components/Shell';
import { renderMarkdown } from '../lib/markdown';

export function Rules() {
  return (
    <Shell
      right={
        <Link className="btn sec peq" to="/">
          Volver
        </Link>
      }
    >
      <main className="principal">
        <article className="panel reglas">{renderMarkdown(manual)}</article>
      </main>
    </Shell>
  );
}
