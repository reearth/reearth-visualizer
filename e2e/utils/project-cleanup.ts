import fs from "fs";
import path from "path";

import { APIRequestContext } from "@playwright/test";

import { GraphQLClient, GQLResult } from "../api/graphql/client";
import { DELETE_PROJECT, UPDATE_PROJECT } from "../api/graphql/mutations";
import {
  GET_ME,
  GET_DELETED_PROJECTS,
  GET_PROJECTS
} from "../api/graphql/queries";

import { E2E_PREFIX, isStale } from "./run-id";

const apiTokenPath = path.join(__dirname, "../.auth/api-token.json");
const storagePath = path.join(__dirname, "../.auth/user.json");

/**
 * Try to obtain an auth token from either the API token file or the
 * browser storage state (Auth0 access_token). This ensures cleanup works
 * regardless of which Playwright project (webkit / api-tests) ran first.
 */
function getAuthToken(): {
  token: string;
  extraHeaders: Record<string, string>;
} {
  // 1. Try api-token.json (written by api global setup)
  if (fs.existsSync(apiTokenPath)) {
    try {
      return JSON.parse(fs.readFileSync(apiTokenPath, "utf-8"));
    } catch {
      // malformed, fall through
    }
  }

  // 2. Try extracting from browser storage state (written by web global setup)
  if (fs.existsSync(storagePath)) {
    try {
      const state = JSON.parse(fs.readFileSync(storagePath, "utf-8"));
      for (const origin of state.origins ?? []) {
        for (const item of origin.localStorage ?? []) {
          if (!item.name.startsWith("@@auth0spajs@@") || !item.value) continue;
          const parsed = JSON.parse(item.value);
          if (parsed?.body?.access_token) {
            return { token: parsed.body.access_token, extraHeaders: {} };
          }
        }
      }
    } catch {
      // malformed, fall through
    }
  }

  throw new Error(
    "Project cleanup: no auth token found. Neither .auth/api-token.json nor .auth/user.json contain a valid token."
  );
}

/**
 * Delete a project by name via the GraphQL API.
 * Performs soft-delete (move to recycle bin) then permanent delete.
 * Logs warnings on failure instead of silently swallowing errors.
 */
export async function deleteProjectByName(
  request: APIRequestContext,
  projectName: string
): Promise<void> {
  try {
    const ossClient = await getOSSClient(request);
    let client: GraphQLClient;
    if (ossClient) {
      client = ossClient;
    } else {
      const { token, extraHeaders } = getAuthToken();
      client = new GraphQLClient(request, token, extraHeaders);
    }

    // Get workspace ID
    const { data: meData } = await client.query<{
      me: { myWorkspaceId: string };
    }>(GET_ME);
    const workspaceId = meData.me.myWorkspaceId;

    // Find active projects by name
    const { data: projectsData } = await client.query<{
      projects: { nodes: { id: string; name: string }[] };
    }>(GET_PROJECTS, {
      workspaceId,
      pagination: { first: 100 },
      keyword: projectName
    });

    const activeProjects = projectsData.projects.nodes.filter(
      (p) => p.name === projectName
    );

    // Also find soft-deleted projects (in recycle bin), paginating through all pages
    const deletedProjects: { id: string; name: string }[] = [];
    let cursor: string | null = null;
    let hasNextPage = true;
    while (hasNextPage) {
      let res: GQLResult<{
        deletedProjects: {
          pageInfo: { hasNextPage: boolean; endCursor: string | null };
          nodes: { id: string; name: string }[];
        };
      }>;
      try {
        res = await client.query(GET_DELETED_PROJECTS, {
          workspaceId,
          pagination: { first: 100, ...(cursor ? { after: cursor } : {}) }
        });
      } catch {
        break;
      }
      const matched = res.data.deletedProjects.nodes.filter(
        (p) => p.name === projectName
      );
      deletedProjects.push(...matched);
      hasNextPage = res.data.deletedProjects.pageInfo.hasNextPage;
      cursor = res.data.deletedProjects.pageInfo.endCursor;
      if (!cursor) break;
    }

    const allProjects = [...activeProjects, ...deletedProjects];

    if (allProjects.length === 0) {
      console.log(
        `[cleanup] Project "${projectName}" not found — may have been deleted already.`
      );
      return;
    }

    for (const project of allProjects) {
      // Soft delete first (no-op if already in recycle bin)
      await client
        .mutate(UPDATE_PROJECT, {
          input: { projectId: project.id, deleted: true }
        })
        .catch(() => {});

      // Permanent delete
      await client
        .mutate(DELETE_PROJECT, {
          input: { projectId: project.id }
        })
        .catch((err) => {
          console.warn(
            `[cleanup] Failed to permanently delete project "${projectName}" (${project.id}):`,
            err
          );
        });
    }

    console.log(
      `[cleanup] Deleted ${allProjects.length} project(s) named "${projectName}".`
    );
  } catch (err) {
    console.warn(`[cleanup] Could not clean up project "${projectName}":`, err);
  }
}

/**
 * Delete multiple projects by name via the GraphQL API.
 */
