import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Grain, Logo } from './ui';

export function Shell({
  children,
  right,
  compact = false,
}: {
  children: ReactNode;
  right?: ReactNode;
  /** Many controls on the right: on phones the brand shrinks to its logo so the bar keeps one row. */
  compact?: boolean;
}) {
  return (
    <>
      <Grain />
      <div className="app">
        <header className={`cabecera${compact ? ' compacta' : ''}`}>
          <Link to="/" className="marca">
            <Logo />
            <span className="marca-txt">Skull King</span>
          </Link>
          <div className="cab-der">{right}</div>
        </header>
        {children}
      </div>
    </>
  );
}
