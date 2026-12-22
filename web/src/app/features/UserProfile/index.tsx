import { Workspace } from "@reearth/app/features/Dashboard/type";
import useWorkspaceManagementMenu from "@reearth/app/hooks/useWorkspaceManagementMenu";
import {
  findMemberRole,
  getRoleDisplayName
} from "@reearth/app/hooks/useWorkspaceRole";
import {
  Icon,
  PopupMenu,
  PopupMenuItem,
  Typography
} from "@reearth/app/lib/reearth-ui";
import { isValidUrl } from "@reearth/app/utils/url";
import { useMe } from "@reearth/services/api/user";
import {
  appFeature,
  generateExternalUrl
} from "@reearth/services/config/appFeatureConfig";
import { useT } from "@reearth/services/i18n/hooks";
import { useAddWorkspaceModal } from "@reearth/services/state";
import { styled, useTheme } from "@reearth/services/theme";
import { css } from "@reearth/services/theme/reearthTheme/common";
import { ProjectType } from "@reearth/types";
import { FC, useCallback, useMemo } from "react";

export type Project = {
  id?: string;
  name?: string;
  projectType?: ProjectType;
};

type ProfileProps = {
  currentUser?: string;
  currentProject?: Project;
  currentWorkspace?: Workspace;
  workspaces?: Workspace[];
  onWorkspaceChange?: (workspaceId: string) => void;
  /** Shows the current workspace's avatar to the left of its name. */
  showAvatar?: boolean;
  "data-testid"?: string;
};

const Profile: FC<ProfileProps> = ({
  currentUser,
  workspaces,
  currentWorkspace,
  showAvatar,
  "data-testid": dataTestid,
  onWorkspaceChange
}) => {
  const t = useT();
  const theme = useTheme();
  const [, setAddWorkspaceModal] = useAddWorkspaceModal();
  const { me } = useMe();
  const meId = me?.id;

  // The signed-in user's role in a workspace, shown under its name.
  const getRoleLabel = useCallback(
    (w?: Workspace) => getRoleDisplayName(t, findMemberRole(w, meId)),
    [meId, t]
  );

  // currentWorkspace can be a copy stored without members (e.g. from
  // RootPage), so read the role from the fetched workspace with the same id.
  const currentWorkspaceRoleLabel = useMemo(
    () =>
      getRoleLabel(
        workspaces?.find((w) => w.id === currentWorkspace?.id) ??
          currentWorkspace
      ),
    [workspaces, currentWorkspace, getRoleLabel]
  );

  const { workspaceManagementMenu } = useWorkspaceManagementMenu({
    workspaceId: currentWorkspace?.id,
    workspaceAlias: currentWorkspace?.alias,
    isPersonal: currentWorkspace?.personal
  });

  const submenuItems: PopupMenuItem[] = useMemo(() => {
    const { workspaceCreation, externalWorkspaceCreationUrl } = appFeature();

    const toItem = (w: Workspace): PopupMenuItem => ({
      id: w.id || "",
      title: w.name,
      description: getRoleLabel(w),
      personal: w.personal,
      selected: currentWorkspace?.id === w.id,
      customIcon: (
        <AvatarOnMenu isPersonal={w.personal} data-testid="workspace-avatar">
          {isValidUrl(w.photoURL) && w.photoURL ? (
            <AvatarImage src={w.photoURL} alt="Avatar" />
          ) : (
            <Typography size="footnote" data-testid="workspace-avatar-initial">
              {w.name?.charAt(0).toUpperCase()}
            </Typography>
          )}
        </AvatarOnMenu>
      ),
      onClick: () => onWorkspaceChange?.(w.id)
    });

    const personalItems =
      workspaces?.filter((w) => w.personal).map(toItem) ?? [];
    const teamItems = workspaces?.filter((w) => !w.personal).map(toItem) ?? [];

    const items: PopupMenuItem[] = [
      { id: "header-personal", isHeader: true, title: t("Personal Account") },
      ...personalItems,
      { id: "header-team", isHeader: true, title: t("Team Workspace") },
      ...teamItems
    ];

    if (workspaceCreation) {
      items.push({
        id: "newWorkspace",
        dataTestid: "profile-new-workspace",
        hasFooter: true,
        title: t("New workspace"),
        icon: "plus",
        iconColor: theme.primary.main,
        color: theme.primary.main,
        onClick: () =>
          externalWorkspaceCreationUrl
            ? window.open(
                generateExternalUrl({
                  url: externalWorkspaceCreationUrl,
                  workspaceAlias: currentWorkspace?.alias
                }),
                "_blank"
              )
            : setAddWorkspaceModal(true)
      });
    }

    return items;
  }, [
    workspaces,
    t,
    currentWorkspace?.id,
    currentWorkspace?.alias,
    onWorkspaceChange,
    theme.primary.main,
    setAddWorkspaceModal,
    getRoleLabel
  ]);

  const popupMenu: PopupMenuItem[] = useMemo(
    () => [
      {
        id: "header-workspace",
        isHeader: true,
        title: t("Current workspace")
      },
      {
        id: "workspace",
        dataTestid: "profile-switchWorkspace",
        hasBorderBottom: true,
        title: currentWorkspace?.name,
        description: currentWorkspaceRoleLabel,
        customIcon: (
          <WorkspaceLabel>
            <AvatarOnMenu data-testid="profile-workspace-avatar">
              {isValidUrl(currentWorkspace?.photoURL) &&
              currentWorkspace?.photoURL ? (
                <AvatarImage src={currentWorkspace.photoURL} alt="Avatar" />
              ) : (
                <Typography size="footnote">
                  {currentWorkspace?.name?.charAt(0).toUpperCase()}
                </Typography>
              )}
            </AvatarOnMenu>
          </WorkspaceLabel>
        ),
        subItem: submenuItems
      },
      ...workspaceManagementMenu
    ],
    [
      currentWorkspace,
      currentWorkspaceRoleLabel,
      submenuItems,
      t,
      workspaceManagementMenu
    ]
  );

  if (showAvatar) {
    return (
      <PopupMenu
        dataTestid={dataTestid ?? "profile-popupMenu"}
        label={
          <NavbarTrigger data-testid="profile-profileWrapper">
            <NavbarAvatar
              isPersonal={currentWorkspace?.personal}
              data-testid="profile-current-workspace-avatar"
            >
              {isValidUrl(currentWorkspace?.photoURL) &&
              currentWorkspace?.photoURL ? (
                <AvatarImage src={currentWorkspace.photoURL} alt="Avatar" />
              ) : (
                <Typography size="body">
                  {(currentWorkspace?.name ?? currentUser)
                    ?.charAt(0)
                    .toUpperCase()}
                </Typography>
              )}
            </NavbarAvatar>
            <NavbarTitle data-testid="profile-titleWrapper">
              {currentUser}
            </NavbarTitle>
            <Icon
              color={theme.content.main}
              icon="caretDown"
              size="small"
              data-testid="profile-caretDownIcon"
            />
          </NavbarTrigger>
        }
        menu={popupMenu}
        width={160}
      />
    );
  }

  return (
    <Wrapper data-testid="profile-wrapper">
      <ProfileWrapper data-testid="profile-profileWrapper">
        <TitleWrapper data-testid="profile-titleWrapper">
          {currentUser}
        </TitleWrapper>
        <PopupWrapper data-testid="profile-popupWrapper">
          <PopupMenu
            dataTestid={dataTestid ?? "profile-popupMenu"}
            label={
              <Icon
                color={theme.content.weak}
                icon="caretDown"
                size="small"
                data-testid="profile-caretDownIcon"
              />
            }
            menu={popupMenu}
            width={160}
          />
        </PopupWrapper>
      </ProfileWrapper>
    </Wrapper>
  );
};

