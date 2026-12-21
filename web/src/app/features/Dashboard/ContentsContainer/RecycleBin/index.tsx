import { useWorkspaceRole } from "@reearth/app/hooks/useWorkspaceRole";
import { Loading, Typography } from "@reearth/app/lib/reearth-ui";
import { ReaderNotice } from "@reearth/app/ui/components";
import {
  ManagerContent,
  ManagerWrapper
} from "@reearth/app/ui/components/ManagerBase";
import ManagerEmptyContent from "@reearth/app/ui/components/ManagerBase/ManagerEmptyContent";
import { useT } from "@reearth/services/i18n/hooks";
import { styled, useTheme } from "@reearth/services/theme";
import { css } from "@reearth/services/theme/reearthTheme/common";
import { FC } from "react";

import useHooks from "./hooks";
import RecycleBinItem from "./items/RecycleBinItem";

const RecycleBin: FC<{ workspaceId?: string }> = ({ workspaceId }) => {
  const {
    filteredDeletedProjects,
    isLoading,
    disabled,
    wrapperRef,
    contentRef,
    handleProjectRecovery,
    handleProjectDelete
  } = useHooks(workspaceId);

  const t = useT();
  const theme = useTheme();
  // Readers can see the bin but not restore or permanently delete projects.
  const { isReader } = useWorkspaceRole(workspaceId);

  return (
    <ManagerWrapper>
      {isReader && (
        <NoticeWrapper>
          <ReaderNotice
            message={t(
              "You're a Reader in this workspace. You can open projects but not edit them. Ask an Owner or Admin if you need to."
            )}
          />
        </NoticeWrapper>
      )}
      {filteredDeletedProjects.length ? (
        <ManagerContent>
          <ContentWrapper>
            <ProjectsWrapper ref={wrapperRef} data-testid="recycle-bin-wrapper">
              <ProjectsContainer ref={contentRef}>
                <ProjectsGroup>
                  {filteredDeletedProjects.map((project) => (
                    <RecycleBinItem
                      key={project.id}
                      project={project}
                      disabled={disabled}
                      readOnly={isReader}
                      onProjectRecovery={() => handleProjectRecovery(project)}
                      onProjectDelete={() => handleProjectDelete(project.id)}
                    />
                  ))}
                </ProjectsGroup>
              </ProjectsContainer>
            </ProjectsWrapper>
          </ContentWrapper>
        </ManagerContent>
      ) : isLoading ? (
        <LoadingWrapper>
          <Loading relative />
        </LoadingWrapper>
      ) : (
        <ManagerEmptyContent>
          <Typography size="h5" color={theme.content.weak}>
            {t("No Project in Recycle bin.")}
          </Typography>
        </ManagerEmptyContent>
      )}
    </ManagerWrapper>
  );
};

export default RecycleBin;

const NoticeWrapper = styled("div")(({ theme }) => ({
  padding: `${theme.spacing.largest}px ${theme.spacing.largest}px 0`
}));

const ContentWrapper = styled("div")(({ theme }) => ({
  display: css.display.flex,
  flexDirection: css.flexDirection.column,
  gap: theme.spacing.normal,
  flex: 1,
  height: 0
}));

const ProjectsWrapper = styled("div")(() => ({
  flex: 1,
  overflow: css.overflow.auto
}));

const ProjectsContainer = styled("div")(({ theme }) => ({
  padding: theme.spacing.largest
}));

const ProjectsGroup = styled("div")(({ theme }) => ({
  display: css.display.grid,
  gap: theme.spacing.normal,
  width: "100%",
  gridTemplateColumns: "repeat(4, 1fr)",

  "@media (max-width: 1200px)": {
    gridTemplateColumns: "repeat(3, 1fr)"
  },
  "@media (max-width: 900px)": {
    gridTemplateColumns: "repeat(2, 1fr)"
  },
  "@media (max-width: 600px)": {
    gridTemplateColumns: "1fr"
  }
}));

const LoadingWrapper = styled("div")(() => ({
  display: css.display.flex,
  justifyContent: css.justifyContent.center,
  alignItems: css.alignItems.center,
  width: "100%",
  height: "100vh"
}));
