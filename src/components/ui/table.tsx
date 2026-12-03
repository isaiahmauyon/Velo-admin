import type {ComponentProps} from 'react';
import {cn} from '@/lib/utils';
export function Table(props:ComponentProps<'table'>){return <div className="w-full overflow-auto"><table {...props} className={cn('w-full text-sm',props.className)}/></div>}
export function TableHeader(props:ComponentProps<'thead'>){return <thead {...props} className="border-b bg-muted/50 text-xs text-muted-foreground"/>}
export function TableBody(props:ComponentProps<'tbody'>){return <tbody {...props} className="divide-y"/>}
export function TableRow(props:ComponentProps<'tr'>){return <tr {...props} className="transition-colors hover:bg-muted/35"/>}
export function TableHead(props:ComponentProps<'th'>){return <th {...props} className={cn('px-5 py-3 text-left font-medium',props.className)}/>}
export function TableCell(props:ComponentProps<'td'>){return <td {...props} className={cn('px-5 py-4',props.className)}/>}
