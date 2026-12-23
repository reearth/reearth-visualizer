import { useApolloClient } from "@apollo/client/react";
import useLoadMore from "@reearth/app/hooks/useLoadMore";
import { ManagerLayout } from "@reearth/app/ui/components/ManagerBase";
import {
  useProjectMutations,
  useProjects,
  useStarredProjects
} from "@reearth/services/api/project";
import { useMe } from "@reearth/services/api/user";
import { toPublishmentStatus } from "@reearth/services/api/utils";
import { useWorkspace } from "@reearth/services/api/workspace";
import { appFeature } from "@reearth/services/config/appFeatureConfig";
import { ProjectSortField, SortDirection } from "@reearth/services/gql";
import { useCreateProjectModal } from "@reearth/services/state";
import {
  useCallback,
  useMemo,
  useState,
  MouseEvent,
  useEffect,
  useRef
} from "react";
import { useNavigate } from "react-router";

import { Project } from "../../type";

import { CreatorOption } from "./CreatorFilter";
import useProjectImport from "./useProjectImport";

const PROJECTS_VIEW_STATE_STORAGE_KEY_PREFIX = `reearth-visualizer-dashboard-project-view-state`;

const PROJECTS_PER_PAGE = 16;
const STARRED_PROJECTS_PER_PAGE = 12;

export type SortType =
  | "date"
  | "date-reversed"
  | "name"
  | "name-reverse"
  | "date-updated";

