'use client';
import * as React from 'react';
import {Dialog as Primitive} from 'radix-ui';
import {X} from 'lucide-react';
import {cn} from '@/lib/utils';

export const Sheet = Primitive.Root;
export const SheetTrigger = Primitive.Trigger;
export const SheetClose = Primitive.Close;

export interface SheetContentProps extends React.ComponentProps<typeof Primitive.Content> {
  side?: 'top' | 'right' | 'bottom' | 'left';
}

export function SheetContent({children, className, side = 'right', ...props}: SheetContentProps) {
  const sideClasses = {
    top: 'inset-x-0 top-0 border-b data-[state=open]:slide-in-from-top data-[state=closed]:slide-out-to-top',
    bottom: 'inset-x-0 bottom-0 border-t data-[state=open]:slide-in-from-bottom data-[state=closed]:slide-out-to-bottom',
    left: 'inset-y-0 left-0 border-r w-full max-w-lg data-[state=open]:slide-in-from-left data-[state=closed]:slide-out-to-left',
    right: 'inset-y-0 right-0 border-l w-full max-w-lg data-[state=open]:slide-in-from-right data-[state=closed]:slide-out-to-right',
  };

  return (
    <Primitive.Portal>
      <Primitive.Overlay className="fixed inset-0 z-50 bg-black/35 data-[state=open]:animate-in data-[state=closed]:animate-out" />
      <Primitive.Content
        className={cn(
          'fixed z-50 flex flex-col overflow-y-auto bg-background p-6 shadow-xl outline-none data-[state=open]:animate-in data-[state=closed]:animate-out',
          sideClasses[side],
          className
        )}
        {...props}
      >
        <Primitive.Close className="absolute right-5 top-5 rounded-md p-1 text-muted-foreground hover:bg-muted" aria-label="Close">
          <X className="size-4" />
        </Primitive.Close>
        {children}
      </Primitive.Content>
    </Primitive.Portal>
  );
}

export function SheetHeader({children, className}: {children: React.ReactNode; className?: string}) {
  return <div className={cn('mb-6 space-y-1 pr-8', className)}>{children}</div>;
}

export function SheetTitle({children, className}: {children: React.ReactNode; className?: string}) {
  return <Primitive.Title className={cn('text-xl font-semibold tracking-tight', className)}>{children}</Primitive.Title>;
}

export function SheetDescription({children, className}: {children: React.ReactNode; className?: string}) {
  return <Primitive.Description className={cn('text-sm text-muted-foreground', className)}>{children}</Primitive.Description>;
}
