import {
  appFeature,
  generateExternalUrl
} from "@reearth/services/config/appFeatureConfig";
import { useT } from "@reearth/services/i18n/hooks";
import { useTheme } from "@reearth/services/theme";
import { useMemo } from "react";
import { useNavigate } from "react-router";

import { PopupMenuItem } from "../lib/reearth-ui";

import { useAvatarMenuItems } from "./useAvatarMenuItems";
import { useDocumentationMenuItems } from "./useDocumentationMenuItems";

export default ({
  workspaceId,
  workspaceAlias,
  isPersonal,
  userName,
  userEmail,
  onSignOut
}: {
  workspaceId?: string;
  workspaceAlias?: string;
  isPersonal?: boolean;
  userName?: string;
  userEmail?: string;
  onSignOut?: () => void;
}) => {
  const navigate = useNavigate();
  const t = useT();
  const theme = useTheme();
  const avatarMenuItems = useAvatarMenuItems({
    userName,
    userEmail,
    onSignOut
  });
  const documentationMenuItems = useDocumentationMenuItems();

  const workspaceManagementMenu: PopupMenuItem[] = useMemo(() => {
    const {
      workspaceManagement,
      externalWorkspaceManagementUrl,
      membersManagement,
      externalMembersManagementUrl
    } = appFeature();

    const menu: PopupMenuItem[] = [];

    if (workspaceManagement || externalWorkspaceManagementUrl) {
      menu.push({
        id: "workspaceSettings",
        dataTestid: "workspace-settings",
        title: t("Workspace settings"),
        icon: externalWorkspaceManagementUrl ? "arrowExternalLink" : undefined,
        iconPosition: "right",
        onClick: () =>
          externalWorkspaceManagementUrl
            ? window.open(
                generateExternalUrl({
                  url: externalWorkspaceManagementUrl,
                  workspaceAlias
                }),
                "_blank"
              )
            : navigate(`/settings/workspaces/${workspaceId}`)
      });
    }

    if (!isPersonal && (membersManagement || externalMembersManagementUrl)) {
      menu.push({
        id: "membersSettings",
        dataTestid: "members-settings",
        title: t("Members"),
        icon: externalMembersManagementUrl ? "arrowExternalLink" : undefined,
        iconPosition: "right",
        onClick: () =>
          externalMembersManagementUrl
            ? window.open(
                generateExternalUrl({
                  url: externalMembersManagementUrl,
                  workspaceAlias
                }),
                "_blank"
              )
            : navigate(`/dashboard/${workspaceId}/members`)
      });
    }

    return menu;
  }, [workspaceId, t, navigate, workspaceAlias, isPersonal]);

  const accountMenuItems: PopupMenuItem[] = useMemo(
    () => [
      {
        id: "projects",
        dataTestid: "projects",
        title: t("Projects"),
        icon: "grid",
        color: theme.content.main,
        onClick: () => navigate(`/dashboard/${workspaceId}`)
      },
      {
        id: "account",
        title: t("Account"),
        subItem: avatarMenuItems
      },
      {
        id: "documents",
        title: t("Documentation & Legal"),
        subItem: documentationMenuItems
      }
    ],
    [
      t,
      theme.content.main,
      avatarMenuItems,
      documentationMenuItems,
      navigate,
      workspaceId
    ]
  );

  return {
    workspaceManagementMenu,
    accountMenuItems
  };
};
