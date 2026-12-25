import { useEffect, useRef, useState } from 'react';

export const PAGES = [
  { id: 'live', label: 'Live' },
  { id: 'scorecard', label: 'Scorecard' },
  { id: 'balls', label: 'Balls' },
  { id: 'predict', label: 'Predict' },
  { id: 'chat', label: 'Chat' },
  { id: 'ask', label: 'Ask' },
];

const current = () => PAGES.find((p) => `#${p.id}` === location.hash)?.id ?? 'live';

// Which page is open, from the address (#chat), so Back works and a page can be shared.
export function useRoute() {
  const [page, setPage] = useState(current);
  useEffect(() => {
    const update = () => setPage(current());
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);

  // A new page starts at the top, and screen readers and the Tab key start from it too.
  const main = useRef(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [page]);
  return { page, main };
}
