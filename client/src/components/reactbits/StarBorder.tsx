import type { AnchorHTMLAttributes, ButtonHTMLAttributes, CSSProperties, ReactNode } from "react";

interface BaseProps {
  color?: string;
  speed?: string;
  thickness?: number;
  className?: string;
  innerClassName?: string;
  children: ReactNode;
}

type ButtonVariantProps = BaseProps & {
  as?: "button";
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "color" | "className" | "children">;

type AnchorVariantProps = BaseProps & {
  as: "a";
} & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "color" | "className" | "children">;

type DivVariantProps = BaseProps & {
  as: "div";
  style?: CSSProperties;
};

export type StarBorderProps = ButtonVariantProps | AnchorVariantProps | DivVariantProps;

/**
 * StarBorder (adapted from React Bits, MIT): dual-orbit luminous border highlight for primary actions.
 */
export function StarBorder(props: StarBorderProps) {
  const {
    as = "button",
    color = "var(--tone-peacock)",
    speed = "5.5s",
    thickness = 1.5,
    className = "",
    innerClassName = "",
    children,
    ...rest
  } = props;

  const content = (
    <>
      <span
        aria-hidden="true"
        className="rb-star-glow rb-star-glow-bottom"
        style={{
          background: `radial-gradient(circle, ${color}, transparent 22%)`,
          animationDuration: speed,
        }}
      />
      <span
        aria-hidden="true"
        className="rb-star-glow rb-star-glow-top"
        style={{
          background: `radial-gradient(circle, ${color}, transparent 22%)`,
          animationDuration: speed,
        }}
      />
      <span
        className={`relative z-10 inline-flex w-full items-center justify-center gap-2 rounded-[11px] bg-card px-4 py-2.5 text-body font-medium text-foreground transition-colors hover:bg-muted ${innerClassName}`}
      >
        {children}
      </span>
    </>
  );

  const wrapperClass = `relative inline-block overflow-hidden rounded-xl border border-border/80 bg-card/80 ${className}`;
  const wrapperStyle: CSSProperties = { padding: `${thickness}px` };

  if (as === "a") {
    const anchorProps = rest as Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "color" | "className" | "children">;
    return (
      <a className={wrapperClass} style={wrapperStyle} {...anchorProps}>
        {content}
      </a>
    );
  }

  if (as === "div") {
    const divProps = rest as { style?: CSSProperties };
    return (
      <div className={wrapperClass} style={{ ...wrapperStyle, ...divProps.style }}>
        {content}
      </div>
    );
  }

  const buttonProps = rest as Omit<ButtonHTMLAttributes<HTMLButtonElement>, "color" | "className" | "children">;
  return (
    <button type={buttonProps.type ?? "button"} className={`${wrapperClass} cursor-pointer`} style={wrapperStyle} {...buttonProps}>
      {content}
    </button>
  );
}

export default StarBorder;
