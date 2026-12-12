import type { InputHTMLAttributes, Ref, TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

const field =
  'w-full rounded-xl border border-line bg-panel px-3.5 text-sm text-paper placeholder:text-muted/70 focus:border-action focus:ring-4 focus:ring-g-blue/15 focus:outline-none disabled:bg-panel-2 disabled:opacity-60 aria-[invalid=true]:border-g-red';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  ref?: Ref<HTMLInputElement>;
}

export function Input({ className, ...props }: InputProps) {
  return <input className={cn(field, 'h-11', className)} {...props} />;
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(field, 'min-h-24 py-2.5 leading-relaxed', className)} {...props} />;
}
