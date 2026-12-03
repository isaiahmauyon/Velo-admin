'use client';
import {Checkbox as Primitive} from 'radix-ui';
import {Check} from 'lucide-react';
import type {ComponentProps} from 'react';
export function Checkbox(props:ComponentProps<typeof Primitive.Root>){return <Primitive.Root {...props} className="flex size-4 shrink-0 items-center justify-center rounded border outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-white"><Primitive.Indicator><Check className="size-3"/></Primitive.Indicator></Primitive.Root>}
