/** Remounts on every navigation, which gives each page its entrance. */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="duration-300 ease-out animate-in fade-in-0">{children}</div>;
}
