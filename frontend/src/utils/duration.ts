/**
 * Job times — mirrors backend/src/services/durationService.ts so the time a
 * customer or staff member sees while choosing is the time the schedule uses.
 */
type ServiceLike = { durationMinutes: number; pricing?: { vehicleType: string; durationMinutes?: number | null }[] };
type PackageLike = { durationMinutes?: number | null; services: { service: ServiceLike }[] };

/**
 * A service's time for a vehicle type: the per-type time set in the
 * Service Catalog, or the service's own time when none is set (or no
 * vehicle is chosen yet).
 */
export function serviceMinutes(s: ServiceLike | null | undefined, vehicleType?: string | null): number {
  if (!s) return 0;
  const t = vehicleType ? s.pricing?.find((p) => p.vehicleType === vehicleType)?.durationMinutes : null;
  return t ?? s.durationMinutes;
}

/** A package's own time if set, otherwise its services added up (for the vehicle type, if given). */
export function packageMinutes(pkg: PackageLike, vehicleType?: string | null): number {
  return pkg.durationMinutes ?? packageServicesMinutes(pkg, vehicleType);
}

/** The services added up, ignoring any time set on the package. */
export function packageServicesMinutes(pkg: PackageLike, vehicleType?: string | null): number {
  return pkg.services.reduce((s, l) => s + serviceMinutes(l.service, vehicleType), 0);
}

/** 45 → "45 min", 90 → "1 h 30 min", 120 → "2 h". */
export function formatMinutes(m: number | null | undefined): string {
  if (m == null) return "";
  const h = Math.floor(m / 60);
  const r = Math.round(m % 60);
  if (h === 0) return `${r} min`;
  return r === 0 ? `${h} h` : `${h} h ${r} min`;
}
