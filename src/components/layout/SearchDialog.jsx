import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { keepPreviousData } from '@tanstack/react-query';
import { Building2, FileText, KanbanSquare, Lightbulb, Search, StickyNote, User } from 'lucide-react';
import { useServiceQuery } from '@/hooks/useService';
import { searchService } from '@/services';

const ICONS = { client: Building2, project: KanbanSquare, document: FileText, idea: Lightbulb, note: StickyNote, employee: User };

export function SearchDialog({ onClose }) {
  const navigate = useNavigate();
  const dialogRef = useRef(null);
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const isLongEnough = query.trim().length >= 2;
  const { data, isFetching, error } = useServiceQuery(['search', query], () => searchService.search(query), {
    enabled: isLongEnough, placeholderData: keepPreviousData,
  });
  const groups = isLongEnough ? data ?? [] : [];
  const items = groups.flatMap((group) => group.items.map((item) => ({ ...item, type: group.type })));

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => { setQuery(text); setActiveIndex(0); }, 150);
    return () => clearTimeout(timer);
  }, [text]);

  const open = (item) => { onClose(); navigate(item.path); };
  const onKeyDown = (event) => {
    if (event.key === 'Enter' && items[activeIndex]) { event.preventDefault(); open(items[activeIndex]); }
    if (!items.length || !['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    event.preventDefault();
    const next = (activeIndex + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    setActiveIndex(next);
    document.getElementById(`result-${next}`)?.scrollIntoView({ block: 'nearest' });
  };

  let index = -1;
  return (
    <dialog ref={dialogRef} className="search-dialog" aria-label="Search" onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === dialogRef.current) onClose(); }}>
      <div className="search-box">
        <Search size={19} aria-hidden />
        <input autoFocus role="combobox" aria-expanded={items.length > 0} aria-controls="search-results" aria-label="Search"
          aria-activedescendant={items.length ? `result-${activeIndex}` : undefined} autoComplete="off"
          placeholder="Search projects, documents and notes" value={text} onChange={(event) => setText(event.target.value)} onKeyDown={onKeyDown} />
        <kbd>Esc</kbd>
      </div>
      <div className="search-results" id="search-results" role="listbox" aria-label="Results">
        {groups.map((group) => (
          <div key={group.type} role="group" aria-label={group.label}>
            <h3>{group.label}</h3>
            {group.items.map((item) => {
              index += 1;
              const position = index;
              const Icon = ICONS[group.type];
              return (
                <button key={item.id} id={`result-${position}`} type="button" role="option" tabIndex={-1} aria-selected={position === activeIndex}
                  onMouseMove={() => setActiveIndex(position)} onClick={() => open(item)}>
                  <Icon size={17} aria-hidden /><span><strong>{item.title}</strong><small>{item.subtitle}</small></span>
                </button>
              );
            })}
          </div>
        ))}
        {!items.length && (
          <p className="search-hint">
            {error ? error.message : !isLongEnough ? 'Type at least two letters.' : isFetching ? 'Searching…' : `Nothing matches “${query}”.`}
          </p>
        )}
      </div>
    </dialog>
  );
}
