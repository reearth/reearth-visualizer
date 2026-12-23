import { MouseEvent } from "react";

import { Project as ProjectType } from "../../../type";

export type ProjectProps = {
  project: ProjectType;
  selectedProjectId?: string;
  projectVisibility?: boolean;
  /** Reader role: rename and move-to-recycle-bin are disabled. */
  readOnly?: boolean;
  onProjectOpen?: () => void;
  onProjectSelect?: (e?: MouseEvent<Element>, projectId?: string) => void;
  onProjectUpdate?: (project: Partial<ProjectType>, projectId: string) => void;
  onProjectRemove?: (projectId?: string) => Promise<boolean>;
};