export async function deleteProjectsByName(
  request: APIRequestContext,
  projectNames: string[]
): Promise<void> {
  for (const name of projectNames) {
    await deleteProjectByName(request, name);
  }
}

/**
 * Returns the total number of projects currently in the recycle bin.
 * Used in global setup to warn when stale deleted projects may cause
 * recycle bin tests to fail (first page is 16 items).
 */
export async function getRecycleBinCount(
  request: APIRequestContext
): Promise<number | undefined> {
  try {
    const ossClient = await getOSSClient(request);
    let client: GraphQLClient;
    if (ossClient) {
      client = ossClient;
    } else {
      const { token, extraHeaders } = getAuthToken();
      client = new GraphQLClient(request, token, extraHeaders);
    }

    const { data: meData } = await client.query<{
      me: { myWorkspaceId: string };
    }>(GET_ME);
    const workspaceId = meData.me.myWorkspaceId;

    const { data } = await client.query<{
      deletedProjects: { totalCount: number };
    }>(GET_DELETED_PROJECTS, {
      workspaceId,
      pagination: { first: 1 }
    });

    return data.deletedProjects.totalCount;
  } catch (err) {
    console.warn("[recycle-bin-count] Failed to get count:", err);
    return;
  }
}

async function performRecycleBinCleanup(client: GraphQLClient): Promise<void> {
  const { data: meData } = await client.query<{
    me: { myWorkspaceId: string };
  }>(GET_ME);
  const workspaceId = meData.me.myWorkspaceId;

  const FETCH_ONE = `
    query($workspaceId: ID!, $pagination: Pagination) {
      deletedProjects(workspaceId: $workspaceId, pagination: $pagination) {
        totalCount
        pageInfo { hasNextPage endCursor }
        nodes { id name updatedAt }
      }
    }
  `;

  type DeletedPage = {
    deletedProjects: {
      totalCount: number;
      pageInfo: { hasNextPage: boolean; endCursor: string | null };
      nodes: { id: string; name: string; updatedAt?: string }[];
    };
  };

  // Phase 1: collect all IDs via cursor-based pagination
  const ids: string[] = [];
  let cursor: string | null = null;
  let page: DeletedPage;

  do {
    ({ data: page } = await client.query<DeletedPage>(FETCH_ONE, {
      workspaceId,
      pagination: { first: 50, ...(cursor ? { after: cursor } : {}) }
    }));

    // Only old projects: a recent one may be in use by a run in parallel.
    ids.push(
      ...page.deletedProjects.nodes
        .filter((p) => isStale(p.updatedAt))
        .map((p) => p.id)
    );
    cursor = page.deletedProjects.pageInfo.hasNextPage
      ? page.deletedProjects.pageInfo.endCursor
      : null;
  } while (cursor);

  if (ids.length === 0) return;

  // Phase 2: recover then delete in parallel chunks of 10
  const CHUNK = 10;
  let deleted = 0;
  for (let i = 0; i < ids.length; i += CHUNK) {
    const chunk = ids.slice(i, i + CHUNK);
    await Promise.all(
      chunk.map((id) =>
        client
          .mutate(UPDATE_PROJECT, { input: { projectId: id, deleted: false } })
          .catch(() => {})
      )
    );
    const results = await Promise.all(
      chunk.map((id) =>
        client
          .mutate(DELETE_PROJECT, { input: { projectId: id } })
          .then(() => true)
          .catch((err) => {
            console.warn(`[recycle-bin-cleanup] Failed to delete ${id}:`, err);
            return false;
          })
      )
    );
    deleted += results.filter(Boolean).length;
  }

  console.log(
    `[recycle-bin-cleanup] Permanently deleted ${deleted}/${ids.length} stale project(s).`
  );
}

/**
 * Cleans up the recycle bin for the current environment (dev or OSS).
 * Automatically detects whether to use the dev API or OSS API based on
 * REEARTH_WEB_E2E_BASEURL.
 */
export async function cleanupRecycleBin(
  request: APIRequestContext
): Promise<void> {
  try {
    const ossClient = await getOSSClient(request);
    if (ossClient) {
      await performRecycleBinCleanup(ossClient);
    } else {
      const { token, extraHeaders } = getAuthToken();
      await performRecycleBinCleanup(
        new GraphQLClient(request, token, extraHeaders)
      );
    }
  } catch (err) {
    console.warn("[recycle-bin-cleanup] Cleanup failed (non-fatal):", err);
  }
}

/**
 * Cleans up stale e2e- projects (both active and in recycle bin) left over
 * from previous test runs. Called from global setup so dangling data is
 * removed even if the previous run's teardown failed.
 *
 * Only projects that were not updated for a few hours are removed. The
 * workspace is shared with runs that may be in progress right now, and their
 * projects must stay.
 */
