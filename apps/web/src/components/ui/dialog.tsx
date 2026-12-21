'use client';

import * as D from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const overlay = 'fixed inset-0 z-50 bg-ink/50 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0';

interface PanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  /** Pinned below the scrolling body. */
  footer?: React.ReactNode;
  className?: string;
}

function Shell({ open, onOpenChange, title, description, children, footer, className, side }: PanelProps & { side: 'center' | 'right' }) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className={overlay} />
        <D.Content
          {...(description ? {} : { 'aria-describedby': undefined })}
          className={cn(
            'fixed z-50 flex flex-col bg-card text-card-foreground shadow-lift duration-300 ease-out focus:outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:duration-200',
            side === 'center'
              ? 'left-1/2 top-1/2 max-h-[88dvh] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-xl border data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95'
              : 'inset-y-0 right-0 h-dvh w-full max-w-xl border-l data-[state=open]:slide-in-from-right data-[state=closed]:slide-out-to-right',
            className,
          )}
        >
          <div className="flex items-start justify-between gap-4 border-b px-5 py-4">
            <div className="min-w-0">
              <D.Title className="font-display text-lg font-semibold leading-tight">{title}</D.Title>
              {description && <D.Description className="mt-1 text-sm text-muted-foreground">{description}</D.Description>}
            </div>
            <D.Close asChild>
              <Button variant="ghost" size="icon" className="-mr-2 -mt-1 h-9 w-9 shrink-0" aria-label="Close">
                <X />
              </Button>
            </D.Close>
          </div>
          <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
          {footer && <div className="flex flex-wrap justify-end gap-2 border-t px-5 py-4">{footer}</div>}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

export const Dialog = (p: PanelProps) => <Shell {...p} side="center" />;
/** Side panel: keeps the list behind it in view while one item is edited. */
export const Sheet = (p: PanelProps) => <Shell {...p} side="right" />;

interface ConfirmOptions {
  title: string;
  description: string;
  confirm: string;
  destructive?: boolean;
}

/** `const [confirm, dialog] = useConfirm()`; render `dialog`, then `if (await confirm({...})) …`. */
export function useConfirm() {
  const [state, setState] = React.useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);
  // The last text stays mounted while the closing animation runs.
  const last = React.useRef<ConfirmOptions | null>(null);
  if (state) last.current = state;
  const close = (v: boolean) => {
    state?.resolve(v);
    setState(null);
  };
  const confirm = React.useCallback((o: ConfirmOptions) => new Promise<boolean>((resolve) => setState({ ...o, resolve })), []);
  const shown = last.current;
  const dialog = (
    <Dialog
      open={!!state}
      onOpenChange={(o) => !o && close(false)}
      title={shown?.title ?? ''}
      className="max-w-md"
      footer={
        <>
          <Button variant="outline" onClick={() => close(false)}>
            Cancel
          </Button>
          <Button variant={shown?.destructive ? 'destructive' : 'default'} onClick={() => close(true)}>
            {shown?.confirm}
          </Button>
        </>
      }
    >
      <p className="text-sm text-muted-foreground">{shown?.description}</p>
    </Dialog>
  );
  return [confirm, dialog] as const;
}
