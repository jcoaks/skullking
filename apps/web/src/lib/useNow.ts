import { useEffect, useState } from 'react';
import { serverNow } from '../store/room';

/** Server-corrected time, refreshed every `ms`. */
export function useServerNow(ms = 500): number {
  const [now, setNow] = useState(() => serverNow());
  useEffect(() => {
    const id = setInterval(() => setNow(serverNow()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}