export async function cleanupStaleE2eProjects(
  request: APIRequestContext
): Promise<void> {
  try {
    const ossClient = await getOSSClient(request);
    let client: GraphQLClient;
    if (ossClient) {
      client = ossClient;
    } else {
      const { token, extraHeaders } = getAuthToken();
      client = new GraphQLClient(request, token, extraHeaders);
    }

    const { data: meData } = await client.query<{
      me: { myWorkspaceId: string };
    }>(GET_ME);
    const workspaceId = meData.me.myWorkspaceId;

    // Collect active e2e projects
    const { data: activeData } = await client.query<{
      projects: {
        nodes: { id: string; name: string; updatedAt?: string }[];
      };
    }>(GET_PROJECTS, {
      workspaceId,
      pagination: { first: 500 },
      keyword: E2E_PREFIX
    });
    const activeProjects = activeData.projects.nodes.filter(
      (p) => p.name.startsWith(E2E_PREFIX) && isStale(p.updatedAt)
    );

    // Collect soft-deleted e2e projects from recycle bin
    const FETCH_DELETED_E2E = `
      query($workspaceId: ID!, $pagination: Pagination) {
        deletedProjects(workspaceId: $workspaceId, pagination: $pagination) {
          totalCount
          pageInfo { hasNextPage endCursor }
          nodes { id name updatedAt }
        }
      }
    `;
    type E2EDeletedPage = {
      deletedProjects: {
        totalCount: number;
        nodes: { id: string; name: string; updatedAt?: string }[];
        pageInfo: { hasNextPage: boolean; endCursor: string | null };
      };
    };
    const emptyE2EPage: E2EDeletedPage = {
      deletedProjects: {
        totalCount: 0,
        nodes: [],
        pageInfo: { hasNextPage: false, endCursor: null }
      }
    };

    const deletedE2eProjects: { id: string; name: string }[] = [];
    let cursor: string | null = null;
    let hasMore = true;
    while (hasMore) {
      const result = await client
        .query<E2EDeletedPage>(FETCH_DELETED_E2E, {
          workspaceId,
          pagination: { first: 1, ...(cursor ? { after: cursor } : {}) }
        })
        .catch(() => ({ data: emptyE2EPage }));
      const data: E2EDeletedPage = result.data;
      const matched = data.deletedProjects.nodes.filter(
        (p) => p.name.startsWith(E2E_PREFIX) && isStale(p.updatedAt)
      );
      deletedE2eProjects.push(...matched);
      hasMore = data.deletedProjects.pageInfo?.hasNextPage ?? false;
      cursor = data.deletedProjects.pageInfo?.endCursor ?? null;
      if (!hasMore || !cursor) break;
    }

    const all = [...activeProjects, ...deletedE2eProjects];
    console.log(
      `[e2e-cleanup] Found ${activeProjects.length} active and ${deletedE2eProjects.length} deleted stale e2e project(s).`
    );

    if (all.length === 0) return;

    let deleted = 0;
    for (const project of all) {
      await client
        .mutate(UPDATE_PROJECT, {
          input: { projectId: project.id, deleted: true }
        })
        .catch(() => {});
      await client
        .mutate(DELETE_PROJECT, { input: { projectId: project.id } })
        .then(() => {
          deleted++;
        })
        .catch((err) =>
          console.warn(`[e2e-cleanup] Failed to delete "${project.name}":`, err)
        );
    }

    console.log(
      `[e2e-cleanup] Deleted ${deleted}/${all.length} stale e2e project(s).`
    );
  } catch (err) {
    console.warn("[e2e-cleanup] Cleanup failed (non-fatal):", err);
  }
}

// ─── OSS cleanup ──────────────────────────────────────────────────────────────

function getBrowserEnvToken(sp: string): { token: string } | null {
  try {
    const state = JSON.parse(fs.readFileSync(sp, "utf-8"));
    for (const origin of state.origins ?? []) {
      for (const item of origin.localStorage ?? []) {
        if (!item.name.startsWith("@@auth0spajs@@") || !item.value) continue;
        const parsed = JSON.parse(item.value);
        const token = parsed?.body?.access_token;
        if (token) return { token };
      }
    }
  } catch (err) {
    console.warn("[oss-cleanup] Failed to read browser token from storage state:", err);
  }
  return null;
}

/**
 * Returns a GraphQLClient pointing to the API the web under test actually uses
 * (e.g. the OSS API behind a Cloud Run PR preview or a local dev server) when
 * it differs from REEARTH_E2E_API_URL, otherwise returns null (caller uses dev client).
 */
export async function getOSSClient(
  request: APIRequestContext
): Promise<GraphQLClient | null> {
  const baseUrl = (process.env.REEARTH_WEB_E2E_BASEURL ?? "").replace(
    /\/$/,
    ""
  );
  if (!baseUrl) return null;

  const browserEnv = getBrowserEnvToken(storagePath);
  if (!browserEnv) return null;

  try {
    const configRes = await request.get(`${baseUrl}/reearth_config.json`);
    const config = await configRes.json();
    const apiUrl = config?.api?.replace(/\/$/, "");
    if (!apiUrl) return null;
    const e2eApiUrl = process.env.REEARTH_E2E_API_URL?.replace(/\/$/, "");
    if (e2eApiUrl && apiUrl === `${e2eApiUrl}/api`) return null;
    return new GraphQLClient(
      request,
      browserEnv.token,
      {},
      `${apiUrl}/graphql`
    );
  } catch {
    return null;
  }
}
