import fs from "fs";
import path from "path";

import { FullConfig, request } from "@playwright/test";

import { GraphQLClient } from "./api/graphql/client";
import { DELETE_PROJECT, UPDATE_PROJECT } from "./api/graphql/mutations";
import {
  GET_ME,
  GET_PROJECTS,
  GET_DELETED_PROJECTS
} from "./api/graphql/queries";
import { getOSSClient } from "./utils/project-cleanup";
import { RUN_PROJECT_PREFIX } from "./utils/run-id";

// Only this run's projects. The workspace is shared with other runs that may
// still be using theirs; leftovers of dead runs are removed by global setup.
const E2E_PROJECT_PREFIX = RUN_PROJECT_PREFIX;

const apiTokenPath = path.join(__dirname, ".auth/api-token.json");
const storagePath = path.join(__dirname, ".auth/user.json");

function loadAuthToken(): {
  token: string;
  extraHeaders: Record<string, string>;
} | null {
  if (fs.existsSync(apiTokenPath)) {
    try {
      return JSON.parse(fs.readFileSync(apiTokenPath, "utf-8"));
    } catch {
      // malformed
    }
  }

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
      // malformed
    }
  }

  return null;
}

type Project = { id: string; name: string };

// Deletes this run's projects (active and in the recycle bin) on one backend.
async function cleanupRunProjects(client: GraphQLClient, label: string) {
  const { data: meData } = await client.query<{
    me: { myWorkspaceId: string };
  }>(GET_ME);
  const workspaceId = meData.me.myWorkspaceId;

  // Collect active e2e projects
  const { data: activeData } = await client.query<{
    projects: { nodes: Project[] };
  }>(GET_PROJECTS, {
    workspaceId,
    pagination: { first: 500 },
    keyword: E2E_PROJECT_PREFIX
  });

  const activeProjects = activeData.projects.nodes.filter((p) =>
    p.name.startsWith(E2E_PROJECT_PREFIX)
  );

  // Collect soft-deleted e2e projects (recycle bin), paginating through all pages.
  // If a page fails, keep what was collected and still delete the active projects.
  const deletedProjects: Project[] = [];
  let cursor: string | null = null;
  try {
    do {
      const res: {
        data: {
          deletedProjects: {
            pageInfo: { hasNextPage: boolean; endCursor: string | null };
            nodes: Project[];
          };
        };
      } = await client.query(GET_DELETED_PROJECTS, {
        workspaceId,
        pagination: { first: 100, ...(cursor ? { after: cursor } : {}) }
      });
      deletedProjects.push(
        ...res.data.deletedProjects.nodes.filter((p) =>
          p.name.startsWith(E2E_PROJECT_PREFIX)
        )
      );
      cursor = res.data.deletedProjects.pageInfo.hasNextPage
        ? res.data.deletedProjects.pageInfo.endCursor
        : null;
    } while (cursor);
  } catch (err) {
    console.warn(
      `[teardown] (${label}) Could not read the recycle bin (non-fatal):`,
      err
    );
  }

  const all = [...activeProjects, ...deletedProjects];

  if (all.length === 0) {
    console.log(`[teardown] (${label}) No leaked e2e projects found.`);
    return;
  }

  console.log(
    `[teardown] (${label}) Cleaning up ${all.length} leaked e2e project(s)…`
  );

  for (const project of all) {
    await client
      .mutate(UPDATE_PROJECT, {
        input: { projectId: project.id, deleted: true }
      })
      .catch(() => {});
    await client
      .mutate(DELETE_PROJECT, { input: { projectId: project.id } })
      .catch((err) => {
        console.warn(
          `[teardown] Could not delete "${project.name}" (${project.id}):`,
          err
        );
      });
  }

  console.log(`[teardown] (${label}) e2e project cleanup complete.`);
}

async function globalTeardown(_config: FullConfig) {
  const auth = loadAuthToken();
  if (!auth) {
    console.log(
      "[teardown] No auth token found — skipping e2e project cleanup."
    );
    return;
  }

  const ctx = await request.newContext().catch((err) => {
    console.warn(
      "[teardown] Could not create request context (non-fatal):",
      err
    );
    return null;
  });
  if (!ctx) return;
  try {
    // The web under test may use a different API than REEARTH_E2E_API_URL (e.g.
    // the OSS API behind a PR preview). UI tests create projects on the web's
    // API and API tests on the configured one, so clean both when they differ.
    const clients: { label: string; client: GraphQLClient }[] = [];
    const webClient = await getOSSClient(ctx);
    if (webClient) clients.push({ label: "web API", client: webClient });
    clients.push({
      label: "configured API",
      client: new GraphQLClient(ctx, auth.token, auth.extraHeaders)
    });

    for (const { label, client } of clients) {
      // One backend failing must not skip the other one.
      await cleanupRunProjects(client, label).catch((err) => {
        console.warn(`[teardown] (${label}) Cleanup error (non-fatal):`, err);
      });
    }
  } catch (err) {
    // Best-effort: never let teardown failures mask a green suite
    console.warn("[teardown] Cleanup error (non-fatal):", err);
  } finally {
    await ctx.dispose();
  }
}

export default globalTeardown;
