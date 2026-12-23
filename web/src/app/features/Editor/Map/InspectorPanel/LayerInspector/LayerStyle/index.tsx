import { SelectField } from "@reearth/app/ui/fields";
import type { NLSLayer } from "@reearth/services/api/layer";
import type { LayerStyle } from "@reearth/services/api/layerStyle";
import { useT } from "@reearth/services/i18n/hooks";
import { FC, useCallback, useMemo } from "react";

import { LayerConfigUpdateProps } from "../../../../hooks/useLayers";
import { useEditorReadOnly } from "../../../../readOnly";

type LayerStyleSelectorProps = {
  layerStyles?: LayerStyle[];
  layers?: NLSLayer[];
  selectedLayerId: string;
  sceneId?: string;
  onLayerConfigUpdate?: (inp: LayerConfigUpdateProps) => void;
};

const LayerStyleTab: FC<LayerStyleSelectorProps> = ({
  layers,
  layerStyles,
  selectedLayerId,
  onLayerConfigUpdate
}) => {
  const t = useT();
  const readOnly = useEditorReadOnly();
  const layerStyleOptions = useMemo(
    () => [
      { value: "", label: t("NO STYLE") },
      ...(layerStyles?.map((ls) => ({ value: ls.id, label: ls.name })) ?? [])
    ],
    [layerStyles, t]
  );

  const handleLayerStyleChange = useCallback(
    (value?: string | string[]) => {
      if (readOnly || typeof value !== "string") return;
      onLayerConfigUpdate?.({
        layerId: selectedLayerId,
        config: {
          layerStyleId: value
        }
      });
    },
    [readOnly, selectedLayerId, onLayerConfigUpdate]
  );

  const currentValue = useMemo(
    () => layers?.find((a) => a.id === selectedLayerId)?.config?.layerStyleId,
    [layers, selectedLayerId]
  );

  return (
    <SelectField
      title={t("Layer Style")}
      options={layerStyleOptions}
      value={currentValue}
      maxHeight={250}
      disabled={readOnly}
      onChange={handleLayerStyleChange}
    />
  );
};

export default LayerStyleTab;
