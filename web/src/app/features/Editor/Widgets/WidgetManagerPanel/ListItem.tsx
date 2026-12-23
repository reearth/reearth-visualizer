import { EntryItem } from "@reearth/app/ui/components";
import type { InstalledWidget } from "@reearth/services/api/widget";
import { DATA_ATTRIBUTION_WIDGET_ID } from "@reearth/services/api/widget/utils";
import { useT } from "@reearth/services/i18n/hooks";
import { styled } from "@reearth/services/theme";
import { css } from "@reearth/services/theme/reearthTheme/common";
import { FC, useMemo } from "react";

import { useEditorReadOnly } from "../../readOnly";

type ListItemProps = {
  item: InstalledWidget;
  selected?: boolean;
  onItemDelete?: (id: string) => void;
  onItemSelect?: (id: string) => void;
};

const ListItem: FC<ListItemProps> = ({
  item,
  selected,
  onItemDelete,
  onItemSelect
}) => {
  const t = useT();
  const readOnly = useEditorReadOnly();
  const optionsMenu = useMemo(() => {
    if (readOnly) return undefined;

    // If this is the data attribution widget, don't show any menu
    if (`${item.pluginId}/${item.extensionId}` === DATA_ATTRIBUTION_WIDGET_ID) {
      return undefined;
    }

    return [
      {
        id: "delete",
        title: t("Delete"),
        icon: "trash" as const,
        onClick: () => onItemDelete?.(item.id)
      }
    ];
  }, [item.extensionId, item.id, item.pluginId, onItemDelete, readOnly, t]);

  return (
    <Wrapper data-testid={`installed-widget-list-item-${item.id}`}>
      <EntryItem
        title={<TitleWrapper>{item.title}</TitleWrapper>}
        optionsMenu={optionsMenu}
        highlighted={selected}
        optionsMenuWidth={100}
        onClick={() => onItemSelect?.(item.id)}
        data-testid={`entry-item-${item.id}`}
      />
    </Wrapper>
  );
};

export default ListItem;

const Wrapper = styled("div")(() => ({
  display: css.display.flex,
  alignItems: css.alignItems.center
}));

const TitleWrapper = styled("div")(({ theme }) => ({
  color: theme.content.main,
  fontSize: theme.fonts.sizes.body,
  fontWeight: theme.fonts.weight.regular
}));
