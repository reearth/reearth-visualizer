import {
  Button,
  IconName,
  PopupMenu,
  PopupMenuItem
} from "@reearth/app/lib/reearth-ui";
import { ReadOnlyTooltip } from "@reearth/app/ui/components";
import type { InstallableWidget } from "@reearth/services/api/widget";
import { useT } from "@reearth/services/i18n/hooks";
import { FC, useCallback, useMemo, useState } from "react";

import { useEditorReadOnly } from "../../readOnly";

type ActionAreaProps = {
  installableWidgets?: InstallableWidget[];
  onWidgetAdd: (id?: string | undefined) => Promise<void>;
};

const ActionArea: FC<ActionAreaProps> = ({
  installableWidgets,
  onWidgetAdd
}) => {
  const [open, setOpen] = useState(false);

  const handleWidgetAdd = useCallback(
    (widgetId: string) => {
      onWidgetAdd(widgetId);
      setOpen(false);
    },
    [onWidgetAdd]
  );

  const items: PopupMenuItem[] = useMemo(
    () =>
      (installableWidgets ?? [])
        .filter((w) => !w.disabled)
        .map((w) => ({
          id: `${w.pluginId}/${w.extensionId}`,
          title: w.title,
          icon: w.icon as IconName,
          onClick: () => handleWidgetAdd(`${w.pluginId}/${w.extensionId}`)
        })),
    [installableWidgets, handleWidgetAdd]
  );

  const t = useT();
  const readOnly = useEditorReadOnly();

  if (readOnly) {
    return (
      <ReadOnlyTooltip
        active
        text={t("Readers can't add widgets. Ask an Owner or Admin.")}
        extendWidth
      >
        <Button
          icon="folderSimplePlus"
          title={t("Add Widget")}
          size="small"
          extendWidth
          disabled
          data-testid="add-widget-button"
        />
      </ReadOnlyTooltip>
    );
  }

  return (
    <PopupMenu
      label={
        <Button
          icon="folderSimplePlus"
          title={t("Add Widget")}
          size="small"
          extendWidth
          onClick={() => setOpen(!open)}
          data-testid="add-widget-button"
        />
      }
      menu={items}
      extendTriggerWidth
      extendContentWidth
      data-testid="add-widget-popup-menu"
    />
  );
};

export default ActionArea;
