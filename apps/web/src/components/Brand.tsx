import type { Organization } from "../types";

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/**
 * Tanafos's mark: the rub‘ el-ḥizb (۞), the eight-pointed star that divides the
 * mushaf into the أحزاب every competition class is counted in.
 */
export function TanafosMark({
  className,
  tone = "accent",
}: {
  className?: string;
  /** `accent` on dark or coloured grounds, `primary` on paper. */
  tone?: "accent" | "primary";
}) {
  const color = tone === "accent" ? "rgb(var(--c-accent))" : "rgb(var(--c-primary))";
  return (
    <svg
      viewBox="0 0 48 48"
      className={className ?? "h-8 w-8"}
      role="img"
      aria-label="تنافس"
    >
      <g
        transform="translate(24 24)"
        fill="none"
        stroke={color}
        strokeWidth="2.6"
        strokeLinejoin="round"
      >
        <rect x="-14" y="-14" width="28" height="28" />
        <rect x="-14" y="-14" width="28" height="28" transform="rotate(45)" />
      </g>
      <circle cx="24" cy="24" r="4.4" fill={color} />
    </svg>
  );
}

/** The name, set in the heading face with its full vocalisation. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cx("font-headline-lg font-semibold leading-none", className)}>
      تَنَافُسْ
    </span>
  );
}

/** An organization's logo, or its initial on the organization's own colour. */
export function OrgLogo({
  organization,
  className,
}: {
  organization: Pick<Organization, "name" | "logo">;
  className?: string;
}) {
  const box = cx(
    "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-xl",
    className ?? "h-10 w-10",
  );
  if (organization.logo) {
    return (
      <img
        src={organization.logo}
        alt={`شعار ${organization.name}`}
        className={cx(box, "bg-white object-contain")}
      />
    );
  }
  // Skip a leading «جمعية» so two associations do not share the same initial.
  const word =
    organization.name
      .trim()
      .split(/\s+/)
      .find((w) => !/^(جمعية|جمعيّة|الجمعية|فرع|نادي)$/.test(w)) ??
    organization.name.trim();
  return (
    <span
      aria-hidden
      className={cx(box, "bg-primary font-headline-lg text-on-primary")}
      style={{ fontSize: "1.1em" }}
    >
      {word.replace(/^ال/, "").charAt(0) || "ج"}
    </span>
  );
}

/**
 * A field of interlaced eight-pointed stars, drawn in the current text colour.
 * Used large and faint behind the sign-in panel.
 */
export function StarLattice({ className }: { className?: string }) {
  return (
    <svg className={className} aria-hidden width="100%" height="100%">
      <defs>
        <pattern
          id="tanafos-lattice"
          width="96"
          height="96"
          patternUnits="userSpaceOnUse"
        >
          <g
            transform="translate(48 48)"
            fill="none"
            stroke="currentColor"
            strokeWidth="1"
          >
            <rect x="-28" y="-28" width="56" height="56" />
            <rect x="-28" y="-28" width="56" height="56" transform="rotate(45)" />
            <circle r="9" />
          </g>
          <g fill="none" stroke="currentColor" strokeWidth="1">
            <path d="M0 48h8M88 48h8M48 0v8M48 88v8" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#tanafos-lattice)" />
    </svg>
  );
}
