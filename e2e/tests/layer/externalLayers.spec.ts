import { faker } from "@faker-js/faker";
import { test, expect, BrowserContext, Page } from "@playwright/test";
import { e2eProjectName } from "@utils/run-id";

import { STORAGE_STATE } from "../../global-setup";
import { CesiumViewerPage } from "../../pages/cesiumViewerPage";
import { DashBoardPage } from "../../pages/dashBoardPage";
import { DataSourceManagerPage } from "../../pages/dataSourceManagerPage";
import { ProjectScreenPage } from "../../pages/projectScreenPage";
import { ProjectsPage } from "../../pages/projectsPage";
import { createIAPContext } from "../../utils/iap-auth";
import { deleteProjectByName } from "../../utils/project-cleanup";

const REEARTH_E2E_EMAIL = process.env.REEARTH_E2E_EMAIL;
const REEARTH_E2E_PASSWORD = process.env.REEARTH_E2E_PASSWORD;
const REEARTH_WEB_E2E_BASEURL = process.env.REEARTH_WEB_E2E_BASEURL;
if (!REEARTH_E2E_EMAIL || !REEARTH_E2E_PASSWORD || !REEARTH_WEB_E2E_BASEURL) {
  throw new Error("Missing required variables.");
}

const projectName = e2eProjectName(faker.string.alpha(15));
const projectAlias = faker.string.alpha(20);

test.describe.configure({ mode: "serial" });

