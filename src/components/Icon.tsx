import type { CSSProperties } from 'react';

interface IconProps {
  /** Bootstrap Icons name without the `bi-` prefix, e.g. "search" */
  name: string;
  size?: number;
  className?: string;
  style?: CSSProperties;
  label?: string;
}

/** Single entry point for every icon/bullet in the app — Bootstrap Icons font. */
export function Icon({ name, size, className = '', style, label }: IconProps) {
  return (
    <i
      className={`bi bi-${name} ${className}`.trim()}
      style={size ? { fontSize: size, ...style } : style}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? 'img' : undefined}
    />
  );
}
