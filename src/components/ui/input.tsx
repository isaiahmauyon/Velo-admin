import * as React from 'react';
import {cn} from '@/lib/utils';
export function Input({className,...props}:React.ComponentProps<'input'>){return <input data-slot="input" className={cn('flex h-9 w-full min-w-0 rounded-lg border border-input bg-background px-3 py-1 text-sm shadow-xs outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50',className)} {...props}/>}
