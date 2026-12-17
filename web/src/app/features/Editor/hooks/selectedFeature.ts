import type { Geometry } from "@reearth/core";
import { Cartesian3, Math as CesiumMath, Ellipsoid } from "cesium";

import type { SelectedFeature, SelectedLayer } from "./useLayers";

const round = (value: number, digits: number) => {
  const m = 10 ** digits;
  return Math.round(value * m) / m;
};

// Any position on or near the Earth is at least this far (meters) from the
// center. Anything closer is already longitude/latitude in degrees.
const MIN_ECEF_DISTANCE = 1_000_000;

// Converts an ECEF position (meters) to [longitude, latitude(, height)] in
// degrees. The height is dropped when it is ~0 so ground features read like
// the 2D coordinates of the original data.
export const cartesianToLngLat = (
  x: number,
  y: number,
  z: number
): number[] => {
  const cartographic = Ellipsoid.WGS84.cartesianToCartographic(
    new Cartesian3(x, y, z)
  );
  // Only undefined at the center of the Earth.
  if (!cartographic) return [x, y, z];
  const result = [
    round(CesiumMath.toDegrees(cartographic.longitude), 8),
    round(CesiumMath.toDegrees(cartographic.latitude), 8)
  ];
  const h = round(cartographic.height, 2);
  return Math.abs(h) > 0.01 ? [...result, h] : result;
};

const convertCoordinates = (coordinates: unknown): unknown => {
  if (!Array.isArray(coordinates)) return coordinates;
  if (typeof coordinates[0] === "number") {
    const [x, y, z] = coordinates as number[];
    if (Math.hypot(x, y, z ?? 0) < MIN_ECEF_DISTANCE) return coordinates;
    return cartesianToLngLat(x, y, z ?? 0);
  }
  return coordinates.map(convertCoordinates);
};

export const cartesianGeometryToLngLat = (
  geometry: Geometry | undefined
): Geometry | undefined => {
  if (!geometry) return geometry;
  // Not part of core's Geometry type, but a GeoJSON layer can still hold one.
  if ("geometries" in geometry && Array.isArray(geometry.geometries)) {
    return {
      ...geometry,
      geometries: (geometry.geometries as Geometry[]).map((g) =>
        cartesianGeometryToLngLat(g)
      )
    } as unknown as Geometry;
  }
  if (!("coordinates" in geometry)) return geometry;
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
