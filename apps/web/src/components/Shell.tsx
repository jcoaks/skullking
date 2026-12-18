import { type ReactNode, useEffect, useRef } from 'react';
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
  const bar = useRef<HTMLElement>(null);
  // The header wraps on narrow windows: the side drawer starts right under it, whatever its height.
  useEffect(() => {
    const el = bar.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const set = () =>
      document.documentElement.style.setProperty('--alto-cab', `${el.offsetHeight}px`);
    set();
    const obs = new ResizeObserver(set);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return (
    <>
      <Grain />
      <div className="app">
        <header ref={bar} className={`cabecera${compact ? ' compacta' : ''}`}>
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
