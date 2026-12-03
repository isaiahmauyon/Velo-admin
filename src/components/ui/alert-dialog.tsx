'use client';
import * as React from 'react';
import {AlertDialog as Primitive} from 'radix-ui';
export const AlertDialog=Primitive.Root;export const AlertDialogTrigger=Primitive.Trigger;export const AlertDialogCancel=Primitive.Cancel;export const AlertDialogAction=Primitive.Action;
export function AlertDialogContent({children}: {children:React.ReactNode}){return <Primitive.Portal><Primitive.Overlay className="fixed inset-0 z-50 bg-black/40"/><Primitive.Content className="fixed left-1/2 top-1/2 z-50 w-[min(92vw,440px)] -translate-x-1/2 -translate-y-1/2 rounded-xl border bg-background p-6 shadow-xl">{children}</Primitive.Content></Primitive.Portal>}
export function AlertDialogTitle({children}:{children:React.ReactNode}){return <Primitive.Title className="text-lg font-semibold">{children}</Primitive.Title>}
export function AlertDialogDescription({children}:{children:React.ReactNode}){return <Primitive.Description className="mt-2 text-sm text-muted-foreground">{children}</Primitive.Description>}
