/**
 * Every run of the e2e suite shares one account and workspace with all other
 * runs (CI jobs of other PRs, local runs). Projects are therefore named with a
 * per-run id so a run can clean up its own projects without touching the ones
 * other runs are still using.
 *
 * The id lives in an environment variable so that the config, the global
 * setup/teardown and the test workers (which Playwright starts from the same
 * process) all see the same value.
 */
export const E2E_PREFIX = "e2e-";

// Projects older than this are leftovers of a run that did not clean up.
export const STALE_AFTER_MS = 3 * 60 * 60 * 1000;

const ENV_KEY = "E2E_RUN_ID";

if (!process.env[ENV_KEY]) {
  process.env[ENV_KEY] = Math.random().toString(36).slice(2, 8);
}

// "-" ends the id in project names. Without this, the prefix of run "a" would
// also match the projects of run "a-b".
if (!/^[A-Za-z0-9_]+$/.test(process.env[ENV_KEY] as string)) {
  throw new Error(`${ENV_KEY} may only contain letters, digits and "_".`);
}

export const E2E_RUN_ID = process.env[ENV_KEY] as string;

/** Prefix shared by every project created by this run. */
export const RUN_PROJECT_PREFIX = `${E2E_PREFIX}${E2E_RUN_ID}-`;

/** Builds a project name that belongs to this run. */
export const e2eProjectName = (suffix: string): string =>
  `${RUN_PROJECT_PREFIX}${suffix}`;

/** True when `updatedAt` is old enough for the project to be a leftover. */
export const isStale = (updatedAt: string | undefined | null): boolean => {
  if (!updatedAt) return false;
  const time = Date.parse(updatedAt);
  return Number.isFinite(time) && Date.now() - time > STALE_AFTER_MS;
};
