import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Ellipsis } from 'lucide-react';

/** A button that opens a list of actions. Items: {label, icon, onSelect, tone, disabled}. Falsy items are skipped. */
export function Menu({ label, items, trigger, className = 'icon-button' }) {
  const [position, setPosition] = useState(null);
  const buttonRef = useRef(null);
  const listRef = useRef(null);
  const visible = items.filter(Boolean);
  const close = () => setPosition(null);

  const toggle = () => {
    if (position) return close();
    const rect = buttonRef.current.getBoundingClientRect();
    const opensUp = rect.bottom + visible.length * 38 + 20 > window.innerHeight;
    const alignsLeft = rect.right < 230;
    return setPosition({
      ...(alignsLeft ? { left: rect.left } : { right: document.documentElement.clientWidth - rect.right }),
      ...(opensUp ? { bottom: window.innerHeight - rect.top + 4 } : { top: rect.bottom + 4 }),
    });
  };

  useEffect(() => {
    if (!position) return undefined;
    listRef.current?.querySelector('button:not(:disabled)')?.focus();
    const onPointer = (event) => {
      if (!listRef.current?.contains(event.target) && !buttonRef.current?.contains(event.target)) close();
    };
    document.addEventListener('pointerdown', onPointer);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [position]);

  const onKeyDown = (event) => {
    if (event.key === 'Escape' || event.key === 'Tab') {
      close();
      buttonRef.current.focus();
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const buttons = [...listRef.current.querySelectorAll('button:not(:disabled)')];
    const step = event.key === 'ArrowDown' ? 1 : -1;
    buttons.at((buttons.indexOf(document.activeElement) + step) % buttons.length)?.focus();
  };

  if (!visible.length) return null;
  return (
    <>
      <button ref={buttonRef} type="button" className={className} aria-label={label} title={trigger ? undefined : label}
        aria-haspopup="menu" aria-expanded={Boolean(position)} onClick={toggle}>
        {trigger ?? <Ellipsis size={17} aria-hidden />}
      </button>
      {position && createPortal(
        <div ref={listRef} className="menu" role="menu" aria-label={label} style={position} onKeyDown={onKeyDown}>
          {visible.map(({ label: text, icon: Icon, onSelect, tone, disabled }) => (
            <button key={text} type="button" role="menuitem" disabled={disabled} className={tone === 'danger' ? 'is-danger' : ''}
              onClick={() => { close(); buttonRef.current?.focus(); onSelect(); }}>
              {Icon && <Icon size={16} aria-hidden />}{text}
            </button>
          ))}
        </div>, document.body)}
    </>
  );
}
