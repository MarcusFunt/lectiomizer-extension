import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { Slot } from 'radix-ui';
import { cn } from '@/lib/cn';

const variants = {
  primary: 'bg-accent bg-linear-to-r from-accent to-secondary text-accent-fg shadow-card hover:from-accent-hover hover:shadow-pop',
  secondary: 'bg-surface text-fg border border-border hover:bg-surface-2 hover:border-border-strong shadow-card',
  ghost: 'text-fg-muted hover:text-fg hover:bg-surface-2',
  soft: 'bg-accent-soft text-accent-soft-fg hover:brightness-[0.97]',
  danger: 'bg-danger text-white hover:brightness-95',
} as const;

// The `mobile:` sizes are the phone app's: a finger needs about 44px where a mouse is fine with 28.
// `sm` and `icon-sm` are drawn at 40px there and their tap area (the ::after) reaches 44. A button that
// is positioned by its className must repeat it for the phone (`absolute … mobile:absolute`).
const reach = "mobile:relative mobile:after:absolute mobile:after:-inset-0.5 mobile:after:content-['']";
const sizes = {
  sm: `h-7 px-2.5 text-[13px] gap-1.5 rounded-md mobile:h-10 mobile:px-3 mobile:text-[14.5px] mobile:rounded-lg ${reach}`,
  md: 'h-9 px-3.5 text-sm gap-2 rounded-lg mobile:h-11 mobile:px-4 mobile:text-[15px] mobile:rounded-xl',
  lg: 'h-11 px-5 text-[15px] gap-2 rounded-xl mobile:h-12 mobile:text-base',
  icon: 'size-9 rounded-lg mobile:size-11 mobile:rounded-xl mobile:[&_svg]:size-[18px]',
  'icon-sm': `size-7 rounded-md mobile:size-10 mobile:rounded-lg mobile:[&_svg]:size-[18px] ${reach}`,
} as const;

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  asChild?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', asChild, className, type, ...props },
  ref,
) {
  const Comp: any = asChild ? Slot.Root : 'button';
  return (
    <Comp
      ref={ref}
      type={asChild ? undefined : (type ?? 'button')}
      className={cn(
        // Pressing scales the button down a touch: the interface heard you. Same curve back out.
        'inline-flex shrink-0 items-center justify-center font-medium whitespace-nowrap transition-[background-color,border-color,color,box-shadow,filter,transform] duration-160 ease-out select-none active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  );
});
