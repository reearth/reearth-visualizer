import { Button } from "@reearth/app/lib/reearth-ui";
import { EntryItem, ReadOnlyTooltip } from "@reearth/app/ui/components";
import { Panel } from "@reearth/app/ui/layout";
import { useT } from "@reearth/services/i18n/hooks";
import { styled } from "@reearth/services/theme";
import { css } from "@reearth/services/theme/reearthTheme/common";
import { FC, useState } from "react";

import { usePublishViewDevice } from "../../atoms";
import Devices from "../../common/Devices";
import { useEditorReadOnly } from "../../readOnly";
import { usePublishPage } from "../context";

import { PublishStatus } from "./common";
import useHooks from "./hooks";
import PublishOrUpdateModal from "./PublishOrUpdateModal";
import UnpublishModal from "./UnpublishModal";

const PublishToolsPanel: FC = () => {
  const { projectId, sceneId, activeSubProject, handleActiveSubProjectChange } =
    usePublishPage();

  const t = useT();
  const readOnly = useEditorReadOnly();

  const {
    publishItems,
    publishItem,
    handlePublishItemSelect,
    unpublishModalVisible,
    setUnpublishModalVisible,
    publishModalVisible,
    setPublishModalVisible
  } = useHooks({
    projectId,
    sceneId,
    activeSubProject,
    handleActiveSubProjectChange
  });

  const [isPublishMode, setIsPublishMode] = useState(false);

  const [device, setDevice] = usePublishViewDevice();

  return (
    <Panel dataTestid="publish-tools-panel" extend>
      <StyledSecondaryNav>
        <CenterWrapper>
          <Devices
            selectedDevice={device}
            onDeviceChange={setDevice}
            data-testid="publish-devices"
          />
        </CenterWrapper>
        <LeftSection>
          {publishItems.map((item) => (
            <TabButtonWrapper key={item.id}>
              <StatusWrapper>
                <PublishStatus isPublished={item.isPublished} />
              </StatusWrapper>
              <TabButton
                highlighted={item.id === publishItem?.id}
                title={item.buttonTitle}
                onClick={() => handlePublishItemSelect(item.id)}
              />
            </TabButtonWrapper>
          ))}
        </LeftSection>
        {publishItem && (
          <ButtonWrapper>
            {readOnly ? (
              <ReadOnlyTooltip
                active
                placement="bottom-end"
                text={t("Readers can't publish. Ask an Owner or Admin.")}
              >
                <Button
                  title={publishItem.isPublished ? t("Update") : t("Publish")}
                  icon={
                    publishItem.isPublished ? "caretDoubleUp" : "paperPlaneTilt"
                  }
                  size="small"
                  disabled
                  data-testid="publish-button-read-only"
                />
              </ReadOnlyTooltip>
            ) : !publishItem.isPublished ? (
              <Button
                title={t("Publish")}
                icon="paperPlaneTilt"
                size="small"
                onClick={() => {
                  setIsPublishMode(true);
                  setPublishModalVisible(true);
                }}
              />
            ) : (
              <>
                <Button
                  title={t("Unpublish")}
                  icon="lock"
                  size="small"
                  onClick={() => setUnpublishModalVisible(true)}
                />
                <Button
                  title={t("Update")}
                  icon="caretDoubleUp"
                  size="small"
                  onClick={() => {
                    setIsPublishMode(false);
                    setPublishModalVisible(true);
                  }}
                />
              </>
            )}
          </ButtonWrapper>
        )}
      </StyledSecondaryNav>
      {publishItem && unpublishModalVisible && (
        <UnpublishModal
          publishItem={publishItem}
          onClose={() => setUnpublishModalVisible(false)}
        />
      )}
      {publishItem && publishModalVisible && (
        <PublishOrUpdateModal
          publishItem={publishItem}
          isPublishMode={isPublishMode}
          onClose={() => setPublishModalVisible(false)}
        />
      )}
    </Panel>
  );
};

export default PublishToolsPanel;

const StyledSecondaryNav = styled("div")(({ theme }) => ({
  width: "100%",
  height: "44px",
  display: css.display.flex,
  justifyContent: css.justifyContent.spaceBetween,
  alignItems: css.alignItems.center,
  padding: `${theme.spacing.small}px ${theme.spacing.normal}px`
}));

const LeftSection = styled("div")(({ theme }) => ({
  display: css.display.flex,
  gap: theme.spacing.normal,
  height: "24px"
}));

const ButtonWrapper = styled("div")(({ theme }) => ({
  display: css.display.flex,
  gap: theme.spacing.small,
  height: "28px",
  zIndex: 1
}));

const TabButton = styled(EntryItem)({
  width: "100px",
  height: "44px",
  display: css.display.flex,
  justifyContent: css.justifyContent.spaceBetween,
  alignItems: css.alignItems.center
});

const TabButtonWrapper = styled("div")(({ theme }) => ({
  display: css.display.flex,
  alignItems: css.alignItems.center,
  justifyContent: css.justifyContent.center,
  gap: theme.spacing.small,
  minWidth: "116px"
}));

const StatusWrapper = styled("div")({
  width: "8px"
});

const CenterWrapper = styled("div")(() => ({
  position: css.position.absolute,
  width: "100%",
  height: "100%",
  display: css.display.flex,
  justifyContent: css.justifyContent.center,
  alignItems: css.alignItems.center
}));
