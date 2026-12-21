/** System-wide copyright line, shown at the bottom of every layout and standalone page. */
export function PoweredBy({ className = "" }: { className?: string }) {
  return (
    <p className={`text-center text-xs text-neutral-500 ${className}`}>
      &copy; {new Date().getFullYear()} &middot; Powered by{" "}
      <span className="text-neutral-300">Renderedby PVT LTD</span>. All rights reserved.
    </p>
  );
}
