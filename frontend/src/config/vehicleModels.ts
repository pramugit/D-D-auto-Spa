import type { VehicleType } from "../api/types";

// One rotatable 3D model per vehicle category, built in-house with three.js
// (source: "3D vehicle models GLB/vehicles.js"; see
// public/vehicle-models/CREDITS.txt for the key -> file mapping). JEEP uses
// the off-roader, CAB the pickup, LORRY the box truck, VAN the Sri Lankan
// passenger van (KDH), and SEVEN_SEATER its own three-row SUV.
const VEHICLE_MODELS: Record<VehicleType, string> = {
  SEDAN: "/vehicle-models/SEDAN.glb",
  HATCHBACK: "/vehicle-models/HATCHBACK.glb",
  SUV: "/vehicle-models/SUV.glb",
  VAN: "/vehicle-models/VAN.glb",
  JEEP: "/vehicle-models/JEEP.glb",
  CAB: "/vehicle-models/CAB.glb",
  LORRY: "/vehicle-models/LORRY.glb",
  SEVEN_SEATER: "/vehicle-models/SEVEN_SEATER.glb",
  BUS: "/vehicle-models/BUS.glb",
  THREE_WHEELER: "/vehicle-models/THREE_WHEELER.glb",
  MOTORBIKE: "/vehicle-models/MOTORBIKE.glb",
};

export function getVehicleModel(vehicleType: VehicleType): string {
  return VEHICLE_MODELS[vehicleType] ?? VEHICLE_MODELS.SEDAN;
}
