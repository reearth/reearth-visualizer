import CreateProjectModal from "@reearth/app/features/CreateProjectModal";
import { useWorkspaceRole } from "@reearth/app/hooks/useWorkspaceRole";
import { Breadcrumb, Loading, Typography } from "@reearth/app/lib/reearth-ui";
import Tooltip from "@reearth/app/lib/reearth-ui/components/Tooltip";
import { ReaderNotice, ReadOnlyTooltip } from "@reearth/app/ui/components";
import {
  ManagerContent,
  ManagerHeader,
  ManagerHeaderButton,
  ManagerLayout,
  ManagerWrapper
} from "@reearth/app/ui/components/ManagerBase";
import ManagerEmptyContent from "@reearth/app/ui/components/ManagerBase/ManagerEmptyContent";
import { ProjectImportStatus } from "@reearth/services/gql";
import { useT } from "@reearth/services/i18n/hooks";
import { styled, useTheme } from "@reearth/services/theme";
import { css } from "@reearth/services/theme/reearthTheme/common";
import { FC, useMemo, Fragment } from "react";

import CreatorFilter from "./CreatorFilter";
import useHooks from "./hooks";
import ProjectGridViewItem from "./Project/ProjectGridViewItem";
import ProjectListViewItem from "./Project/ProjectListViewItem";
import ProjectImportErrorModal from "./ProjectModals/ProjectImportErrorModal";

