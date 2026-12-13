/** Brand mark: an emerald C, its opening closed by a dot (a note call). Follows the theme. */
export default function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true" focusable="false">
      <rect width="28" height="28" rx="7" fill="var(--pill)" />
      <path
        d="M18.6 9.2A6.8 6.8 0 1 0 18.6 18.8"
        fill="none"
        stroke="var(--accent)"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <circle cx="20.6" cy="14" r="2" fill="var(--accent)" />
    </svg>
  );
}
