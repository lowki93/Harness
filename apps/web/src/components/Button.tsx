import type { ButtonHTMLAttributes } from "react";
import { Spinner } from "./Spinner";

interface ButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "type"
> {
  readonly variant?: "primary" | "secondary";
  readonly loading?: boolean;
  readonly type?: "button" | "submit";
}

// While busy the button stays focusable (aria-disabled, not disabled) so keyboard focus is not lost; clicks are ignored.
export const Button = ({
  variant = "primary",
  loading = false,
  type = "button",
  disabled,
  onClick,
  children,
  ...rest
}: ButtonProps) => {
  const inactive = disabled === true || loading;
  return (
    <button
      {...rest}
      type={type}
      data-variant={variant}
      disabled={disabled === true}
      aria-disabled={inactive}
      aria-busy={loading}
      onClick={(event) =>
        inactive ? event.preventDefault() : onClick?.(event)
      }
    >
      {loading ? <Spinner /> : null}
      <span>{children}</span>
    </button>
  );
};
