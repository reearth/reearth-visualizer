import {
  IconButton,
  Selector,
  TextInput,
  Typography
} from "@reearth/app/lib/reearth-ui";
import { useT } from "@reearth/services/i18n/hooks";
import { styled } from "@reearth/services/theme";
import { css } from "@reearth/services/theme/reearthTheme/common";
import {
  FC,
  KeyboardEvent,
  MouseEvent,
  ReactNode,
  useCallback,
  useMemo,
  useState
} from "react";

type ManagerHeaderSize = "medium" | "large";
export type ManagerLayout = "grid" | "list";

export type ManagerHeaderProps = {
  actions?: ReactNode[];
  // Where the actions sit: before the tools (default) or after them, at the far right.
  actionsPosition?: "start" | "end";
  size?: ManagerHeaderSize;
  iconSize?: "smallest" | "small" | "medium" | "large";
  layout?: ManagerLayout;
  // Draws a border around the grid/list layout buttons.
  borderedLayoutButtons?: boolean;
  onLayoutChange?: (value: ManagerLayout) => void;
  sortValue?: string;
  sortOptions?: { value: string; label?: string }[];
  onSortChange?: (value: string) => void;
  showSearch?: boolean;
  searchPlaceholder?: string;
  onSearch?: (value?: string) => void;
  // Extra filter controls, shown between the search box and the sort selector.
  filters?: ReactNode;
  enableDelete?: boolean;
  /** Keeps the selection bar but disables its delete button. */
  deleteDisabled?: boolean;
  deleteText?: string;
  selectedIds?: string[];
  onCancelSelect?: () => void;
  onDelete?: (ids: string[]) => void;
};

export const ManagerHeader: FC<ManagerHeaderProps> = ({
  actions,
  actionsPosition = "start",
  size = "medium",
  iconSize = "small",
  layout = "grid",
  borderedLayoutButtons,
  onLayoutChange,
  sortValue,
  sortOptions,
  onSortChange,
  showSearch = true,
  searchPlaceholder,
  onSearch,
  filters,
  enableDelete,
  deleteDisabled,
  deleteText,
  selectedIds,
  onCancelSelect,
  onDelete
}) => {
  const t = useT();

  const handleSortChange = useCallback(
    (value: string | string[]) => {
      if (typeof value !== "string") return;
      onSortChange?.(value);
    },
    [onSortChange]
  );

  const handleLayoutChange = useCallback(
    (e: MouseEvent, value: ManagerLayout) => {
      e.stopPropagation();
      onLayoutChange?.(value);
    },
    [onLayoutChange]
  );

  const handleCancelSelect = useCallback(
    (e: MouseEvent) => {
      e.stopPropagation();
      onCancelSelect?.();
    },
    [onCancelSelect]
  );

  const handleDelete = useCallback(
    (e: MouseEvent) => {
      e.stopPropagation();
      onDelete?.(selectedIds ?? []);
    },
    [onDelete, selectedIds]
  );

  const showDelete = enableDelete && selectedIds && selectedIds.length > 0;

  const [searchTerm, setSearchTerm] = useState("");
  const [searchHovered, setSearchHovered] = useState(false);

  const handleSearch = useCallback(() => {
    onSearch?.(searchTerm);
  }, [searchTerm, onSearch]);

  const handleClearSearch = useCallback(() => {
    setSearchTerm("");
    onSearch?.();
  }, [onSearch]);

  const handleSearchKeyDown = useCallback(
    (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key === "Enter") {
        onSearch?.(searchTerm);
      }
    },
    [searchTerm, onSearch]
  );

  const searchActions = useMemo(() => {
    return [
      !!searchTerm && searchHovered && (
        <IconButton
          key="clear-search"
          icon="close"
          appearance="simple"
          size="smallest"
          onClick={handleClearSearch}
        />
      ),
      <IconButton
        key="search"
        icon="magnifyingGlass"
        appearance="simple"
        size="smallest"
        onClick={handleSearch}
      />
    ];
  }, [searchTerm, searchHovered, handleClearSearch, handleSearch]);

  return (
    <Wrapper size={size}>
      {actionsPosition === "start" && <Actions>{actions}</Actions>}
      <Tools>
        {showDelete && (
          <DeleteBar>
            <IconButton
              icon="close"
              appearance="simple"
              onClick={handleCancelSelect}
            />
            <Typography size="body">{deleteText ?? t("Delete")}</Typography>
            <IconButton
              icon="trash"
              appearance="simple"
              disabled={deleteDisabled}
              onClick={handleDelete}
            />
          </DeleteBar>
        )}
        {!showDelete && showSearch && (
          <Search
            size={size}
            onMouseEnter={() => setSearchHovered(true)}
            onMouseLeave={() => setSearchHovered(false)}
          >
            <TextInput
              size="normal"
              extendWidth
              actions={searchActions}
              placeholder={searchPlaceholder}
              value={searchTerm}
              onChange={setSearchTerm}
              onKeyDown={handleSearchKeyDown}
            />
          </Search>
        )}
        {!showDelete && filters}
        {!showDelete && sortOptions && (
          <Sort>
            <Typography size="body" otherProperties={{ flexShrink: 0 }}>
              {t("Sort:")}
            </Typography>
            <Selector
              value={sortValue}
              options={sortOptions}
              onChange={handleSortChange}
            />
          </Sort>
        )}
        {!showDelete && (
          <Layouts>
            <IconButton
              data-testid="grid-layout"
              icon="grid"
              appearance="simple"
              size={iconSize}
              active={layout === "grid"}
              hasBorder={borderedLayoutButtons}
              tooltipText={t("Grid Layout")}
              onClick={(e) => handleLayoutChange(e, "grid")}
            />
            <IconButton
              icon="list"
              appearance="simple"
              active={layout === "list"}
              size={iconSize}
              hasBorder={borderedLayoutButtons}
              tooltipText={t("List Layout")}
              onClick={(e) => handleLayoutChange(e, "list")}
            />
          </Layouts>
        )}
        {/* Inside the tools' flex row, so the gap spaces them like a tool. */}
        {actionsPosition === "end" && <Actions>{actions}</Actions>}
      </Tools>
    </Wrapper>
  );
};