const Projects: FC<{ workspaceId?: string }> = ({ workspaceId }) => {
  const {
    filtedProjects,
    isLoading,
    selectedProject,
    projectCreatorVisible,
    wrapperRef,
    contentRef,
    contentWidth,
    layout,
    searchTerm,
    sortValue,
    createdBy,
    creatorOptions,
    isPersonalWorkspace,
    importStatus,
    fileInputRef,
    projectVisibility,
    showProjectCreator,
    handleProjectUpdate,
    handleProjectOpen,
    handleProjectSelect,
    handleLayoutChange,
    handleProjectSortChange,
    handleSearch,
    handleCreatorChange,
    handleProjectImport,
    handleProjectRemove,
    handleProjectImportErrorDownload,
    handleProjectImportErrorClose
  } = useHooks(workspaceId);

  const theme = useTheme();
  const t = useT();
  // Readers can open projects but not create, rename or remove them.
  const { isReader } = useWorkspaceRole(workspaceId);
  const createDisabledText = t(
    "Readers can't create projects. Ask an Owner or Admin."
  );
  const sortOptions: { value: string; label: string }[] = useMemo(
    () => [
      { value: "date", label: t("Last Created") },
      { value: "date-reversed", label: t("First Created") },
      { value: "date-updated", label: t("Last Updated") },
      { value: "name", label: t("A To Z") },
      { value: "name-reverse", label: t("Z To A") }
    ],
    [t]
  );

  const hasImportingProject =
    importStatus === ProjectImportStatus.Processing ||
    importStatus === ProjectImportStatus.Uploading;

  return (
    <ManagerWrapper
      data-testid="projects-manager-wrapper"
      onClick={() => handleProjectSelect(undefined)}
    >
      <ManagerHeader
        data-testid="projects-manager-header"
        size="large"
        actions={[
          <Fragment key="action-buttons">
            <ReadOnlyTooltip active={isReader} text={createDisabledText}>
              <ManagerHeaderButton
                key={"create-project"}
                title={t("New Project")}
                managerSize="large"
                icon="plus"
                appearance="primary"
                disabled={isReader}
                onClick={showProjectCreator}
                data-testid="create-project-btn"
              />
            </ReadOnlyTooltip>
            <ReadOnlyTooltip active={isReader} text={createDisabledText}>
              <ManagerHeaderButton
                key={"import-project"}
                title={t("Import")}
                managerSize="large"
                icon="signIn"
                appearance="secondary"
                disabled={isReader}
                onClick={() => fileInputRef.current?.click()}
                tileComponent={<Tooltip type="experimental" />}
                data-testid="import-project-btn"
              />
            </ReadOnlyTooltip>
            <HiddenFileInput
              type="file"
              accept=".zip"
              ref={fileInputRef}
              onChange={handleProjectImport}
              data-testid="import-project-file-input"
            />
          </Fragment>
        ]}
        sortValue={sortValue}
        sortOptions={sortOptions}
        onSortChange={handleProjectSortChange}
        layout={layout}
        onLayoutChange={handleLayoutChange}
        showSearch
        searchPlaceholder={t("Search project")}
        onSearch={handleSearch}
        filters={
          isPersonalWorkspace ? undefined : (
            <CreatorFilter
              creators={creatorOptions}
              value={createdBy}
              onChange={handleCreatorChange}
            />
          )
        }
      />
      {isReader && (
        <NoticeWrapper>
          <ReaderNotice
            message={t(
              "You're a Reader in this workspace. You can open projects but not edit them. Ask an Owner or Admin if you need to."
            )}
          />
        </NoticeWrapper>
      )}
      {filtedProjects?.length || hasImportingProject ? (
        <ManagerContent data-testid="projects-manager-content">
          <ContentWrapper>
            <BreadcrumbContainer data-testid="projects-breadcrumb-container">
              <Breadcrumb
                items={[
                  {
                    title: (
                      <Typography
                        size="h5"
                        weight="bold"
                        color={theme.content.weak}
                        data-testid="breadcrumb-all-projects"
                      >
                        {t("All projects")}
                      </Typography>
                    )
                  },
                  ...(searchTerm
                    ? [
                        {
                          title: (
                            <Typography
                              size="h5"
                              weight="bold"
                              color={theme.content.weak}
                              data-testid="breadcrumb-search-result"
                            >
                              {`${t("Search Result for")} "${searchTerm}"`}
                            </Typography>
                          )
                        }
                      ]
                    : [])
                ]}
              />
            </BreadcrumbContainer>
            {layout === "list" && (
              <ListHeader
                width={contentWidth}
                data-testid="projects-list-header"
              >
                <ThumbnailCol data-testid="projects-list-thumbnail-col" />
                <ProjectNameCol data-testid="projects-list-name-col">
                  <Typography size="footnote" color={theme.content.weak}>
                    {t("Project Name")}
                  </Typography>
                </ProjectNameCol>
                <DataCol data-testid="projects-list-last-updated-by-col">
                  <Typography size="footnote" color={theme.content.weak}>
                    {t("Last updated by")}
                  </Typography>
                </DataCol>
                <DataCol data-testid="projects-list-updated-col">
                  <Typography size="footnote" color={theme.content.weak}>
                    {t("Last updated")}
                  </Typography>
                </DataCol>
                <DataCol data-testid="projects-list-created-by-col">
                  <Typography size="footnote" color={theme.content.weak}>
                    {t("Created by")}
                  </Typography>
                </DataCol>
                <DataCol data-testid="projects-list-created-col">
                  <Typography size="footnote" color={theme.content.weak}>
                    {t("Created")}
                  </Typography>
                </DataCol>
                <ActionCol data-testid="projects-list-action-col" />
              </ListHeader>
            )}
            <ProjectsWrapper ref={wrapperRef} data-testid="projects-wrapper">
              <ProjectsContainer
                ref={contentRef}
                data-testid="projects-container"
              >
                <ProjectsGroup
                  layout={layout}
                  data-testid={`projects-group-${layout}`}
                >
                  {hasImportingProject &&
                    (layout === "grid" ? (
                      <ImportingCardContainer>
                        <ImportingCardPlaceholder />
                        <ImportingCardFooter />
                      </ImportingCardContainer>
                    ) : (
                      <ImportingListContainer />
                    ))}

                  {filtedProjects.map((project) =>
                    layout === "grid" ? (
                      <ProjectGridViewItem
                        key={project.id}
                        project={project}
                        selectedProjectId={selectedProject?.id}
                        onProjectUpdate={handleProjectUpdate}
                        onProjectSelect={handleProjectSelect}
                        onProjectOpen={() => handleProjectOpen(project.sceneId)}
                        onProjectRemove={() => handleProjectRemove(project)}
                        data-testid={`project-grid-item-${project.id}`}
                        projectVisibility={projectVisibility}
                        readOnly={isReader}
                      />
                    ) : (
                      <ProjectListViewItem
                        key={project.id}
                        project={project}
                        selectedProjectId={selectedProject?.id}
                        onProjectUpdate={handleProjectUpdate}
                        onProjectSelect={handleProjectSelect}
                        onProjectOpen={() => handleProjectOpen(project.sceneId)}
                        onProjectRemove={() => handleProjectRemove(project)}
                        data-testid={`project-list-item-${project.id}`}
                        projectVisibility={projectVisibility}
                        readOnly={isReader}
                      />
                    )
                  )}
                </ProjectsGroup>
              </ProjectsContainer>
              {isLoading && (
                <LoadingWrapper data-testid="projects-loading-wrapper">
                  <Loading relative data-testid="projects-loading" />
                </LoadingWrapper>
              )}
            </ProjectsWrapper>
          </ContentWrapper>
        </ManagerContent>
      ) : isLoading ? (
        <Loading relative data-testid="projects-loading" />
      ) : (
        <ManagerEmptyContent data-testid="projects-empty-content">
          <Typography size="h5" color={theme.content.weak}>
            {searchTerm || createdBy
              ? t("No projects match your search")
              : t("No Project has been created yet")}
          </Typography>
        </ManagerEmptyContent>
      )}

      {projectCreatorVisible && <CreateProjectModal />}

      {importStatus === ProjectImportStatus.Failed && (
        <ProjectImportErrorModal
          onClose={handleProjectImportErrorClose}
          onProjectImportErrorLogDownload={handleProjectImportErrorDownload}
        />
      )}
    </ManagerWrapper>
  );
};

