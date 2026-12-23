import { Role } from "@reearth/services/gql";
import { describe, expect, it } from "vitest";

import { findMemberRole, getRoleDisplayName } from "./useWorkspaceRole";

const t = (key: string) => `t(${key})`;

describe("findMemberRole", () => {
  const workspace = {
    members: [
      { userId: "u1", role: Role.Owner },
      { userId: "u2", role: Role.Reader }
    ]
  };

  it("returns the user's role", () => {
    expect(findMemberRole(workspace, "u2")).toBe(Role.Reader);
  });

  it("returns undefined for a non-member, a missing user or workspace", () => {
    expect(findMemberRole(workspace, "u3")).toBeUndefined();
    expect(findMemberRole(workspace, undefined)).toBeUndefined();
    expect(findMemberRole(undefined, "u1")).toBeUndefined();
    expect(findMemberRole({ members: null }, "u1")).toBeUndefined();
  });
});

describe("getRoleDisplayName", () => {
  it("shows Maintainer as Admin", () => {
    expect(getRoleDisplayName(t, Role.Maintainer)).toBe("t(Admin)");
  });

  it("maps the other roles", () => {
    expect(getRoleDisplayName(t, Role.Owner)).toBe("t(Owner)");
    expect(getRoleDisplayName(t, Role.Writer)).toBe("t(Writer)");
    expect(getRoleDisplayName(t, Role.Reader)).toBe("t(Reader)");
    expect(getRoleDisplayName(t, undefined)).toBeUndefined();
  });
});
