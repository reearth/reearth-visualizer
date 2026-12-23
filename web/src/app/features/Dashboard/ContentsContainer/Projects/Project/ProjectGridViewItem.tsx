import {
  Button,
  IconButton,
  PopupMenu,
  TextInput
} from "@reearth/app/lib/reearth-ui";
import defaultProjectBackgroundImage from "@reearth/app/ui/assets/defaultProjectBackgroundImage.webp";
import { styled, useTheme } from "@reearth/services/theme";
import { css } from "@reearth/services/theme/reearthTheme/common";
import { FC } from "react";

import ProjectRemoveModal from "../ProjectModals/ProjectRemoveModal";

import useHooks from "./hooks";
import ProjectEditorInfo from "./ProjectEditorInfo";
import { ProjectProps } from "./types";

const ProjectGridViewItem: FC<ProjectProps> = ({
  project,
  selectedProjectId,
  projectVisibility,
  onProjectOpen,
  onProjectSelect,
  onProjectUpdate,
  onProjectRemove,
  readOnly
}) => {
  const theme = useTheme();

  const {
    projectName,
    popupMenu,
    isEditing,
    isHovered,
    isStarred,
    hasMapOrStoryPublished,
    projectRemoveModalVisible,
    isRemovingProject,
    handleProjectNameChange,
    handleProjectNameBlur,
    handleProjectHover,
    handleProjectNameDoubleClick,
    handleProjectStarClick,
    handleProjectRemoveModal,
    handleProjectRemove
  } = useHooks({
    project,
    onProjectUpdate,
    onProjectSelect,
    onProjectRemove,
    readOnly
  });

  return (
    <>
      <Card data-testid={`project-grid-item-${project.name}`}>
        <CardImage
          data-testid={`project-grid-item-image-${project.name}`}
          backgroundImage={project.imageUrl ?? defaultProjectBackgroundImage}
          onDoubleClick={onProjectOpen}
          onClick={(e: React.MouseEvent) => onProjectSelect?.(e, project.id)}
          isHovered={isHovered ?? false}
          onMouseEnter={() => handleProjectHover?.(true)}
          onMouseLeave={() => handleProjectHover?.(false)}
          isSelected={selectedProjectId === project.id}
        >
          <ButtonWrapper
            data-testid={`project-grid-item-btn-wrapper-${project.name}`}
          >
            {projectVisibility && (
              <VisibilityButton
                visibility={project?.visibility}
                data-testid={`project-grid-item-visibility-btn-${project.name}`}
              >
                {project?.visibility}
              </VisibilityButton>
            )}
            {(isStarred || isHovered) && (
              <StarButtonWrapper
                isStarred={isStarred ?? false}
                isHovered={isHovered ?? false}
                data-testid={`project-grid-item-star-btn-wrapper-${project.name}`}
              >
                <IconButton
                  size="normal"
                  icon={isStarred ? "starFilled" : "star"}
                  onClick={(e) => handleProjectStarClick?.(e)}
                  iconColor={
                    isStarred ? theme.warning.main : theme.content.main
                  }
                  appearance="simple"
                  data-testid={`project-grid-item-star-btn-${project.name}`}
                />
              </StarButtonWrapper>
            )}
          </ButtonWrapper>
        </CardImage>
        <CardInfo>
          <CardFooter data-testid={`project-grid-item-footer-${project.name}`}>
            {hasMapOrStoryPublished && (
              <PublishStatus
                data-testid={`project-grid-item-publish-status-${project.name}`}
              />
            )}
            <CardTitleWrapper
              data-testid={`project-grid-item-title-wrapper-${project.name}`}
            >
              {!isEditing ? (
                <CardTitle
                  onDoubleClick={handleProjectNameDoubleClick}
                  data-testid={`project-grid-item-title-${project.name}`}
                >
                  {projectName}
                </CardTitle>
              ) : (
                <TextInput
                  onChange={handleProjectNameChange}
                  onBlur={handleProjectNameBlur}
                  value={projectName}
                  autoFocus={isEditing}
                  appearance="present"
                  data-testid={`project-grid-item-title-input-${project.name}`}
                />
              )}
            </CardTitleWrapper>
            <PopupMenu
              menu={popupMenu}
              label={
                <Button
                  icon="dotsThreeVertical"
                  iconButton
                  appearance="simple"
                  data-testid={`project-grid-item-menu-btn-${project.name}`}
                />
              }
              data-testid={`project-grid-item-menu-${project.name}`}
            />
          </CardFooter>
          <ProjectEditorInfo project={project} />
        </CardInfo>
      </Card>
      {projectRemoveModalVisible && (
        <ProjectRemoveModal
          isVisible={projectRemoveModalVisible}
          disabled={isRemovingProject}
          onClose={() => handleProjectRemoveModal(false)}
          onProjectRemove={() => handleProjectRemove(project.id)}
          data-testid={`project-grid-item-remove-modal-${project.name}`}
        />
      )}
    </>
  );
};

