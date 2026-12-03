'use client';
import {Switch as Primitive} from 'radix-ui';
import type {ComponentProps} from 'react';
export function Switch(props:ComponentProps<typeof Primitive.Root>){return <Primitive.Root {...props} className="inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full bg-muted transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=checked]:bg-primary disabled:opacity-50"><Primitive.Thumb className="size-5 translate-x-0.5 rounded-full bg-white shadow-sm transition-transform data-[state=checked]:translate-x-5"/></Primitive.Root>}
