import { useMe } from "@reearth/services/api/user";
import { Role } from "@reearth/services/gql";
import { useMemo } from "react";

type RoleSource = {
  members?: { userId: string; role: Role }[] | null;
} | null;

/** The given user's role in a workspace, read from its member list. */
export const findMemberRole = (
  workspace: RoleSource | undefined,
  userId?: string
): Role | undefined =>
  userId
    ? workspace?.members?.find((m) => m.userId === userId)?.role
    : undefined;

/**
 * Display name for a role. Maintainer is shown as "Admin", its name across
 * Re:Earth products; the API value is unchanged.
 */
export const getRoleDisplayName = (
  t: (key: string) => string,
  role?: Role
): string | undefined => {
  switch (role) {
    case Role.Owner:
      return t("Owner");
    case Role.Maintainer:
      return t("Admin");
    case Role.Writer:
      return t("Writer");
    case Role.Reader:
      return t("Reader");
    default:
      return undefined;
  }
};

/**
 * The signed-in user's role in a workspace. `isReader` is only true once the
 * role is known, so nothing is locked while `me` is still loading.
 */
export const useWorkspaceRole = (workspaceId?: string) => {
  const { me } = useMe();
  return useMemo(() => {
    const workspace = me?.workspaces?.find((w) => w.id === workspaceId);
    const role = findMemberRole(workspace, me?.id);
    return { role, isReader: role === Role.Reader };
  }, [me?.workspaces, me?.id, workspaceId]);
};

export default useWorkspaceRole;
