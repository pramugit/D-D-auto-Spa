/**
 * Business identity, from the D & D Auto Spa logo/banner PDF. One place to
 * change the name, logo, address and phone numbers shown across the app.
 * (The public website's contact bar is editable separately under Website
 * Gallery → Contact Bar.)
 *
 * The public live demo is built with VITE_DEMO_BRAND=true: it then shows a
 * neutral "Vehicle Service Station" with the RenderedBy logo, so no real
 * business appears in it.
 */
export interface Brand {
  name: string;
  tagline: string;
  slogan: string;
  address: string;
  phones: string[];
  /** Wide logo for dark surfaces. */
  logo: string;
  /** Square icon (small headers, favicon). */
  icon: string;
}

const DD_AUTO_SPA: Brand = {
  name: "D & D Auto Spa",
  tagline: "Premium Car Wash & Detailing",
  slogan: "Wash • Polish • Protect",
  address: "431/D, Ihala Kosgama, Kosgama",
  phones: ["+94 71 969 7014", "+94 72 310 2373"],
  /** White + red artwork on a transparent background — for dark surfaces. */
  logo: "/brand/logo.png",
  icon: "/brand/favicon-192.png",
};

const DEMO: Brand = {
  name: "Vehicle Service Station",
  tagline: "Service station management",
  slogan: "Book • Service • Deliver",
  address: "Live demo by RenderedBy",
  phones: [],
  logo: "/brand/demo-logo.svg",
  icon: "/brand/demo-favicon-192.png",
};

export const IS_DEMO_BRAND = import.meta.env.VITE_DEMO_BRAND === "true";

export const BRAND: Brand = IS_DEMO_BRAND ? DEMO : DD_AUTO_SPA;

export const telHref = (phone: string) => `tel:${phone.replace(/[^+\d]/g, "")}`;
