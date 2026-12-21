import { useEffect, useState } from "react";
import { BRAND } from "../config/brand";

const SHOW_MS = 2800; // how long the welcome stays fully visible
const FADE_MS = 600; // fade-out length

/**
 * Full-screen animated "Welcome to D & D Auto Spa" intro shown over the
 * public landing page. Plays every time the page loads or is refreshed;
 * click/tap or press any key to skip.
 */
export function WelcomeSplash() {
  const [phase, setPhase] = useState<"show" | "fade" | "done">("show");

  useEffect(() => {
    if (phase === "show") {
      const t = setTimeout(() => setPhase("fade"), SHOW_MS);
      return () => clearTimeout(t);
    }
    if (phase === "fade") {
      const t = setTimeout(() => setPhase("done"), FADE_MS);
      return () => clearTimeout(t);
    }
  }, [phase]);

  useEffect(() => {
    if (phase !== "show") return;
    const skip = () => setPhase("fade");
    window.addEventListener("keydown", skip);
    // Keep the page behind from scrolling while the intro is up.
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", skip);
      document.body.style.overflow = prevOverflow;
    };
  }, [phase]);

  if (phase === "done") return null;

  return (
    <div
      role="dialog"
      aria-label={`Welcome to ${BRAND.name}`}
      onClick={() => setPhase("fade")}
      className={`welcome-splash font-display fixed inset-0 z-[100] flex cursor-pointer flex-col items-center justify-center overflow-hidden bg-black px-6 text-center text-white transition-opacity ${
        phase === "fade" ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
      style={{ transitionDuration: `${FADE_MS}ms` }}
    >
      {/* Soft red glow behind the logo */}
      <div className="welcome-glow pointer-events-none absolute h-[28rem] w-[28rem] rounded-full bg-red-600/25 blur-3xl" />

      <img src={BRAND.logo} alt="" className="welcome-logo relative h-auto w-56 max-w-[70vw] sm:w-72" />

      <p className="welcome-line relative mt-8 text-sm font-semibold uppercase tracking-[0.4em] text-red-500" style={{ animationDelay: "500ms" }}>
        Welcome to
      </p>
      <h1 className="welcome-line relative mt-3 text-4xl font-extrabold sm:text-6xl" style={{ animationDelay: "800ms" }}>
        {BRAND.name}
      </h1>
      <div className="welcome-bar relative mt-5 h-1 w-40 rounded-full bg-red-600" style={{ animationDelay: "1100ms" }} />
      <p className="welcome-line relative mt-5 text-sm text-neutral-300 sm:text-base" style={{ animationDelay: "1300ms" }}>
        {BRAND.slogan}
      </p>

      <p className="welcome-line absolute bottom-8 text-xs text-neutral-500" style={{ animationDelay: "1800ms" }}>
        Tap anywhere to continue
      </p>
    </div>
  );
}
