import { LayerAppearanceTypes } from "@reearth/core";
import type { LayerStyle } from "@reearth/services/api/layerStyle";

import { defaultStyle } from "../features/Editor/Map/LayerStylePanel/PresetLayerStyle/presets";

// The style editor stores an item with no value as "". Drop those items so
// they render the same as when absent (e.g. a model's "height": "" would
// otherwise replace the point's own height with 0).
const omitEmptyValues = (
  value: Partial<LayerAppearanceTypes>
): Partial<LayerAppearanceTypes> =>
  Object.fromEntries(
    Object.entries(value).map(([type, appearance]) => [
      type,
      appearance !== null &&
      typeof appearance === "object" &&
      !Array.isArray(appearance)
        ? Object.fromEntries(
            Object.entries(appearance).filter(([, v]) => v !== "")
          )
        : appearance
    ])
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
