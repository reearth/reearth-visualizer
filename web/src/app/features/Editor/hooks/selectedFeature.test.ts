import type { ComputedFeature, ComputedLayer, Geometry } from "@reearth/core";
import { describe, expect, test } from "vitest";

import {
  cartesianGeometryToLngLat,
  cartesianToLngLat,
  getSelectedFeature
} from "./selectedFeature";
import type { SelectedLayer } from "./useLayers";

const toEcef = (lngDeg: number, latDeg: number, height = 0) => {
  const a = 6378137;
  const f = 1 / 298.257223563;
  const e2 = f * (2 - f);
  const lng = (lngDeg * Math.PI) / 180;
  const lat = (latDeg * Math.PI) / 180;
  const n = a / Math.sqrt(1 - e2 * Math.sin(lat) ** 2);
  return [
    (n + height) * Math.cos(lat) * Math.cos(lng),
    (n + height) * Math.cos(lat) * Math.sin(lng),
    (n * (1 - e2) + height) * Math.sin(lat)
  ];
};

const layer = (type: string) =>
  ({ config: { data: { type } } }) as unknown as SelectedLayer["layer"];

const computedFeature = (
  id: string,
  extra: Partial<ComputedFeature> = {}
): ComputedFeature =>
  ({
    type: "computedFeature",
    id,
    properties: { name: "cesium" },
    ...extra
  }) as ComputedFeature;

const computedLayer = (
  features: { id: string; geometry?: unknown; properties?: unknown }[]
) => ({ features }) as unknown as ComputedLayer;

describe("cartesianToLngLat()", () => {
  test("converts a vertex taken from a Cesium GeoJSON entity", () => {
    expect(
      cartesianToLngLat(
        -1070052.9055769008,
        -6068571.589427383,
        1640100.140195892
      )
    ).toEqual([-100, 15]);
  });

  test("converts positions in every hemisphere", () => {
    expect(
      cartesianToLngLat(
        ...(toEcef(139.7671, 35.6812) as [number, number, number])
      )
    ).toEqual([139.7671, 35.6812]);
    expect(
      cartesianToLngLat(
        ...(toEcef(-58.3816, -34.6037) as [number, number, number])
      )
    ).toEqual([-58.3816, -34.6037]);
  });

  describe("on the polar axis", () => {
    // WGS84 semi-minor axis
    const b = 6356752.314245179;

    test("converts the exact poles", () => {
      expect(cartesianToLngLat(0, 0, b)).toEqual([0, 90]);
      expect(cartesianToLngLat(0, 0, -b)).toEqual([0, -90]);
    });

    test("converts a position very close to the axis", () => {
      expect(cartesianToLngLat(1e-9, 0, b)).toEqual([0, 90]);
      expect(cartesianToLngLat(0, -1e-9, -b)).toEqual([-90, -90]);
    });

    test("keeps the height at the pole", () => {
      expect(cartesianToLngLat(0, 0, b + 1000)).toEqual([0, 90, 1000]);
    });
  });

  test("keeps the height when it is not zero", () => {
    expect(
      cartesianToLngLat(...(toEcef(10, 20, 1500) as [number, number, number]))
    ).toEqual([10, 20, 1500]);
  });
});

describe("cartesianGeometryToLngLat()", () => {
  test("converts a Point", () => {
    expect(
      cartesianGeometryToLngLat({
        type: "Point",
        coordinates: toEcef(100, 10)
      })
    ).toEqual({ type: "Point", coordinates: [100, 10] });
  });

  test("converts nested coordinates of a MultiPolygon", () => {
    const ring = [toEcef(0, 0), toEcef(1, 0), toEcef(1, 1), toEcef(0, 0)];
    expect(
      cartesianGeometryToLngLat({
        type: "MultiPolygon",
        coordinates: [[ring]]
      })
    ).toEqual({
      type: "MultiPolygon",
      coordinates: [
        [
          [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 0]
          ]
        ]
      ]
    });
  });

  test("converts every geometry of a GeometryCollection", () => {
    expect(
      cartesianGeometryToLngLat({
        type: "GeometryCollection",
        geometries: [
          { type: "Point", coordinates: toEcef(100, 10) },
          { type: "LineString", coordinates: [toEcef(0, 0), toEcef(1, 1)] }
        ]
      } as unknown as Geometry)
    ).toEqual({
      type: "GeometryCollection",
      geometries: [
        { type: "Point", coordinates: [100, 10] },
        {
          type: "LineString",
          coordinates: [
            [0, 0],
            [1, 1]
          ]
        }
      ]
    });
  });

  test("keeps coordinates that are already longitude/latitude", () => {
    const polygon = {
      type: "Polygon",
      coordinates: [
        [
          [139, 35],
          [140, 35],
          [140, 36, 50],
          [139, 35]
        ]
      ]
    } as Geometry;
    expect(cartesianGeometryToLngLat(polygon)).toEqual(polygon);
  });

  test("returns undefined for no geometry", () => {
    expect(cartesianGeometryToLngLat(undefined)).toBeUndefined();
  });
});

describe("getSelectedFeature()", () => {
  test("returns undefined when no feature is selected", () => {
    expect(getSelectedFeature(undefined)).toBeUndefined();
    expect(getSelectedFeature({ layer: layer("geojson") })).toBeUndefined();
  });

  test("uses the computed layer feature when its id matches", () => {
    expect(
      getSelectedFeature({
        layer: layer("geojson"),
        computedFeature: computedFeature("f1", {
          geometry: { type: "Point", coordinates: [1, 2, 3] }
        }),
        computedLayer: computedLayer([
          {
            id: "f1",
            geometry: { type: "Point", coordinates: [139, 35] },
            properties: { name: "original" }
          }
        ])
      })
    ).toEqual({
      id: "f1",
      geometry: { type: "Point", coordinates: [139, 35] },
      properties: { name: "original" }
    });
  });

  test("uses the computed feature as is for 3D tiles and MVT", () => {
    for (const type of [
      "3dtiles",
      "osm-buildings",
      "google-photorealistic",
      "mvt"
    ]) {
      expect(
        getSelectedFeature({
          layer: layer(type),
          computedFeature: computedFeature("t1"),
          computedLayer: computedLayer([])
        })
      ).toEqual({
        id: "t1",
        geometry: undefined,
        properties: { name: "cesium" }
      });
    }
  });

  test("falls back to the computed feature when no layer feature has its id", () => {
    expect(
      getSelectedFeature({
        layer: layer("geojson"),
        computedFeature: computedFeature(
          "b6508557-a26e-4c48-9e64-0e253ef5c39f",
          {
            geometry: {
              type: "Polygon",
              coordinates: [
                [
                  toEcef(-100, 15),
                  toEcef(-80, 15),
                  toEcef(-80, 28),
                  toEcef(-100, 15)
                ]
              ]
            }
          }
        ),
        computedLayer: computedLayer([{ id: "eaeehbdflcji" }])
      })
    ).toEqual({
      id: "b6508557-a26e-4c48-9e64-0e253ef5c39f",
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [-100, 15],
            [-80, 15],
            [-80, 28],
            [-100, 15]
          ]
        ]
      },
      properties: { name: "cesium" }
    });
  });
});
