import { forwardRef } from "react";
import { Link } from "react-router-dom";

export const Button = forwardRef(function Button({
  children,
  to,
  variant = "primary",
  className = "",
  ...props
}, ref) {
  const classes = `button button-${variant} ${className}`.trim();
  if (to) {
    return (
      <Link to={to} className={classes} ref={ref} {...props}>
        {children}
      </Link>
    );
  }
  return (
    <button className={classes} ref={ref} {...props}>
      {children}
    </button>
  );
});
