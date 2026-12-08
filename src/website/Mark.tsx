const panel = (name: string, wash: string, color: string) => ({
  fill: `var(--${name}-wash, ${wash})`,
  stroke: `var(--${name}, ${color})`,
});

/**
 * The folded map in the three brand colors: Explain, Plan, Review. Colors come
 * from site.css so the mark follows the theme; the fallbacks are the light
 * values, used where no stylesheet applies, such as the favicon.
 */
export function Mark(props: { size?: number }) {
  const size = props.size ?? 28;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      strokeWidth={1.6}
      strokeLinejoin="round"
      aria-hidden
    >
      <path
        d="M3 9 12 5.5v18L3 27z"
        style={panel("explain", "#ecaaf6", "#d946ef")}
      />
      <path
        d="M12 5.5 20 9v18l-8-3.5z"
        style={panel("plan", "#90cdc8", "#0d9488")}
      />
      <path
        d="M20 9l9-3.5v18L20 27z"
        style={panel("review", "#fbbe94", "#f97316")}
      />
    </svg>
  );
}