export default ProjectGridViewItem;

const Card = styled("div")(({ theme }) => ({
  display: css.display.flex,
  flexDirection: css.flexDirection.column,
  background: theme.bg[1],
  borderRadius: theme.radius.normal,
  height: "240px",
  "@media (max-width: 567px)": {
    height: "191px"
  }
}));

const CardImage = styled("div")<{
  backgroundImage?: string | null;
  isSelected: boolean;
  isHovered: boolean;
}>(({ theme, backgroundImage, isHovered }) => ({
  flex: 1,
  position: css.position.relative,
  background: backgroundImage ? `url(${backgroundImage}) center/cover` : "",
  backgroundColor: theme.bg[1],
  borderRadius: `${theme.radius.normal}px ${theme.radius.normal}px 0 0`,
  boxSizing: css.boxSizing.borderBox,
  cursor: css.cursor.pointer,
  boxShadow: `inset 0 0 0 1px ${isHovered ? theme.outline.weak : "transparent"}`
}));

const ButtonWrapper = styled("div")(({ theme }) => ({
  display: css.display.flex,
  alignItems: css.alignItems.center,
  gap: theme.spacing.small + 2,
  position: css.position.absolute,
  top: "10px",
  right: "10px"
}));

const VisibilityButton = styled("div")<{ visibility?: string }>(
  ({ theme, visibility }) => ({
    background: theme.bg[0],
    color: visibility === "public" ? "#B1B1B1" : "#535353",
    borderRadius: theme.radius.normal,
    padding: `${theme.spacing.micro}px ${theme.spacing.small}px`,
    border: visibility === "public" ? `1px solid #B1B1B1` : `1px solid #535353`,
    fontSize: theme.fonts.sizes.body,
    height: "25px"
  })
);

const StarButtonWrapper = styled("div")<{
  isStarred: boolean;
  isHovered: boolean;
}>(({ isStarred, isHovered, theme }) => ({
  opacity: isStarred || isHovered ? 1 : 0,
  background: isStarred ? theme.bg[1] : "transparent",
  borderRadius: isStarred ? theme.radius.smallest : "none",
  border: isStarred ? `1px solid ${theme.outline.weaker}` : "none",
  boxShadow: isStarred ? theme.shadow.button : "none"
}));

const CardInfo = styled("div")(({ theme }) => ({
  display: css.display.flex,
  flexDirection: css.flexDirection.column,
  gap: theme.spacing.small,
  padding: theme.spacing.small
}));

const CardFooter = styled("div")(({ theme }) => ({
  display: css.display.flex,
  alignItems: css.alignItems.center,
  gap: theme.spacing.smallest,
  height: "16px"
}));

const PublishStatus = styled("div")(({ theme }) => ({
  height: "12px",
  width: "12px",
  borderRadius: "50%",
  background: theme.publish.main
}));

const CardTitleWrapper = styled("div")(() => ({
  flex: 1
}));

const CardTitle = styled("div")(({ theme }) => ({
  flex: "1",
  color: theme.content.main,
  fontSize: theme.fonts.sizes.body,
  lineHeight: "16px",
  fontWeight: theme.fonts.weight.regular,
  display: "-webkit-box",
  WebkitBoxOrient: css.webkitBoxOrient.vertical,
  WebkitLineClamp: css.webkitLineClamp["1"],
  overflow: css.overflow.hidden,
  textOverflow: css.textOverflow.ellipsis,
  cursor: css.cursor.pointer
}));
