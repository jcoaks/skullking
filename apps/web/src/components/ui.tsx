import { type ReactNode, useEffect, useRef, useState } from 'react';

const AVATAR_COLORS = [
  '#D2A038',
  '#8FB7C9',
  '#D98A62',
  '#9DBF8A',
  '#B9A0D0',
  '#E0A8A8',
  '#A8C8B8',
  '#C9B27A',
];

export function avatarColor(index: number): string {
  return AVATAR_COLORS[Math.abs(index) % AVATAR_COLORS.length] as string;
}

/** One portrait per seat: up to 8 humans at the table. */
const PORTRAITS = 8;

/** Portrait of a human seat. Keyed by the seat id (p1, p2…), which never changes, so a player keeps
 *  the same face in the lobby and at the shuffled table. Bots show a robot instead. */
function portraitFor(playerId: string | undefined): string | null {
  const n = Number(playerId?.replace(/^p/, ''));
  if (!Number.isInteger(n) || n < 1) return null;
  return `/art/avatares/humano-${((n - 1) % PORTRAITS) + 1}.webp`;
}

export function Avatar({
  name,
  index,
  small = false,
  playerId,
  bot,
}: {
  name: string;
  index: number;
  small?: boolean;
  playerId?: string;
  bot?: boolean;
}) {
  const [broken, setBroken] = useState(false);
  if (bot) {
    return (
      <span
        className={`dob bot${small ? ' chico' : ''}`}
        style={{ background: avatarColor(index) }}
        role="img"
        aria-label="Bot"
        title="Bot"
      >
        <Robot />
      </span>
    );
  }
  const portrait = broken ? null : portraitFor(playerId);
  return (
    <span
      className={`dob${small ? ' chico' : ''}${portrait ? ' foto' : ''}`}
      style={{ background: avatarColor(index) }}
      aria-hidden="true"
    >
      {portrait ? (
        <img src={portrait} alt="" draggable={false} onError={() => setBroken(true)} />
      ) : (
        (name.trim().charAt(0) || '?').toUpperCase()
      )}
    </span>
  );
}

/** The face of every bot: a robot head drawn in ink on the colour of its seat. */
function Robot() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3.5V8 M5 8h14v11H5z M2.5 12v3.5 M21.5 12v3.5 M9.5 16h5" />
      <path d="M9 12.2v.1 M15 12.2v.1" strokeWidth="3" />
      <circle cx="12" cy="3.2" r="1.2" />
    </svg>
  );
}

export function Rosa() {
  const [broken, setBroken] = useState(false);
  if (!broken) {
    return (
      <img
        className="rosa"
        src="/art/mesa/rosa.png"
        alt=""
        aria-hidden="true"
        draggable={false}
        onError={() => setBroken(true)}
      />
    );
  }
  return (
    <svg
      className="rosa"
      viewBox="0 0 100 100"
      fill="none"
      stroke="#F4E9CC"
      strokeWidth="0.6"
      aria-hidden="true"
    >
      <path d="M50 4a46 46 0 1 0 0 92a46 46 0 1 0 0-92z M50 14a36 36 0 1 0 0 72a36 36 0 1 0 0-72z M50 2L56 44L98 50L56 56L50 98L44 56L2 50L44 44z M18 18L47 47 M82 18L53 47 M18 82L47 53 M82 82L53 53" />
    </svg>
  );
}

export function Grain() {
  return (
    <svg className="grano" aria-hidden="true">
      <filter id="grano">
        <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="2" />
        <feColorMatrix type="matrix" values="0 0 0 0 0.25 0 0 0 0 0.15 0 0 0 0 0.05 0 0 0 0.22 0" />
      </filter>
      <rect width="100%" height="100%" filter="url(#grano)" />
    </svg>
  );
}

export function Logo() {
  const [broken, setBroken] = useState(false);
  if (!broken) {
    return (
      <img
        className="logo"
        src="/art/inicio/logo.png"
        alt=""
        aria-hidden="true"
        width={42}
        height={42}
        onError={() => setBroken(true)}
      />
    );
  }
  return (
    <svg
      width="30"
      height="30"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#8E2018"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3a8 8 0 0 0-5 14v3h10v-3a8 8 0 0 0-5-14z M9 11h.01 M15 11h.01 M10 16v4 M14 16v4" />
    </svg>
  );
}

export function XRoute() {
  return (
    <div className="ruta" aria-hidden="true">
      <i />
      <svg
        role="presentation"
        width="28"
        height="28"
        viewBox="0 0 24 24"
        fill="none"
        stroke="#8E2018"
        strokeWidth="3.2"
        strokeLinecap="round"
      >
        <path d="M5 5l14 14 M19 5L5 19" />
      </svg>
    </div>
  );
}

export function Dialog({
  title,
  children,
  onClose,
  wide,
}: {
  title: string;
  children: ReactNode;
  onClose?: () => void;
  /** Room for a row of cards. */
  wide?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  // Move focus into the dialog when it opens and give it back when it closes (keyboard and screen readers).
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>('button, [href], input')?.focus();
    return () => before?.focus?.();
  }, []);
  return (
    <div className="velo">
      <div
        ref={box}
        className={`panel dialogo pila${wide ? ' ancho' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

/** "0:42" */
export function clock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
