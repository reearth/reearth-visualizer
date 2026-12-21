import {
  useCesiumIonAccessToken,
  useSceneSettingNavigationTarget
} from "@reearth/app/features/Editor/atoms";
import {
  Button,
  IconButton,
  PopupMenuItem,
  TextInput
} from "@reearth/app/lib/reearth-ui";
import { EntryItem, EntryItemAction } from "@reearth/app/ui/components";
import ConfirmModal from "@reearth/app/ui/components/ConfirmModal";
import type { NLSLayer } from "@reearth/services/api/layer";
import { useT } from "@reearth/services/i18n/hooks";
import { styled } from "@reearth/services/theme";
import { css } from "@reearth/services/theme/reearthTheme/common";
import {
  Dispatch,
  FC,
  MouseEvent,
  SetStateAction,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";

import { useEditorReadOnly } from "../../readOnly";
import { useMapPage } from "../context";

interface LayerItemProps {
  layer: NLSLayer;
  dragHandleClassName?: string;
  isDragging?: boolean;
  editingLayerNameId: string;
  setEditingLayerNameId: Dispatch<SetStateAction<string>>;
}

const LayerItem: FC<LayerItemProps> = ({
  layer,
  dragHandleClassName,
  isDragging,
  editingLayerNameId,
  setEditingLayerNameId
}) => {
  const t = useT();
  const readOnly = useEditorReadOnly();
  const {
    selectedLayerId,
    handleLayerSelect,
    handleLayerDelete,
    handleLayerNameUpdate,
    handleLayerVisibilityUpdate,
    handleFlyTo
  } = useMapPage();

  const [cesiumIonAccessToken] = useCesiumIonAccessToken();
  const [, setNavigationTarget] = useSceneSettingNavigationTarget();

  const [showDeleteLayerConfirmModal, setShowDeleteLayerConfirmModal] =
    useState(false);

  // Check if layer needs Cesium Ion warning
  const showCesiumIonWarning =
    !cesiumIonAccessToken &&
    (layer.config?.data?.type === "osm-buildings" ||
      (layer.config?.data?.type === "google-photorealistic" &&
        layer.config?.data?.provider === "cesium-ion"));

  const handleNavigateToSettings = useCallback(() => {
    setNavigationTarget({
      setting: "main",
      fieldId: "ion"
    });
  }, [setNavigationTarget]);

  const timeoutRef = useRef<NodeJS.Timeout | null>(null);

  const handleZoomToLayer = useCallback(() => {
    handleFlyTo?.(layer.id, { duration: 0 });
    // issue: https://github.com/CesiumGS/cesium/issues/4327
    // delay 800ms to trigger a second flyTo,
    // time could be related with internet speed, not a stable solution
    if (["geojson", "kml"].includes(layer.config?.data?.type)) {
      // Clear any existing timeout
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
      timeoutRef.current = setTimeout(() => {
        handleFlyTo?.(layer.id, { duration: 0 });
        timeoutRef.current = null;
      }, 800);
    }
  }, [layer, handleFlyTo]);

  // Cleanup timeout on unmount
  useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  const handleToggleLayerVisibility = useCallback(() => {
    handleLayerVisibilityUpdate({ layerId: layer.id, visible: !layer.visible });
  }, [layer.id, layer.visible, handleLayerVisibilityUpdate]);

  // Readers get no rename/delete menu.
  const optionsMenu: PopupMenuItem[] | undefined = readOnly
    ? undefined
    : [
        {
          id: "rename",
          title: t("Rename"),
          icon: "pencilSimple" as const,
          onClick: () => {
            // Delay entering edit mode until popup has fully closed and finished focus management
            setTimeout(() => {
              setEditingLayerNameId(layer.id);
            }, 0);
          }
        },
        {
          id: "delete",
          title: t("Delete"),
          icon: "trash" as const,
          onClick: () => setShowDeleteLayerConfirmModal(true)
        }
      ];

  const hoverActions: EntryItemAction[] | undefined = useMemo(
    () =>
      editingLayerNameId !== layer.id
        ? [
            {
              comp: layer.visible && (
                <IconButton
                  key="zoom"
                  icon="crosshair"
                  size="small"
                  appearance="simple"
                  tooltipText={t("Fly to")}
                  placement="top"
                  onClick={handleZoomToLayer}
                />
              )
            },
            {
              comp: (
                <IconButton
                  key="visible"
                  icon={layer.visible ? "eye" : "eyeSlash"}
                  size="small"
                  appearance="simple"
                  placement="top"
                  tooltipText={t("Visibility")}
                  disabled={readOnly}
                  onClick={handleToggleLayerVisibility}
                />
              ),
              keepVisible: !layer.visible
            },
            {
              comp: showCesiumIonWarning && (
                <WarningIconButton
                  key="warning"
                  icon="warningFilled"
                  size="normal"
                  appearance="simple"
                  tooltipText={t(
                    "Cesium Ion token not configured. Using fallback.\nClick to configure"
                  )}
                  placement="top"
                  onClick={(e: MouseEvent<HTMLButtonElement>) => {
                    e.stopPropagation();
                    // Blur the button to close the tooltip
                    e.currentTarget.blur();
                    handleNavigateToSettings();
                  }}
                />
              ),
              keepVisible: true
            }
          ]
        : undefined,
    [
      editingLayerNameId,
      layer.id,
      layer.visible,
      showCesiumIonWarning,
      readOnly,
      t,
      handleZoomToLayer,
      handleToggleLayerVisibility,
      handleNavigateToSettings
    ]
  );

  const [localTitle, setLocalTitle] = useState(layer.title);

  const handleTitleUpdate = useCallback(() => {
    setEditingLayerNameId("");
    if (!localTitle || localTitle === layer.title) {
      setLocalTitle(layer.title);
    } else handleLayerNameUpdate({ layerId: layer.id, name: localTitle });
  }, [
    layer.id,
    layer.title,
    localTitle,
    handleLayerNameUpdate,
    setEditingLayerNameId
  ]);

  const handleLayerItemClick = useCallback(() => {
    if (layer.id === selectedLayerId) return;
    handleLayerSelect(layer.id);
    setEditingLayerNameId("");
  }, [layer.id, selectedLayerId, handleLayerSelect, setEditingLayerNameId]);

  useEffect(() => {
    setLocalTitle(layer.title);
  }, [layer.title]);

  const handleTitleUpdateRef = useRef(handleTitleUpdate);
  handleTitleUpdateRef.current = handleTitleUpdate;

  // Store latest editingLayerNameId in ref to avoid triggering effect when it changes
  const editingLayerNameIdRef = useRef(editingLayerNameId);
  editingLayerNameIdRef.current = editingLayerNameId;

  // Only exit edit mode when selectedLayerId changes, not when editingLayerNameId changes
  // This prevents other (non-editing) layers from clearing the editingLayerNameId state
  useEffect(() => {
    const currentEditingId = editingLayerNameIdRef.current;
    if (selectedLayerId !== layer.id && currentEditingId !== layer.id) {
      handleTitleUpdateRef.current();
    }
  }, [selectedLayerId, layer.id]);

  return (
    <>
      <EntryItem
        title={
          editingLayerNameId === layer.id ? (
            <TextInput
              size="small"
              extendWidth
              autoFocus
              value={localTitle}
              onChange={setLocalTitle}
              onBlur={handleTitleUpdate}
            />
          ) : (
            <TitleWrapper
              onDoubleClick={
                readOnly ? undefined : () => setEditingLayerNameId(layer.id)
              }
            >
              {localTitle}
            </TitleWrapper>
          )
        }
        icon={layer?.isSketch ? "pencilSimple" : "file"}
        dragHandleClassName={dragHandleClassName}
        onClick={handleLayerItemClick}
        highlighted={layer.id === selectedLayerId}
        disableHover={isDragging}
        optionsMenu={optionsMenu}
        optionsMenuWidth={150}
        actions={hoverActions}
        dataTestid="layer-item"
      />
      {showDeleteLayerConfirmModal && (
        <ConfirmModal
          visible={true}
          title={t("Delete this Layer?")}
          description={t(
            "Are you sure you want to remove this Layer? If deleted, all data of this layer will be lost and you can not recover it again."
          )}
          actions={
            <>
              <Button
                size="normal"
                title={t("Cancel")}
                onClick={() => setShowDeleteLayerConfirmModal(false)}
              />
              <Button
                size="normal"
                title={t("Delete")}
                appearance="dangerous"
                onClick={() => handleLayerDelete(layer.id)}
              />
            </>
          }
        />
      )}
    </>
  );
};

export default LayerItem;

const TitleWrapper = styled("div")(({ theme }) => ({
  padding: `0 ${theme.spacing.smallest + 1}px`,
  color: theme.content.main,
  fontSize: theme.fonts.sizes.body,
  fontWeight: theme.fonts.weight.regular,
  overflow: css.overflow.hidden,
  textOverflow: css.textOverflow.ellipsis,
  whiteSpace: css.whiteSpace.nowrap
}));

const WarningIconButton = styled(IconButton)(({ theme }) => ({
  "& svg": {
    "& path:first-of-type": {
      // Triangle - fill with warning color
      fill: theme.warning.main
    }
  }
}));