const Wrapper = styled("div")<{ size: ManagerHeaderSize }>(
  ({ theme, size }) => ({
    flex: 1,
    width: "100%",
    display: css.display.flex,
    alignItems: css.alignItems.center,
    justifyContent: css.justifyContent.spaceBetween,
    padding: size === "medium" ? theme.spacing.normal : theme.spacing.largest,
    minHeight: size === "medium" ? "56px" : "76px",
    boxSizing: css.boxSizing.borderBox,
    flexGrow: 0
  })
);

const Actions = styled("div")(({ theme }) => ({
  display: css.display.flex,
  alignItems: css.alignItems.center,
  gap: theme.spacing.small
}));

const Tools = styled("div")(({ theme }) => ({
  display: css.display.flex,
  justifyContent: css.justifyContent.flexEnd,
  alignItems: css.alignItems.center,
  gap: theme.spacing.normal,
  flex: 1
}));

// At least 200px, and wider when a label needs it (as some translations do).
const Sort = styled("div")(({ theme }) => ({
  display: css.display.flex,
  alignItems: css.alignItems.center,
  gap: theme.spacing.small,
  minWidth: 200,
  flexShrink: 0
}));

const Layouts = styled("div")(({ theme }) => ({
  display: css.display.flex,
  gap: theme.spacing.small
}));

const Search = styled("div")<{ size: ManagerHeaderSize }>(
  ({ theme, size }) => ({
    display: css.display.flex,
    gap: theme.spacing.small,
    maxWidth: size === "large" ? 250 : undefined,
    flex: 1
  })
);

const DeleteBar = styled("div")(({ theme }) => ({
  display: css.display.flex,
  alignItems: css.alignItems.center,
  gap: theme.spacing.small,
  backgroundColor: theme.select.weak,
  borderRadius: theme.radius.small,
  height: 36,
  padding: `0 ${theme.spacing.small}px`
}));
