import { clsx } from 'clsx';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes, useEffect } from 'react';

export function Button({ variant = 'ghost', size = 'md', className, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'quiet' | 'danger'; size?: 'sm' | 'md' }) {
  return (
    <button
      {...p}
      className={clsx(
        'inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-all duration-150 disabled:cursor-not-allowed disabled:opacity-40',
        size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-8 px-3.5 text-[13px]',
        variant === 'primary' && 'bg-violet-deep text-moon shadow-[inset_0_0_0_1px_#8950E6] hover:bg-violet hover:shadow-glow active:scale-[0.98]',
        variant === 'ghost' && 'bg-surface/60 text-moon shadow-rim hover:bg-[#1d1528] hover:text-violet-pale active:scale-[0.98]',
        variant === 'quiet' && 'text-muted hover:bg-surface hover:text-moon',
        variant === 'danger' && 'bg-[#2a1018] text-[#f0a7b0] shadow-[inset_0_0_0_1px_#5a2230] hover:bg-[#3a1520]',
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Panel({ title, actions, children, className, bodyClass }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={clsx('panel flex min-h-0 flex-col', className)}>
      {(title || actions) && (
        <header className="flex h-10 shrink-0 items-center justify-between border-b hairline px-3.5">
          <h3 className="rite text-[10.5px] text-violet-pale/80">{title}</h3>
          <div className="flex items-center gap-1.5">{actions}</div>
        </header>
      )}
      <div className={clsx('min-h-0 flex-1', bodyClass ?? 'overflow-auto p-3.5')}>{children}</div>
    </section>
  );
}

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={clsx('flex flex-col gap-1', className)}>
      <span className="text-[11px] font-medium uppercase tracking-wider text-muted">{label}</span>
      {children}
      {hint && <span className="text-[11px] text-muted/80">{hint}</span>}
    </label>
  );
}

const inputCls = 'h-8 w-full rounded-md bg-void px-2.5 text-[13px] text-moon shadow-rim placeholder:text-muted/60 focus:shadow-[inset_0_0_0_1px_#8950E6] focus:outline-none';
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={clsx(inputCls, p.className)} />;
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={clsx(inputCls, 'h-auto py-2 leading-relaxed', p.className)} />;
export const Select = ({ children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={clsx(inputCls, 'pr-6', p.className)}>{children}</select>;

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} className="inline-flex items-center gap-2 text-[13px] disabled:opacity-40">
      <span className={clsx('relative h-[18px] w-8 rounded-full transition-colors', checked ? 'bg-violet-deep shadow-[inset_0_0_0_1px_#A779FF]' : 'bg-void shadow-rim')}>
        <span className={clsx('absolute top-[3px] h-3 w-3 rounded-full transition-all', checked ? 'left-[17px] bg-violet-pale' : 'left-[3px] bg-muted')} />
      </span>
      {label}
    </button>
  );
}

export function Badge({ children, tone = 'muted', title }: { children: ReactNode; tone?: 'muted' | 'violet' | 'ok' | 'warn' | 'bad'; title?: string }) {
  return (
    <span title={title} className={clsx('inline-flex h-5 items-center gap-1 whitespace-nowrap rounded px-1.5 text-[10.5px] font-medium',
      tone === 'muted' && 'bg-surface text-muted shadow-rim', tone === 'violet' && 'bg-violet-deep/30 text-violet-pale shadow-[inset_0_0_0_1px_#5522A8]',
      tone === 'ok' && 'bg-[#0f231c] text-ok shadow-[inset_0_0_0_1px_#1f4a39]', tone === 'warn' && 'bg-[#2a2210] text-warn shadow-[inset_0_0_0_1px_#4d3f1c]',
      tone === 'bad' && 'bg-[#2a1018] text-bad shadow-[inset_0_0_0_1px_#5a2230]')}>
      {children}
    </span>
  );
}

export function Modal({ open, onClose, title, children, width = 560 }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; width?: number }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose}>
          <motion.div role="dialog" aria-modal className="panel ornament max-h-[86vh] overflow-hidden" style={{ width }} initial={{ y: 12, scale: 0.98, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} exit={{ y: 8, opacity: 0 }} transition={{ duration: 0.18 }} onMouseDown={(e) => e.stopPropagation()}>
            <header className="flex h-11 items-center justify-between border-b hairline px-4">
              <h2 className="rite text-xs text-violet-pale">{title}</h2>
              <Button variant="quiet" size="sm" aria-label="Close" onClick={onClose}><X size={14} /></Button>
            </header>
            <div className="max-h-[calc(86vh-44px)] overflow-auto p-4">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: Array<{ id: T; label: ReactNode }> }) {
  return (
    <div className="flex gap-0.5 rounded-md bg-void p-0.5 shadow-rim" role="tablist">
      {items.map((i) => (
        <button key={i.id} role="tab" aria-selected={value === i.id} onClick={() => onChange(i.id)}
          className={clsx('relative h-7 rounded px-3 text-xs transition-colors', value === i.id ? 'text-moon' : 'text-muted hover:text-moon')}>
          {value === i.id && <motion.span layoutId="tab-pill" className="absolute inset-0 rounded bg-surface shadow-[inset_0_0_0_1px_#3a2a52]" transition={{ duration: 0.18 }} />}
          <span className="relative">{i.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center">
      {icon && <div className="text-violet/70">{icon}</div>}
      <p className="script text-lg text-violet-pale/90">{title}</p>
      {children && <div className="max-w-sm text-xs leading-relaxed text-muted">{children}</div>}
    </div>
  );
}

export function Progress({ value, className }: { value: number; className?: string }) {
  return (
    <div className={clsx('h-1 overflow-hidden rounded-full bg-void shadow-rim', className)}>
      <div className="h-full rounded-full bg-gradient-to-r from-violet-deep to-violet-spectral transition-[width] duration-300" style={{ width: `${Math.max(0, Math.min(100, value * 100))}%` }} />
    </div>
  );
}

export const Kbd = ({ children }: { children: ReactNode }) => <kbd className="rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] text-muted shadow-rim">{children}</kbd>;
