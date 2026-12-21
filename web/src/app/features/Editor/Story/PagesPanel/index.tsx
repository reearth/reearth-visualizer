import { Button, DragAndDropList } from "@reearth/app/lib/reearth-ui";
import { ReadOnlyTooltip } from "@reearth/app/ui/components";
import { Panel, PanelProps } from "@reearth/app/ui/layout";
import { useT } from "@reearth/services/i18n/hooks";
import { styled } from "@reearth/services/theme";
import { css } from "@reearth/services/theme/reearthTheme/common";
import { FC, useCallback, useEffect, useMemo, useState } from "react";

import { useEditorReadOnly } from "../../readOnly";
import { useStoryPage } from "../context";

import PageItem from "./PageItem";

type Props = Pick<PanelProps, "showCollapseArea" | "areaRef">;
const PAGES_DRAG_HANDLE_CLASS_NAME =
  "reearth-visualizer-editor-story-page-drag-handle";

const PagesPanel: FC<Props> = ({ showCollapseArea, areaRef }) => {
  const { storyPages, handleStoryPageAdd, handleStoryPageMove } =
    useStoryPage();

  const [isDragging, setIsDragging] = useState(false);
  const [storyPageitems, setStoryPageitems] = useState(storyPages ?? []);

  const draggableStoryPageItems = useMemo(
    () =>
      storyPageitems?.map((storyPage, index) => ({
        id: storyPage.id,
        content: (
          <PageItem
            pageCount={index + 1}
            storyPage={storyPage}
            dragHandleClassName={PAGES_DRAG_HANDLE_CLASS_NAME}
            isDragging={isDragging}
          />
        )
      })),
    [storyPageitems, isDragging]
  );

  const handleMoveStart = useCallback(() => {
    setIsDragging(true);
  }, []);

  const handleMoveEnd = useCallback(
    async (itemId?: string, newIndex?: number) => {
      if (itemId !== undefined && newIndex !== undefined) {
        setStoryPageitems((old) => {
          const items = [...old];
          const currentIndex = old.findIndex((o) => o.id === itemId);
          if (currentIndex !== -1) {
            const [movedItem] = items.splice(currentIndex, 1);
            items.splice(newIndex, 0, movedItem);
          }
          return items;
        });
        await handleStoryPageMove?.(itemId, newIndex);
      }
      setIsDragging(false);
    },
    [handleStoryPageMove]
  );

  useEffect(() => {
    setStoryPageitems(storyPages ?? []);
  }, [storyPages]);

  const t = useT();
  const readOnly = useEditorReadOnly();

  return (
    <Panel
      title={t("Pages")}
      extend
      alwaysOpen
      storageId="editor-story-pages-panel"
      dataTestid="editor-story-pages-panel"
      showCollapseArea={showCollapseArea}
      areaRef={areaRef}
    >
      <ButtonWrapper>
        <ReadOnlyTooltip
          active={readOnly}
          text={t("Readers can't add pages. Ask an Owner or Admin.")}
          extendWidth
        >
          <Button
            icon="plus"
            title={t("New Page")}
            size="small"
            extendWidth
            disabled={readOnly}
            onClick={() => handleStoryPageAdd(false)}
          />
        </ReadOnlyTooltip>
      </ButtonWrapper>
      <Wrapper>
        {!!draggableStoryPageItems && (
          <DragAndDropList
            items={draggableStoryPageItems}
            handleClassName={PAGES_DRAG_HANDLE_CLASS_NAME}
            onMoveEnd={handleMoveEnd}
            onMoveStart={handleMoveStart}
            dragDisabled={readOnly}
          />
        )}
      </Wrapper>
    </Panel>
  );
};

export default PagesPanel;

const Wrapper = styled("div")(({ theme }) => ({
  display: css.display.flex,
  flexDirection: css.flexDirection.column,
  height: "100%",
  gap: theme.spacing.normal,
  overflowY: css.overflow.auto,
  boxSizing: css.boxSizing.borderBox
}));

const ButtonWrapper = styled("div")(({ theme }) => ({
  padding: `${theme.spacing.small}px 0`
}));
