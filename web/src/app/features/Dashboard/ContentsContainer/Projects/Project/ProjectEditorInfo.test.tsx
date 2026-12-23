import { Role } from "@reearth/services/gql";
import { fireEvent, render, screen } from "@reearth/test/utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Project } from "../../../type";

import ProjectEditorInfo from "./ProjectEditorInfo";

const mocks = vi.hoisted(() => ({
  me: {} as {
    id: string;
    name?: string;
    workspaces?: { id: string; members: { userId: string; role: Role }[] }[];
  }
}));

vi.mock("@reearth/services/api/user", () => ({
  useMe: () => ({ me: mocks.me })
}));

vi.mock("@reearth/services/api/workspace", () => ({
  useWorkspace: () => ({ workspace: undefined })
}));

const project: Project = {
  id: "project-1",
  name: "Tokyo",
  workspaceId: "ws-1"
};

const openTooltip = () =>
  fireEvent.focus(screen.getByTestId("project-editor-info-trigger-Tokyo"));

describe("ProjectEditorInfo", () => {
  beforeEach(() => {
    mocks.me = {
      id: "me",
      name: "Me",
      workspaces: [
        { id: "ws-1", members: [{ userId: "me", role: Role.Reader }] }
      ]
    };
  });

  it("shows the user's workspace role in the tooltip", () => {
    render(<ProjectEditorInfo project={project} />);
    openTooltip();

    const row = screen.getByTestId("project-editor-info-role-Tokyo");
    expect(row).toHaveTextContent("Your role");
    expect(row).toHaveTextContent("Reader");
  });

  it("shows Maintainer as Admin", () => {
    mocks.me.workspaces = [
      { id: "ws-1", members: [{ userId: "me", role: Role.Maintainer }] }
    ];
    render(<ProjectEditorInfo project={project} />);
    openTooltip();

    expect(
      screen.getByTestId("project-editor-info-role-Tokyo")
    ).toHaveTextContent("Admin");
  });

  it("hides the role row when the role is unknown", () => {
    mocks.me.workspaces = [];
    render(<ProjectEditorInfo project={project} />);
    openTooltip();

    expect(
      screen.getByTestId("project-editor-info-tooltip-Tokyo")
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId("project-editor-info-role-Tokyo")
    ).not.toBeInTheDocument();
  });
});