export default Profile;

const Wrapper = styled("div")(({ theme }) => ({
  padding: theme.spacing.normal
}));

const ProfileWrapper = styled("div")(({ theme }) => ({
  display: css.display.flex,
  gap: theme.spacing.small,
  alignItems: css.alignItems.center
}));

const AvatarOnMenu = styled("div")<{ isPersonal?: boolean }>(
  ({ theme, isPersonal }) => ({
    width: "24px",
    height: "24px",
    borderRadius: isPersonal ? "50%" : theme.spacing.smallest,
    background: theme.relative.light,
    display: css.display.flex,
    alignItems: css.alignItems.center,
    justifyContent: css.justifyContent.center,
    flexShrink: 0,
    overflow: css.overflow.hidden
  })
);

const AvatarImage = styled("img")({
  position: css.position.relative,
  width: "100%",
  height: "100%",
  objectFit: css.objectFit.cover
});

const TitleWrapper = styled("div")(({ theme }) => ({
  color: theme.content.main,
  fontSize: theme.fonts.sizes.body,
  fontWeight: theme.fonts.weight.bold,
  overflow: css.overflow.hidden,
  textOverflow: css.textOverflow.ellipsis,
  wordBreak: css.wordBreak.breakAll,
  paddingRight: theme.spacing.small
}));

const PopupWrapper = styled("div")(() => ({}));

const NavbarTrigger = styled("div")(({ theme }) => ({
  display: css.display.flex,
  alignItems: css.alignItems.center,
  gap: theme.spacing.small,
  padding: `${theme.spacing.micro}px ${theme.spacing.smallest}px`,
  borderRadius: `${theme.radius.small}px`,
  "&:hover": {
    backgroundColor: theme.bg[2]
  }
}));

const NavbarAvatar = styled("div")<{ isPersonal?: boolean }>(
  ({ theme, isPersonal }) => ({
    width: "28px",
    height: "28px",
    borderRadius: isPersonal ? "50%" : `${theme.radius.normal}px`,
    background: theme.bg[3],
    color: theme.content.main,
    display: css.display.flex,
    alignItems: css.alignItems.center,
    justifyContent: css.justifyContent.center,
    flexShrink: 0,
    overflow: css.overflow.hidden
  })
);

const NavbarTitle = styled("div")(({ theme }) => ({
  color: theme.content.main,
  fontSize: theme.fonts.sizes.body,
  fontWeight: theme.fonts.weight.regular,
  whiteSpace: css.whiteSpace.nowrap,
  overflow: css.overflow.hidden,
  textOverflow: css.textOverflow.ellipsis,
  maxWidth: 200
}));

const WorkspaceLabel = styled("div")(({ theme }) => ({
  display: css.display.flex,
  alignItems: css.alignItems.center,
  padding: `${theme.spacing.micro}px 0`,
  gap: theme.spacing.small,
  flex: 1
}));
