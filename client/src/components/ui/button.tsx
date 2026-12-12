import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import type { ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

const lift = 'hover:-translate-y-0.5 hover:shadow-[0_6px_16px_rgba(60,64,67,0.18)]';
const press = 'active:translate-y-0 active:shadow-[0_1px_2px_rgba(60,64,67,0.24)]';
const filled = `border-transparent text-white shadow-[0_1px_2px_rgba(60,64,67,0.24)] ${lift} ${press}`;

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full border font-sans font-semibold transition-[transform,box-shadow,background-color,border-color,color] disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4',
  {
    variants: {
      variant: {
        default: `bg-action hover:bg-action-hover ${filled}`,
        blue: `bg-g-blue-solid hover:bg-g-blue-solid-hover ${filled}`,
        green: `bg-g-green-solid hover:bg-g-green-solid-hover ${filled}`,
        red: `bg-g-red-solid hover:bg-g-red-solid-hover ${filled}`,
        outline: `border-line bg-panel text-paper shadow-[0_1px_2px_rgba(60,64,67,0.1)] hover:border-line-strong hover:bg-panel-2 ${lift} ${press}`,
        ghost: 'border-transparent bg-transparent text-link hover:bg-g-blue-soft',
      },
      size: {
        default: 'h-11 px-6 text-sm',
        sm: 'h-9 px-4 text-sm',
        lg: 'h-13 px-8 text-base',
        icon: 'h-10 w-10',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Component = asChild ? Slot : 'button';
  return <Component className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