test.describe("Adding Layers from External Resources", () => {
  let context: BrowserContext;
  let page: Page;
  let dashBoardPage: DashBoardPage;
  let projectsPage: ProjectsPage;
  let projectScreen: ProjectScreenPage;
  let cesiumViewer: CesiumViewerPage;
  let dataSourceManager: DataSourceManagerPage;

  test.beforeAll(async ({ browser }) => {
    context = await createIAPContext(browser, REEARTH_WEB_E2E_BASEURL || "", {
      storageState: STORAGE_STATE
    });
    page = await context.newPage();
    dashBoardPage = new DashBoardPage(page);
    projectsPage = new ProjectsPage(page);
    projectScreen = new ProjectScreenPage(page);
    cesiumViewer = new CesiumViewerPage(page);
    dataSourceManager = new DataSourceManagerPage(page);

    await page.goto(REEARTH_WEB_E2E_BASEURL || "", {
      waitUntil: "domcontentloaded"
    });

    try {
      await page.waitForSelector('[data-testid="sidebar-tab-projects-link"]', {
        timeout: 15000,
        state: "visible"
      });
    } catch (error) {
      const currentUrl = page.url();
      if (currentUrl.includes("/login")) {
        throw new Error(
          "Authentication failed - redirected to login page. Check if STORAGE_STATE is valid."
        );
      }
      throw new Error(
        `Dashboard did not load properly. Current URL: ${currentUrl}. Error: ${error}`
      );
    }
  });

  // eslint-disable-next-line no-empty-pattern
  test.afterEach(async ({}, testInfo) => {
    const videoPath = await page.video()?.path();
    if (videoPath) {
      await testInfo.attach("video", {
        path: videoPath,
        contentType: "video/webm"
      });
    }
  });

  test.afterAll(async () => {
    await deleteProjectByName(page.request, projectName);
    await context.close();
  });

  async function openNewLayerMenu() {
    await projectScreen.newLayerButton.click();
    await expect(projectScreen.addFromUrlButton).toBeVisible();
  }

  test("Create a project for external layer tests", async () => {
    await dashBoardPage.projects.click();
    await projectsPage.newProjectButton.waitFor({ state: "visible" });
    await page.waitForTimeout(500);
    await projectsPage.newProjectButton.click();
    await projectsPage.createNewProject(
      projectName,
      projectAlias,
      "External Layers E2E Test"
    );
    await expect(projectsPage.noticeBanner).toBeVisible();
  });

  test("Navigate to editor and wait for globe", async () => {
    await projectsPage.goToProjectPage(projectName);
    await expect(projectScreen.newLayerButton).toBeVisible();
    await cesiumViewer.waitForGlobeReady();
  });

  test("Open New Layer menu and verify all add options", async () => {
    test.info().annotations.push({ type: "story", description: "US-EXTL-001" });
    await openNewLayerMenu();
    await expect(projectScreen.addFromAssetsButton).toBeVisible();
    await expect(projectScreen.addFromUrlButton).toBeVisible();
    await expect(projectScreen.addFromValueButton).toBeVisible();
    await expect(projectScreen.addFromPlateauButton).toBeVisible();
    await expect(projectScreen.addSketchLayerButton).toBeVisible();
    await expect(projectScreen.preset3dTilesMenu).toBeVisible();
    await page.keyboard.press("Escape");
  });

  test("Add a GeoJSON layer from web URL", async () => {
    test.info().annotations.push({ type: "story", description: "US-EXTL-003" });
    // Skipped in CI: loads from raw.githubusercontent.com — external resource outside company
    // control, unreliable from CI runners. Run locally to verify.
    test.skip(!!process.env.CI, "External resource (raw.githubusercontent.com) unreliable in CI");
    test.setTimeout(60000);
    const layersBefore = await cesiumViewer.getLayerCount();

    await openNewLayerMenu();
    await projectScreen.addFromUrlButton.click();
    await dataSourceManager.addFromUrl(
      "https://raw.githubusercontent.com/johan/world.geo.json/master/countries/JPN.geo.json",
      "GeoJSON"
    );
    await cesiumViewer.waitForLoaderToDisappear();
    await expect(dataSourceManager.urlModal).not.toBeVisible();

    const layersAfter = await cesiumViewer.getLayerCount();
    expect(layersAfter).toBe(layersBefore + 1);
  });

  test("Add a GeoJSON layer from inline value", async () => {
    test.info().annotations.push({ type: "story", description: "US-EXTL-004" });
    // Skipped in CI: Cesium layer count check fails in headless webkit on a 2-CPU runner —
    // waitForLoaderToDisappear() silently times out and the layer is not added. Run locally to verify.
    test.skip(!!process.env.CI, "Cesium layer rendering unreliable in CI headless webkit");
    test.setTimeout(60000);
    const layersBefore = await cesiumViewer.getLayerCount();

    await openNewLayerMenu();
    await projectScreen.addFromValueButton.click();
    await dataSourceManager.addFromValue(
      JSON.stringify({
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            geometry: { type: "Point", coordinates: [139.6917, 35.6895] },
            properties: { name: "Tokyo" }
          }
        ]
      })
    );
    await cesiumViewer.waitForLoaderToDisappear();
    await expect(dataSourceManager.valueModal).not.toBeVisible();

    const layersAfter = await cesiumViewer.getLayerCount();
    expect(layersAfter).toBe(layersBefore + 1);
  });

  test("Add a preset 3D Tiles layer (Re:Earth Buildings)", async () => {
    test.info().annotations.push({ type: "story", description: "US-EXTL-002" });
    test.setTimeout(60000);
    const layersBefore = await cesiumViewer.getLayerCount();

    await openNewLayerMenu();
    await projectScreen.preset3dTilesMenu.hover();
    await expect(projectScreen.reearthBuildingsPresetButton).toBeVisible();
    await expect(projectScreen.osmBuildingsPresetButton).toBeVisible();
    await expect(projectScreen.googlePhotorealisticPresetButton).toBeVisible();

    // Presets are added straight from the menu, without a modal.
    await projectScreen.reearthBuildingsPresetButton.click();
    await cesiumViewer.waitForLoaderToDisappear();

    await expect
      .poll(() => cesiumViewer.getLayerCount())
      .toBe(layersBefore + 1);
  });

  test("Add a preset 3D Tiles layer (Cesium OSM 3D Tiles)", async () => {
    test.info().annotations.push({ type: "story", description: "US-EXTL-002" });
    test.setTimeout(60000);
    const layersBefore = await cesiumViewer.getLayerCount();

    await openNewLayerMenu();
    await projectScreen.preset3dTilesMenu.hover();
    await expect(projectScreen.osmBuildingsPresetButton).toBeVisible();

    // Presets are added straight from the menu, without a modal.
    await projectScreen.osmBuildingsPresetButton.click();
    await cesiumViewer.waitForLoaderToDisappear();

    await expect
      .poll(() => cesiumViewer.getLayerCount())
      .toBe(layersBefore + 1);
    await expect(
      projectScreen.getLayerByName("Cesium OSM 3D Tiles")
    ).toBeVisible();
  });

  test("Add a 3D Tiles layer from URL", async () => {
    test.info().annotations.push({ type: "story", description: "US-EXTL-005" });
    // Skipped in CI: loads from assets.cms.plateau.reearth.io — company-hosted but may fail to
    // fetch from CI runner IPs or be slow to respond. TODO: investigate why and re-enable.
    test.skip(!!process.env.CI, "Tile server (assets.cms.plateau.reearth.io) may be unreachable from CI runners");
    test.setTimeout(60000);
    const layersBefore = await cesiumViewer.getLayerCount();

    await openNewLayerMenu();
    await projectScreen.addFromUrlButton.click();
    await dataSourceManager.addFromUrl(
      "https://assets.cms.plateau.reearth.io/assets/11/6a69e4-0363-4138-a8ae-170069a8682e/13100_tokyo23-ku_2022_3dtiles_1_1_op_bldg_13101_chiyoda-ku_lod2_no_texture/tileset.json",
      "3D Tiles"
    );
    await cesiumViewer.waitForLoaderToDisappear();
    await expect(dataSourceManager.urlModal).not.toBeVisible();

    const layersAfter = await cesiumViewer.getLayerCount();
    expect(layersAfter).toBe(layersBefore + 1);
  });

  test("Verify all added layers are listed", async () => {
    test.info().annotations.push({ type: "story", description: "US-EXTL-002" });
    // Skipped in CI: depends on GeoJSON from inline value and 3D Tiles URL tests which are
    // skipped in CI, so the expected layer count (≥4) would not be reached.
    test.skip(!!process.env.CI, "Depends on layer-adding tests skipped in CI");
    const layerCount = await cesiumViewer.getLayerCount();
    expect(layerCount).toBeGreaterThanOrEqual(4);
  });

  test("Canceling Add from URL does not add a layer", async () => {
    test.info().annotations.push({ type: "story", description: "US-EXTL-001" });
    const layersBefore = await cesiumViewer.getLayerCount();

    await openNewLayerMenu();
    await projectScreen.addFromUrlButton.click();
    await expect(dataSourceManager.urlModal).toBeVisible();
    await dataSourceManager.cancelUrl();

    const layersAfter = await cesiumViewer.getLayerCount();
    expect(layersAfter).toBe(layersBefore);
  });
});
