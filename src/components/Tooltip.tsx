import { useState, useRef, useEffect, useLayoutEffect, useCallback, type ReactNode } from 'react';
import { IconInfo } from './Icons';

interface TooltipProps {
  content: string;
  children?: ReactNode;
  position?: 'top' | 'bottom' | 'left' | 'right';
}

type TooltipAlign = 'start' | 'center' | 'end';

export function Tooltip({ content, children, position = 'bottom' }: TooltipProps) {
  const [open, setOpen] = useState(false);
  const [align, setAlign] = useState<TooltipAlign>('center');
  const triggerRef = useRef<HTMLButtonElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => setOpen(false), []);

  // Clamp horizontal alignment so popovers near viewport edges stay on-screen
  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
    if (rect.left < 160) {
      setAlign('start');
    } else if (vw - rect.right < 160) {
      setAlign('end');
    } else {
      setAlign('center');
    }
  }, [open]);

  // Close on click outside
  useEffect(() => {
    if (!open) return;
    const handleClick = (e: MouseEvent) => {
      if (
        tooltipRef.current &&
        !tooltipRef.current.contains(e.target as Node) &&
        triggerRef.current &&
        !triggerRef.current.contains(e.target as Node)
      ) {
        close();
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [open, close]);

  // Close on ESC
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [open, close]);

  const handleToggle = () => setOpen((prev) => !prev);

  return (
    <span className="tooltip-container">
      <button
        ref={triggerRef}
        type="button"
        className="tooltip-trigger"
        onClick={handleToggle}
        aria-label="More information"
        aria-expanded={open}
      >
        {children || <IconInfo size={14} />}
      </button>

      {open && (
        <div
          ref={tooltipRef}
          className={`tooltip-popover tooltip-${position} tooltip-align-${align}`}
          role="tooltip"
        >
          <div className="tooltip-content">
            {content.split('\n').map((line, i) => (
              <p key={i}>{line}</p>
            ))}
          </div>
        </div>
      )}
    </span>
  );
}
