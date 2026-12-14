import type { Geometry } from "@reearth/core";

import type { SelectedFeature, SelectedLayer } from "./useLayers";

// WGS84
const A = 6378137;
const F = 1 / 298.257223563;
const E2 = F * (2 - F);

const round = (value: number, digits: number) => {
  const m = 10 ** digits;
  return Math.round(value * m) / m;
};

// Converts an ECEF position (meters) to [longitude, latitude(, height)] in
// degrees. The height is dropped when it is ~0 so ground features read like
// the 2D coordinates of the original data.
export const cartesianToLngLat = (
  x: number,
  y: number,
  z: number
): number[] => {
  const p = Math.hypot(x, y);
  const lng = Math.atan2(y, x);
  let lat = Math.atan2(z, p * (1 - E2));
  // These forms do not divide by cos(lat) or (n + height), so they stay
  // finite on the polar axis (p = 0).
  for (let i = 0; i < 6; i++) {
    const sin = Math.sin(lat);
    const n = A / Math.sqrt(1 - E2 * sin * sin);
    lat = Math.atan2(z + E2 * n * sin, p);
  }
  const sin = Math.sin(lat);
  const height =
    p * Math.cos(lat) + z * sin - A * Math.sqrt(1 - E2 * sin * sin);
  const result = [
    round((lng * 180) / Math.PI, 8),
    round((lat * 180) / Math.PI, 8)
  ];
  const h = round(height, 2);
  return Math.abs(h) > 0.01 ? [...result, h] : result;
};

const convertCoordinates = (coordinates: unknown): unknown => {
  if (!Array.isArray(coordinates)) return coordinates;
  if (typeof coordinates[0] === "number") {
    const [x, y, z] = coordinates as number[];
    return cartesianToLngLat(x, y, z ?? 0);
  }
  return coordinates.map(convertCoordinates);
};

export const cartesianGeometryToLngLat = (
  geometry: Geometry | undefined
): Geometry | undefined => {
  if (!geometry || !("coordinates" in geometry)) return geometry;
  return {
    ...geometry,
    coordinates: convertCoordinates(geometry.coordinates)
  } as Geometry;
};

const COMPUTED_FEATURE_DATA_TYPES = [
  "3dtiles",
  "osm-buildings",
  "google-photorealistic",
  "mvt"
];

export const getSelectedFeature = (
  selectedLayer: SelectedLayer | undefined
): SelectedFeature | undefined => {
  const computedFeature = selectedLayer?.computedFeature;
  if (!computedFeature?.id) return;

  const dataType = selectedLayer?.layer?.config?.data?.type;
  if (dataType && COMPUTED_FEATURE_DATA_TYPES.includes(dataType)) {
    return {
      id: computedFeature.id,
      geometry: computedFeature.geometry,
      properties: computedFeature.properties
    };
  }

  const feature = selectedLayer?.computedLayer?.features?.find(
    (f) => f.id === computedFeature.id
  );
  if (feature) {
    return {
      id: feature.id,
      geometry: feature.geometry,
      properties: feature.properties
    };
  }

  // Layers drawn by Cesium itself (e.g. GeoJSON with "Prioritize Performance")
  // select a Cesium entity whose id is not one of the computed layer's feature
  // ids. The computed feature carries the properties, and its geometry is in
  // ECEF coordinates, so convert it back to longitude/latitude.
  return {
    id: computedFeature.id,
    geometry: cartesianGeometryToLngLat(computedFeature.geometry),
    properties: computedFeature.properties
  };
};
