import { Button, PopupMenu, PopupMenuItem } from "@reearth/app/lib/reearth-ui";
import { ReadOnlyTooltip } from "@reearth/app/ui/components";
import { config } from "@reearth/services/config";
import { appFeature } from "@reearth/services/config/appFeatureConfig";
import { useT } from "@reearth/services/i18n/hooks";
import { useSetAtom } from "jotai";
import { useCallback, useMemo } from "react";

import { useEditorReadOnly } from "../../readOnly";
import { useMapPage } from "../context";
import {
  showAssetLayerCreatorAtom,
  showCmsLayerCreatorAtom,
  showPlateauAssetLayerCreatorAtom,
  showSketchLayerCreatorAtom,
  showUrlLayerCreatorAtom,
  showValueLayerCreatorAtom
} from "../state";

const DataSourceLayerCreator = () => {
  const t = useT();
  const readOnly = useEditorReadOnly();
  const { sceneId, handleLayerAdd } = useMapPage();

  // Google Photorealistic is served by the Re:Earth provider only on EE; other
  // deployments use Cesium Ion.
  const googleProvider = useMemo(
    () => (config()?.featureCollection === "ee" ? "reearth" : "cesium-ion"),
    []
  );

  // Presets need no input, so they are added straight from the menu.
  const addPreset = useCallback(
    (type: "reearth-buildings" | "osm-buildings" | "google-photorealistic") => {
      if (!sceneId) return;
      const isGoogle = type === "google-photorealistic";
      handleLayerAdd({
        layerType: "simple",
        sceneId,
        title: isGoogle
          ? t("Google Photorealistic 3D Tiles")
          : type === "osm-buildings"
            ? t("Cesium OSM 3D Tiles")
            : t("Re:Earth Buildings"),
        visible: true,
        config: {
          data: { type, ...(isGoogle && { provider: googleProvider }) }
        }
      });
    },
    [googleProvider, handleLayerAdd, sceneId, t]
  );

  const setShowAssetLayerCreator = useSetAtom(showAssetLayerCreatorAtom);
  const openAssetLayerCreator = useCallback(() => {
    setShowAssetLayerCreator(true);
  }, [setShowAssetLayerCreator]);

  const setShowCmsLayerCreator = useSetAtom(showCmsLayerCreatorAtom);
  const openCmsLayerCreator = useCallback(() => {
    setShowCmsLayerCreator(true);
  }, [setShowCmsLayerCreator]);

  const setShowSketchLayerCreator = useSetAtom(showSketchLayerCreatorAtom);
  const openSketchLayerCreator = useCallback(() => {
    setShowSketchLayerCreator(true);
  }, [setShowSketchLayerCreator]);

  const setShowPlateauAssetLayerCreator = useSetAtom(
    showPlateauAssetLayerCreatorAtom
  );
  const openPlateauAssetLayerCreator = useCallback(() => {
    setShowPlateauAssetLayerCreator(true);
  }, [setShowPlateauAssetLayerCreator]);

  const setShowUrlLayerCreator = useSetAtom(showUrlLayerCreatorAtom);
  const openUrlLayerCreator = useCallback(() => {
    setShowUrlLayerCreator(true);
  }, [setShowUrlLayerCreator]);

  const setShowValueLayerCreator = useSetAtom(showValueLayerCreatorAtom);
  const openValueLayerCreator = useCallback(() => {
    setShowValueLayerCreator(true);
  }, [setShowValueLayerCreator]);

  const newLayerMenu: PopupMenuItem[] = useMemo(
    () => [
      {
        id: "add-from-assets",
        title: t("Add from Assets"),
        description: t("Upload new files or pick existing ones"),
        icon: "floppyDisk",
        onClick: openAssetLayerCreator
      },
      // Adding layers from CMS is part of the EE feature collection.
      ...(appFeature().cmsLayerCreator
        ? [
            {
              id: "add-from-cms",
              title: t("Add from CMS"),
              description: t("Pick assets or models from Re:Earth CMS"),
              icon: "cmsLogo" as const,
              onClick: openCmsLayerCreator
            }
          ]
        : []),
      {
        id: "add-from-url",
        title: t("Add from URL"),
        description: t("Link to externally hosted data"),
        icon: "linkSimple",
        onClick: openUrlLayerCreator
      },
      {
        id: "add-from-value",
        title: t("Add from Value"),
        description: t("Enter data or coordinates manually"),
        icon: "pencilSimple",
        onClick: openValueLayerCreator
      },
      {
        id: "add-plateau-asset-layer",
        title: t("Add layer from PLATEAU"),
        description: t("Browse PLATEAU open data"),
        icon: "plateau",
        onClick: openPlateauAssetLayerCreator
      },
      {
        id: "add-sketch-layer",
        title: t("Create Sketch Layer"),
        description: t("Draw shapes and markers on the map"),
        icon: "polygon",
        onClick: openSketchLayerCreator
      },
      {
        id: "preset-3d-tiles",
        title: t("Preset 3D Tiles"),
        icon: "cube",
        subItem: [
          {
            id: "preset-reearth-buildings",
            title: t("Re:Earth Buildings"),
            description: t("Open 3D buildings worldwide"),
            onClick: () => addPreset("reearth-buildings")
          },
          {
            id: "preset-osm-buildings",
            title: t("Cesium OSM 3D Tiles"),
            description: t("Requires a Cesium Ion access token"),
            onClick: () => addPreset("osm-buildings")
          },
          {
            id: "preset-google-photorealistic",
            title: t("Google Photorealistic 3D Tiles"),
            description:
              googleProvider === "cesium-ion"
                ? t("Requires a Cesium Ion access token")
                : t("Photorealistic 3D mesh of the world"),
            onClick: () => addPreset("google-photorealistic")
          }
        ]
      }
    ],
    [
      addPreset,
      googleProvider,
      openAssetLayerCreator,
      openCmsLayerCreator,
      openUrlLayerCreator,
      openValueLayerCreator,
      openSketchLayerCreator,
      openPlateauAssetLayerCreator,
      t
    ]
  );

  if (readOnly) {
    return (
      <ReadOnlyTooltip
        active
        text={t("Readers can't add layers. Ask an Owner or Admin.")}
        extendWidth
      >
        <Button
          icon="plus"
          title={t("New Layer")}
          size="small"
          extendWidth
          disabled
          data-testid="new-layer-button"
        />
      </ReadOnlyTooltip>
    );
  }

  return (
    <PopupMenu
      label={
        <Button
          icon="plus"
          title={t("New Layer")}
          size="small"
          extendWidth
          data-testid="new-layer-button"
        />
      }
      extendTriggerWidth
      extendContentWidth
      placement="bottom-end"
      menu={newLayerMenu}
      maxHeight={400}
      width={200}
      data-testid="new-layer-menu"
    />
  );
};

export default DataSourceLayerCreator;