export default Projects;

const NoticeWrapper = styled("div")(({ theme }) => ({
  padding: `0 ${theme.spacing.largest}px ${theme.spacing.normal}px`
}));

const ContentWrapper = styled("div")(({ theme }) => ({
  display: css.display.flex,
  flexDirection: css.flexDirection.column,
  gap: theme.spacing.normal,
  flex: 1,
  height: 0
}));

const ProjectsWrapper = styled("div")(() => ({
  position: css.position.relative,
  display: css.display.flex,
  flexDirection: css.flexDirection.column,
  flex: 1,
  overflow: css.overflow.auto
}));

const BreadcrumbContainer = styled("div")(({ theme }) => ({
  padding: `0 ${theme.spacing.largest}px`
}));

const ProjectsContainer = styled("div")(({ theme }) => ({
  display: css.display.flex,
  gap: theme.spacing.large,
  flexDirection: css.flexDirection.column,
  padding: `0 ${theme.spacing.largest}px ${theme.spacing.largest}px ${theme.spacing.largest}px`
}));

const ProjectsGroup = styled("div")<{ layout: ManagerLayout }>(
  ({ theme, layout }) => ({
    ...(layout === "grid"
      ? {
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
        }
      : {}),
    ...(layout === "list"
      ? {
          display: css.display.flex,
          flexDirection: css.flexDirection.column,
          gap: theme.spacing.normal
        }
      : {})
  })
);

const ListHeader = styled("div")<{ width: number }>(({ width, theme }) => ({
  display: css.display.flex,
  alignItems: css.alignItems.center,
  boxSizing: css.boxSizing.borderBox,
  padding: `${theme.spacing.smallest}px ${theme.spacing.largest}px`,
  width: width === 0 ? "100%" : width
}));

const ThumbnailCol = styled("div")(() => ({
  width: 96,
  flexShrink: 0
}));

const ProjectNameCol = styled("div")(() => ({
  flex: 1,
  minWidth: 0
}));

// Column widths must stay in sync with ProjectListViewItem.
const DataCol = styled("div")(({ theme }) => ({
  flex: "0 0 12%",
  minWidth: 0,
  paddingRight: theme.spacing.small,
  boxSizing: css.boxSizing.borderBox
}));

const ActionCol = styled("div")(() => ({
  flex: "0 0 40px"
}));

const LoadingWrapper = styled("div")(() => ({
  width: "100%",
  height: 100
}));

const HiddenFileInput = styled("input")({
  display: css.display.none
});

const ImportingCardContainer = styled("div")(() => ({
  display: css.display.flex,
  flexDirection: css.flexDirection.column
}));

const shimmerEffect = {
  background:
    "linear-gradient(90deg, #292929 0%, #474747 30%, #474747 60%, #292929 100%)",
  backgroundSize: "400% 100%",
  animation: "shimmer 3s infinite linear",
  "@keyframes shimmer": {
    "0%": { backgroundPosition: "400% 0" },
    "100%": { backgroundPosition: "0 0" }
  }
};

const ImportingListContainer = styled("div")(({ theme }) => ({
  display: css.display.flex,
  flexDirection: css.flexDirection.column,
  gap: theme.spacing.small,
  height: "50px",
  borderRadius: theme.radius.normal,
  ...shimmerEffect
}));

const ImportingCardPlaceholder = styled("div")(({ theme }) => ({
  flex: 1,
  borderRadius: theme.radius.normal,
  minHeight: "188px",
  ...shimmerEffect
}));

const ImportingCardFooter = styled("div")(({ theme }) => ({
  height: "18px",
  marginTop: "7px",
  marginBottom: "7px",
  borderRadius: theme.radius.normal,
  flexShrink: 0,
  ...shimmerEffect
}));