export default (workspaceId?: string) => {
  const { updateProject, updateProjectRecycleBin, publishProject } =
    useProjectMutations();

  const navigate = useNavigate();
  const client = useApolloClient();
  const { projectVisibility } = appFeature();

  const [searchTerm, setSearchTerm] = useState<string>();
  const [sortValue, setSort] = useState<SortType>("date-updated");
  const [createdBy, setCreatedBy] = useState<string>();

  const { me } = useMe();
  const { workspace } = useWorkspace(workspaceId);

  // A personal workspace only has its owner as a member, so filtering by
  // creator there would always match the unfiltered list.
  const isPersonalWorkspace = !!workspace?.personal;

  // Only the signed-in user's photo is available on the client, so other
  // members fall back to their initial. The signed-in user comes first and
  // everyone else follows by name.
  const creatorOptions = useMemo<CreatorOption[]>(
    () =>
      (workspace?.members ?? [])
        .filter((m) => !!m.user)
        .map((m) => ({
          id: m.userId,
          name: m.user?.name ?? "",
          avatarURL:
            m.userId === me.id
              ? (me.metadata?.photoURL ?? undefined)
              : undefined
        }))
        .sort((a, b) => {
          if (a.id === me.id) return -1;
          if (b.id === me.id) return 1;
          return a.name.localeCompare(b.name);
        }),
    [workspace?.members, me.id, me.metadata?.photoURL]
  );

  // A creator picked in one workspace means nothing in another.
  useEffect(() => {
    setCreatedBy(undefined);
  }, [workspaceId]);

  const {
    starredProjects,
    hasMoreStarredProjects,
    endCursor: starredEndCursor,
    fetchMore: fetchMoreStarred
  } = useStarredProjects({
    workspaceId: workspaceId || "",
    pagination: { first: STARRED_PROJECTS_PER_PAGE }
  });

  const {
    projects,
    loading,
    isRefetching,
    hasMoreProjects,
    endCursor,
    fetchMore,
    refetch
  } = useProjects({
    workspaceId: workspaceId || "",
    pagination: {
      first: pagination(sortValue).first
    },
    sort: pagination(sortValue).sortBy,
    keyword: searchTerm,
    createdBy,
    withStories: true
  });

  const filtedProjects = useMemo(() => {
    return (projects ?? [])
      .map<Project | undefined>((project) =>
        project
          ? {
              id: project.id,
              description: project.description,
              name: project.name,
              workspaceId: project.workspaceId,
              imageUrl: project.imageUrl,
              isArchived: project.isArchived,
              status: toPublishmentStatus(project.publishmentStatus),
              sceneId: project.scene?.id,
              stories: project.scene?.stories,
              updatedAt: new Date(project.updatedAt),
              createdAt: new Date(project.createdAt),
              coreSupport: project.coreSupport,
              starred: project.starred,
              isDeleted: project.isDeleted,
              visibility: project.visibility,
              createdById: project.createdById,
              updatedById: project.updatedById,
              isPublished:
                project.publishmentStatus === "PUBLIC" ||
                project.publishmentStatus === "LIMITED",
              metadata: project?.metadata
            }
          : undefined
      )
      .filter((project): project is Project => !!project);
  }, [projects]);

  const isFetchingMore = useRef(false);

  const handleGetMoreProjects = useCallback(async () => {
    if (isFetchingMore.current) return;
    if (hasMoreProjects) {
      isFetchingMore.current = true;
      try {
        await fetchMore({
          variables: {
            pagination: {
              after: endCursor,
              first: PROJECTS_PER_PAGE
            }
          }
        });
      } catch (_err) {
        console.error("Failed to fetch more projects:", _err);
      } finally {
        isFetchingMore.current = false;
      }
    }
  }, [hasMoreProjects, fetchMore, endCursor]);

  const isLoading = useMemo(() => {
    return loading || isRefetching;
  }, [isRefetching, loading]);

  const { wrapperRef, contentRef } = useLoadMore({
    data: filtedProjects,
    onLoadMore: handleGetMoreProjects
  });

  const handleProjectSortChange = useCallback((value?: string) => {
    if (!value) return;
    setSort(value as SortType);
  }, []);

  // search
  const handleSearch = useCallback((value?: string) => {
    if (!value || value.length < 1) {
      setSearchTerm(undefined);
    } else {
      setSearchTerm(value);
    }
  }, []);

  const handleCreatorChange = useCallback((creatorId?: string) => {
    setCreatedBy(creatorId);
  }, []);

  // project create
  const [projectCreatorVisible, setCreateProjectModal] =
    useCreateProjectModal();

  const showProjectCreator = useCallback(() => {
    setCreateProjectModal(true);
  }, [setCreateProjectModal]);

  // project update
  const handleProjectUpdate = useCallback(
    async (project: Partial<Project>, projectId: string) => {
      await updateProject({ projectId, ...project });
    },
    [updateProject]
  );

  // project open
  const handleProjectOpen = useCallback(
    (sceneId?: string) => {
      if (sceneId) {
        navigate(`/scene/${sceneId}/map`);
      }
    },
    [navigate]
  );

  // selection
  const [selectedProject, setSelectedProject] = useState<Project | undefined>();

  const handleProjectSelect = useCallback(
    (e?: MouseEvent, projectId?: string) => {
      e?.stopPropagation();
      if (projectId) {
        setSelectedProject(
          filtedProjects.find((project) => project.id === projectId)
        );
      } else {
        setSelectedProject(undefined);
      }
    },
    [filtedProjects]
  );

  // layout
  const projectsViewStateStorageKey = `${PROJECTS_VIEW_STATE_STORAGE_KEY_PREFIX}_${workspaceId}`;

  const [layout, setLayout] = useState(
    getLayoutFromStorage(projectsViewStateStorageKey)
  );

  const handleLayoutChange = useCallback(
    (newView?: ManagerLayout) => {
      if (!newView) return;
      localStorage.setItem(projectsViewStateStorageKey, newView);
      setLayout(newView);
    },
    [projectsViewStateStorageKey]
  );

  useEffect(() => {
    setLayout(getLayoutFromStorage(projectsViewStateStorageKey));
  }, [projectsViewStateStorageKey, setLayout]);

  const [contentWidth, setContentWidth] = useState(0);

  useEffect(() => {
    const parentElement = wrapperRef.current;
    const childElement = contentRef.current;

    if (!parentElement || !childElement) return;
    const checkSize = () => {
      if (childElement && parentElement) {
        setContentWidth(childElement.offsetWidth);
      }
    };

    const parentObserver = new ResizeObserver(checkSize);
    const childObserver = new ResizeObserver(checkSize);
    parentObserver.observe(parentElement);
    childObserver.observe(childElement);

    checkSize();
    return () => {
      parentObserver.disconnect();
      childObserver.disconnect();
    };
  }, [wrapperRef, contentRef]);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleImportCompleted = useCallback(() => {
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, [fileInputRef]);

  const {
    importStatus,
    handleProjectImport,
    handleProjectImportErrorDownload,
    handleProjectImportErrorClose
  } = useProjectImport({
    workspaceId,
    refetchProjectList: refetch,
    onImportCompleted: handleImportCompleted
  });

  // project remove
  const handleProjectRemove = useCallback(
    async (project: Project) => {
      const updatedProject = {
        projectId: project.id,
        deleted: true
      };
      // Cover both "published" and "limited" — not just "limited" — so a
      // fully published project can never reach the Recycle Bin while still
      // publicly accessible.
      if (project?.status === "published" || project?.status === "limited") {
        const publishResult = await publishProject("unpublished", project.id);
        if (publishResult?.status !== "success") return false;
      }

      const { status } = await updateProjectRecycleBin(updatedProject);
      // Only touch the cache once the project is actually archived on the
      // backend — otherwise a failed mutation would still make the project
      // vanish from the dashboard, even though it's still live.
      if (status !== "success") return false;

      client.cache.evict({
        id: client.cache.identify({
          __typename: "Project",
          id: project.id
        })
      });
      client.cache.gc();
      return true;
    },

    [client, publishProject, updateProjectRecycleBin]
  );

  const isFetchingMoreStarred = useRef(false);

  const handleGetMoreStarredProjects = useCallback(async () => {
    if (isFetchingMoreStarred.current) return;
    if (hasMoreStarredProjects) {
      isFetchingMoreStarred.current = true;
      try {
        await fetchMoreStarred({
          variables: {
            pagination: {
              after: starredEndCursor,
              first: STARRED_PROJECTS_PER_PAGE
            }
          }
        });
      } catch (_err) {
        console.error("Failed to fetch more starred projects:", _err);
      } finally {
        isFetchingMoreStarred.current = false;
      }
    }
  }, [hasMoreStarredProjects, fetchMoreStarred, starredEndCursor]);

  const { wrapperRef: starredWrapperRef, contentRef: starredContentRef } =
    useLoadMore({
      data: starredProjects,
      onLoadMore: handleGetMoreStarredProjects
    });

  return {
    filtedProjects,
    isLoading,
    selectedProject,
    wrapperRef,
    contentRef,
    layout,
    projectCreatorVisible,
    searchTerm,
    sortValue,
    createdBy,
    creatorOptions,
    isPersonalWorkspace,
    contentWidth,
    starredProjects,
    starredWrapperRef,
    starredContentRef,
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
  };
};

const pagination = (sort?: SortType) => {
  let first, last;
  let sortBy;
  switch (sort) {
    case "date":
      first = PROJECTS_PER_PAGE;
      sortBy = {
        field: ProjectSortField.Createdat,
        direction: SortDirection.Desc
      };
      break;
    case "date-reversed":
      first = PROJECTS_PER_PAGE;
      sortBy = {
        field: ProjectSortField.Createdat,
        direction: SortDirection.Asc
      };
      break;
    case "date-updated":
      first = PROJECTS_PER_PAGE;
      sortBy = {
        field: ProjectSortField.Updatedat,
        direction: SortDirection.Desc
      };
      break;
    case "name":
      first = PROJECTS_PER_PAGE;
      sortBy = {
        field: ProjectSortField.Name,
        direction: SortDirection.Asc
      };
      break;
    case "name-reverse":
      first = PROJECTS_PER_PAGE;
      sortBy = {
        field: ProjectSortField.Name,
        direction: SortDirection.Desc
      };
      break;
    default:
      first = PROJECTS_PER_PAGE;
  }

  return { first, last, sortBy };
};

function getLayoutFromStorage(storageKey: string): ManagerLayout {
  return ["grid", "list"].includes(localStorage.getItem(storageKey) ?? "")
    ? (localStorage.getItem(storageKey) as ManagerLayout)
    : "grid";
}
