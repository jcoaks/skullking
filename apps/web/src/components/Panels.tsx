import { type ReactNode, useEffect, useRef } from 'react';

export type PanelId = 'puntos' | 'bitacora';

const ICONS: Record<PanelId | 'reglas', ReactNode> = {
  puntos: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  bitacora: (
    <>
      <path d="M5 4h11l3 3v13H5z" />
      <path d="M8 10h8M8 14h8M8 18h5" />
    </>
  ),
  reglas: <path d="M4 5h7v15H4zM13 5h7v15h-7z" />,
};

export function PanelIcon({ id }: { id: PanelId | 'reglas' }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      aria-hidden="true"
    >
      {ICONS[id]}
    </svg>
  );
}

/** A header button that opens or closes one of the side drawers. */
export function PanelButton({
  id,
  open,
  onToggle,
  children,
}: {
  id: PanelId;
  open: boolean;
  onToggle: (id: PanelId) => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="btn-panel"
      aria-pressed={open}
      aria-controls="cajon"
      onClick={() => onToggle(id)}
    >
      <PanelIcon id={id} />
      {children}
    </button>
  );
}

/**
 * A drawer on the right side, over the scoreboard column. Not modal: the table, your hand and the
 * timer stay visible and playable while it is open. Escape or the X closes it.
 */
export function Drawer({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Wider, for the score table of a big table. */
  wide?: boolean;
}) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: focus once per drawer, when its title changes
  useEffect(() => {
    close.current?.focus();
  }, [title]);
  return (
    <aside id="cajon" className={`cajon${wide ? ' ancho' : ''}`} aria-label={title}>
      <div className="cajon-h">
        <h2>{title}</h2>
        <button ref={close} type="button" className="cerrar" aria-label="Cerrar" onClick={onClose}>
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
      <div className="cajon-cuerpo">{children}</div>
      <p className="nota">La mesa sigue en juego detrás: puedes jugar con esto abierto.</p>
    </aside>
  );
}
