import { useEffect, useId, useRef, useState } from 'react';
import { iconButton, textButton } from './buttons';
import { MoreIcon } from './icons';

export interface MenuItem {
  label: string;
  /** A second line under the label, for a caveat that must be seen before choosing. */
  hint?: string;
  onSelect(): void;
  disabled?: boolean;
}

/**
 * A button opening a menu: Arrow keys move, Enter/Space select, Escape closes and returns focus.
 * It is a ⋯ icon button unless `trigger` gives it visible text.
 */
export default function CardMenu({ label, items, trigger: triggerText }: { label: string; items: MenuItem[]; trigger?: string }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const enabled = (): HTMLButtonElement[] =>
    Array.from(root.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? []);

  useEffect(() => {
    if (!open) return;
    enabled()[0]?.focus();
    const onPointer = (e: PointerEvent): void => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [open]);

  const close = (): void => {
    setOpen(false);
    trigger.current?.focus();
  };

  return (
    <div ref={root} className="relative">
      <button
        ref={trigger}
        type="button"
        className={triggerText ? textButton : iconButton}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((v) => !v)}
      >
        {triggerText ?? <MoreIcon />}
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          className="absolute end-0 top-full z-20 mt-1 flex min-w-56 flex-col rounded-md border border-border bg-surface-raised p-1"
          onKeyDown={(e) => {
            const list = enabled();
            const i = list.indexOf(document.activeElement as HTMLButtonElement);
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              list[(i + 1) % list.length]?.focus();
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              list[(i - 1 + list.length) % list.length]?.focus();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              close();
            } else if (e.key === 'Tab') {
              setOpen(false);
            }
          }}
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              className="min-h-9 rounded-sm px-3 py-1 text-start text-sm hover:bg-surface focus:bg-surface disabled:opacity-40"
              onClick={() => {
                item.onSelect();
                close();
              }}
            >
              {item.label}
              {item.hint && <span className="block text-xs text-warning">{item.hint}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
