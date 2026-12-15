import { LayerAppearanceTypes } from "@reearth/core";
import type { LayerStyle } from "@reearth/services/api/layerStyle";

import { defaultStyle } from "../features/Editor/Map/LayerStylePanel/PresetLayerStyle/presets";

// Items the style editor adds with "" so they render the same as when absent.
// Core reads "" differently from a missing item (e.g. a model's "height": ""
// would replace the point's own height with 0), so these are dropped when "".
// Other fields keep "" as saved (e.g. an empty label text stays empty).
const OMIT_WHEN_EMPTY: Record<string, string[]> = {
  "3dtiles": ["selectedFeatureColor"],
  model: ["height", "far", "lightColor"]
};

const omitEmptyValues = (
  value: Partial<LayerAppearanceTypes>
): Partial<LayerAppearanceTypes> =>
  Object.fromEntries(
    Object.entries(value).map(([type, appearance]) => {
      const omitFields = Object.hasOwn(OMIT_WHEN_EMPTY, type)
        ? OMIT_WHEN_EMPTY[type]
        : undefined;
      return [
        type,
        omitFields &&
        appearance !== null &&
        typeof appearance === "object" &&
        !Array.isArray(appearance)
          ? Object.fromEntries(
              Object.entries(appearance).filter(
                ([field, v]) => !(v === "" && omitFields.includes(field))
              )
            )
          : appearance
      ];
    })
  ) as Partial<LayerAppearanceTypes>;

export const getLayerStyleValue = (
  layerStyles: LayerStyle[] | undefined,
  id?: string,
  type?: string
) => {
  const layerStyleValue: Partial<LayerAppearanceTypes> | undefined =
    layerStyles?.find((a) => a.id === id)?.value;

  const typeInLowercase = type?.toLowerCase() ?? "";

  if (layerStyleValue !== null && typeof layerStyleValue === "object") {
    return omitEmptyValues(layerStyleValue);
  }

  if (["czml", "kml"].includes(typeInLowercase)) return {};

  return defaultStyle.style;
};
