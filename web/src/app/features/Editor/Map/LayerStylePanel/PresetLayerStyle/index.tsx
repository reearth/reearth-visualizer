import {
  IconButton,
  PopupMenu,
  PopupMenuItem
} from "@reearth/app/lib/reearth-ui";
import { ReadOnlyTooltip } from "@reearth/app/ui/components";
import type { LayerStyle } from "@reearth/services/api/layerStyle";
import { useLang, useT } from "@reearth/services/i18n/hooks";
import { useEffect, FC, useCallback, useRef, useMemo } from "react";

import { LayerStyleAddProps } from "../../../hooks/useLayerStyles";

import {
  basicGeometryPresets,
  geojsonPresets,
  professionalStyle,
  defaultStyle,
  plateauPresets
} from "./presets";
import type { PresetStyle, PresetStyleCategory } from "./presets/types";
import { getLayerStyleName } from "./utils";

type PresetLayerStyleProps = {
  /** Read-only users see the button disabled, with a tooltip saying why. */
  disabled?: boolean;
  layerStyles: LayerStyle[] | undefined;
  onLayerStyleAdd: (inp: LayerStyleAddProps) => void;
  onLayerStyleSelect: (id: string | undefined) => void;
};

const PresetLayerStyle: FC<PresetLayerStyleProps> = ({
  disabled,
  layerStyles,
  onLayerStyleAdd,
  onLayerStyleSelect
}) => {
  const layerStyleAddedRef = useRef<string | undefined>(undefined);
  const t = useT();
  const lang = useLang();

  const localize = useCallback(
    (title: string, titleJa?: string) =>
      lang === "ja" && titleJa ? titleJa : title,
    [lang]
  );

  const handleLayerStyleAddition = useCallback(
    (value?: Record<string, unknown>, styleName?: string) => {
      const name = getLayerStyleName(
        styleName ? styleName : "Style",
        layerStyles
      );
      onLayerStyleAdd({
        name,
        value: value || {}
      });
      layerStyleAddedRef.current = name;
    },
    [layerStyles, onLayerStyleAdd]
  );

  useEffect(() => {
    if (layerStyleAddedRef.current && layerStyles) {
      const addedStyle = layerStyles.find(
        (style) => style.name === layerStyleAddedRef.current
      );
      onLayerStyleSelect(addedStyle?.id);
      layerStyleAddedRef.current = undefined;
    }
  }, [layerStyles, onLayerStyleSelect]);

  // Configuration for preset menu items
  const presetConfigs: (
    | { type: "empty" }
    | { type: "simple"; preset: PresetStyle }
    | { type: "category"; preset: PresetStyleCategory }
  )[] = useMemo(
    () => [
      { type: "empty" },
      { type: "simple", preset: defaultStyle },
      { type: "simple", preset: professionalStyle },
      { type: "category", preset: basicGeometryPresets },
      { type: "category", preset: geojsonPresets },
      { type: "category", preset: plateauPresets }
    ],
    []
  );

  // Convert preset config to PopupMenuItem
  const createMenuItem = useCallback(
    (
      config:
        | { type: "empty" }
        | { type: "simple"; preset: PresetStyle }
        | { type: "category"; preset: PresetStyleCategory }
    ): PopupMenuItem => {
      if (config.type === "empty") {
        const title = localize("Empty", "カスタム作成");
        return {
          id: "empty",
          title,
          onClick: () => handleLayerStyleAddition({}, title),
          dataTestid: "preset-style-empty"
        };
      }

      if (config.type === "simple") {
        const preset = config.preset;
        const title = localize(preset.title, preset.titleJa);
        return {
          id: preset.id,
          title,
          onClick: () => handleLayerStyleAddition(preset.style, title),
          dataTestid: preset.testId
        };
      }

      // type === "category"
      const category = config.preset;
      return {
        id: category.id,
        title: localize(category.title, category.titleJa),
        icon: "folderSimple",
        dataTestid: category.testId,
        subItem: category.subs.map((sub) => {
          const subTitle = localize(sub.title, sub.titleJa);
          return {
            id: sub.id,
            title: subTitle,
            onClick: () => handleLayerStyleAddition(sub.style, subTitle),
            dataTestid: sub.testId
          };
        })
      };
    },
    [handleLayerStyleAddition, localize]
  );

  const menuItems: PopupMenuItem[] = useMemo(
    () => presetConfigs.map(createMenuItem),
    [presetConfigs, createMenuItem]
  );

  if (disabled) {
    return (
      <ReadOnlyTooltip
        active
        placement="top"
        text={t("Readers can't add styles. Ask an Owner or Admin.")}
      >
        <IconButton icon="plus" size="large" disabled />
      </ReadOnlyTooltip>
    );
  }

  return (
    <PopupMenu
      menu={menuItems}
      label={
        <IconButton
          icon="plus"
          size="large"
          placement="top"
          tooltipText={t("New style")}
        />
      }
    />
  );
};

export default PresetLayerStyle;
