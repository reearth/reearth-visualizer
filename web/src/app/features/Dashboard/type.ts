import { IconName, PopupMenuItem } from "@reearth/app/lib/reearth-ui";
import { PublishStatus } from "@reearth/services/api/utils";
import type { WorkspaceMember } from "@reearth/services/api/workspace/types";
import { ProjectImportStatus, PublishmentStatus } from "@reearth/services/gql";
import { ProjectType } from "@reearth/types";
import { ReactNode } from "react";

export type ImportStatus = "failed" | "none" | "processing" | "success";

export type ProjectMetadata = {
  id: string;
  project: string;
  workspace: string;
  readme?: string | null;
  license?: string | null;
  importStatus?: ProjectImportStatus | null;
  createdAt?: Date | null;
  updatedAt?: Date | null;
};

export type Project = {
  id: string;
  name: string;
  workspaceId: string;
  imageUrl?: string | null;
  status?: PublishStatus;
  isArchived?: boolean;
  description?: string;
  sceneId?: string;
  stories?: { id: string; publishmentStatus: PublishmentStatus }[];
  updatedAt?: Date;
  createdAt?: Date;
  projectType?: ProjectType;
  starred?: boolean;
  isDeleted?: boolean;
  isPublished?: boolean;
  metadata?: ProjectMetadata | null;
  visibility?: string;
  projectAlias?: string;
  createdById?: string | null;
  updatedById?: string | null;
};

export type DeletedProject = {
  id: string;
  name: string;
  imageUrl?: string | null;
  isDeleted?: boolean;
  visibility?: string;
  starred?: boolean;
  updatedAt?: Date;
};

export type TabItems = {
  id: string;
  text?: string;
  icon?: IconName;
  path?: string;
  active?: boolean;
  disabled?: boolean;
  tileComponent?: ReactNode;
  menu?: PopupMenuItem[];
};

export type User = {
  id: string;
  name: string;
  email?: string;
};

export type Member = {
  role: string;
  userId: string;
  user?: User;
};

export type Workspace = {
  id: string;
  name: string;
  alias?: string;
  members?: WorkspaceMember[];
  photoURL?: string | null;
  policyId?: string | null;
  policy?: { id: string; name: string } | null;
  personal?: boolean;
};

// export const getImportStatus = (s?: ProjectImportStatus | null) => {
//   switch (s) {
//     case ProjectImportStatus.Failed:
//       return "failed";
//     case ProjectImportStatus.Success:
//       return "success";
//     case ProjectImportStatus.Processing:
//       return "processing";
//     default:
//       return "none";
//   }
// };
