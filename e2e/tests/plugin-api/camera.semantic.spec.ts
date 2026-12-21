/**
 * Camera Plugin API — Semantic E2E tests (webkit)
 *
 * Verifies the full plugin call chain:
 *   plugin iframe button click
 *   → parent.postMessage
 *   → reearth.extension.on("message")
 *   → reearth.camera.setView / flyTo
 *   → Cesium engine
 *   → getGlobeIntersection() (primary pass condition)
 *
 * These tests do NOT do pixel comparison (that is camera.visual.spec.ts).
 * They confirm the camera API renders the globe at the expected location.
 *
 * Prerequisite: plugin-api-setup project must have run (uploads zip, installs
 * widget, writes .auth/plugin-project.json). Triggered automatically via:
 *   npx playwright test --project=plugin-api
 */

import { CameraAssertions } from "@pages/cameraAssertions";
import { CesiumViewerPage } from "@pages/cesiumViewerPage";
import {
  PluginFixturePage,
  ProjectIds
} from "@pages/pluginFixturePage";
import { test, expect, BrowserContext, Page } from "@playwright/test";
import { createIAPContext } from "@utils/iap-auth";

import { STORAGE_STATE } from "@/global-setup";

const REEARTH_E2E_EMAIL = process.env.REEARTH_E2E_EMAIL;
const REEARTH_E2E_PASSWORD = process.env.REEARTH_E2E_PASSWORD;
const REEARTH_WEB_E2E_BASEURL = process.env.REEARTH_WEB_E2E_BASEURL;

if (!REEARTH_E2E_EMAIL || !REEARTH_E2E_PASSWORD || !REEARTH_WEB_E2E_BASEURL) {
  throw new Error("Missing required env variables for camera.semantic.spec.ts");
}

test.describe.configure({ mode: "serial" });

test.describe("Camera Plugin API — semantic (webkit)", () => {
  let context: BrowserContext;
  let page: Page;
  let pluginFixture: PluginFixturePage;
  let cesiumViewer: CesiumViewerPage;
  let cameraAssertions: CameraAssertions;
  let ids: ProjectIds;

  type OpReply = { value?: unknown; error?: string };
  type PluginPosition = {
    lat: number;
    lng: number;
    height: number;
    heading: number;
    pitch: number;
    roll: number;
  };

  // Sends one camera call to the plugin and waits for its reply.
  let opId = 0;
  const callCamera = async (op: string, ...args: unknown[]) => {
    const reply = await pluginFixture.iframe.locator("body").evaluate(
      (_body, msg) =>
        new Promise<OpReply>((resolve) => {
          const onMessage = (e: MessageEvent) => {
            if (e.data?.action === "camera-op-result" && e.data.id === msg.id) {
              window.removeEventListener("message", onMessage);
              resolve({ value: e.data.value, error: e.data.error });
            }
          };
          window.addEventListener("message", onMessage);
          parent.postMessage({ action: "camera-op", ...msg }, "*");
        }),
      { id: ++opId, op, args }
    );
    expect(reply.error, `${op} failed`).toBeUndefined();
    return reply.value;
  };

  const TOKYO_VIEW = {
    lat: 35.681,
    lng: 139.767,
    height: 10000,
    heading: 0,
    pitch: -Math.PI / 2,
    roll: 0
  };
  const NO_ANIMATION = { withoutAnimation: true };

  const hostPosition = async () =>
    (await cameraAssertions.getPosition()) as PluginPosition;

  test.beforeAll(async ({ browser }) => {
    context = await createIAPContext(browser, REEARTH_WEB_E2E_BASEURL ?? "", {
      storageState: STORAGE_STATE
    });
    page = await context.newPage();

    // No GraphQL client needed — widget is already installed by plugin-api-setup
    pluginFixture = new PluginFixturePage(page);
    cesiumViewer = new CesiumViewerPage(page);
    cameraAssertions = new CameraAssertions(page);

    ids = PluginFixturePage.readSharedState();

    await pluginFixture.navigateToEditor(ids.sceneId);
    await cesiumViewer.waitForGlobeReady();
    await pluginFixture.waitForIframeReady("Set Tokyo");
    await cameraAssertions.resetToBaseline();
  });

  test.afterAll(async () => {
    await context.close().catch(() => {});
    // Shared project is deleted by plugin-api-teardown — nothing to clean up here.
  });

  test.beforeEach(async () => {
    await cameraAssertions.resetToBaseline();
  });

  test.afterEach(async () => {
    await callCamera("unsubscribe");
    await callCamera("clear-events");
  });

  test("plugin widget iframe is mounted and buttons are reachable", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-CAM-000"
    });

    await expect(
      pluginFixture.iframe.getByRole("button", { name: "Set Tokyo" })
    ).toBeVisible();
    await expect(
      pluginFixture.iframe.getByRole("button", { name: "Fly Sydney" })
    ).toBeVisible();
    await expect(
      pluginFixture.iframe.getByRole("button", { name: "Zoom In" })
    ).toBeVisible();
  });

  test("plugin setView moves the camera to Tokyo", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-CAM-001"
    });

    await pluginFixture.triggerSetTokyo();
    await page.waitForTimeout(800);

    await cameraAssertions.expectViewCenterNear(35.681, 139.767, 2);
  });

  test("plugin flyTo arrives at Sydney after animation", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-CAM-002"
    });

    await pluginFixture.triggerFlyToSydney();

    await cameraAssertions.waitUntilNear(
      -33.87,
      151.21,
      2,
      process.env.CI ? 45_000 : 15_000
    );

    await cameraAssertions.expectViewCenterNear(-33.87, 151.21, 2);
  });
  test("the plugin reads the camera position, fov, aspect ratio and viewport", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-CAM-003"
    });

    await callCamera("setView", TOKYO_VIEW);

    await expect
      .poll(async () => ((await callCamera("position")) as PluginPosition).lat)
      .toBeCloseTo(35.681, 3);
    const position = (await callCamera("position")) as PluginPosition;
    expect(position.lng).toBeCloseTo(139.767, 3);
    expect(position.height).toBeCloseTo(10000, -1);
    expect(await callCamera("fov")).toBeGreaterThan(0);
    expect(await callCamera("aspectRatio")).toBeGreaterThan(0);
    const viewport = (await callCamera("viewport")) as {
      west: number;
      south: number;
      east: number;
      north: number;
    };
    expect(viewport.west).toBeLessThan(139.767);
    expect(viewport.east).toBeGreaterThan(139.767);
    expect(viewport.south).toBeLessThan(35.681);
    expect(viewport.north).toBeGreaterThan(35.681);
  });

  test("zoomIn lowers the camera and zoomOut raises it", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-CAM-004"
    });

    await callCamera("setView", TOKYO_VIEW);
    await expect.poll(async () => (await hostPosition()).height).toBeCloseTo(10000, -1);

    await callCamera("zoomIn", 2, NO_ANIMATION);
    await expect
      .poll(async () => (await hostPosition()).height)
      .toBeLessThan(9000);
    const zoomedIn = (await hostPosition()).height;

    await callCamera("zoomOut", 2, NO_ANIMATION);
    await expect
      .poll(async () => (await hostPosition()).height)
      .toBeGreaterThan(zoomedIn);
  });

  test("lookAt points the camera at the destination", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-CAM-005"
    });

    // The camera stands south of the point (pitch -45°) and looks at it.
    await callCamera(
      "lookAt",
      {
        lat: -33.87,
        lng: 151.21,
        height: 0,
        heading: 0,
        pitch: -Math.PI / 4,
        range: 20000
      },
      { duration: 0 }
    );

    await cameraAssertions.waitUntilNear(-33.87, 151.21, 2);
    await cameraAssertions.expectViewCenterNear(-33.87, 151.21, 0.1);
    expect((await hostPosition()).pitch).toBeCloseTo(-Math.PI / 4, 1);
  });

  test("flyToBoundingBox shows the whole box", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-CAM-006"
    });

    // A box around Sydney.
    const box = { west: 150.9, south: -34.0, east: 151.4, north: -33.7 };
    await callCamera("flyToBoundingBox", box, { duration: 0 });

    await cameraAssertions.waitUntilNear(-33.85, 151.15, 1);
    // The camera is still settling for a moment, so wait until the view covers
    // the box.
    await expect
      .poll(async () => {
        const viewport = (await callCamera("viewport")) as typeof box;
        return (
          viewport.west <= box.west &&
          viewport.east >= box.east &&
          viewport.south <= box.south &&
          viewport.north >= box.north
        );
      })
      .toBe(true);
  });

  test("move up raises the camera", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-CAM-007"
    });

    await callCamera("setView", TOKYO_VIEW);
    await expect.poll(async () => (await hostPosition()).height).toBeCloseTo(10000, -1);

    await callCamera("move", "up", 1000);

    await expect
      .poll(async () => (await hostPosition()).height)
      .toBeGreaterThan(10500);
  });

  test("rotateRight changes the heading", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-CAM-008"
    });

    // The heading is an angle: north can be 0 or 2π, so compare with sin.
    const headingOffset = async () => Math.sin((await hostPosition()).heading);

    await callCamera("setView", TOKYO_VIEW);
    await expect.poll(headingOffset).toBeCloseTo(0, 3);

    await callCamera("rotateRight", 0.5);

    await expect.poll(async () => Math.abs(await headingOffset())).toBeGreaterThan(0.1);
  });

  test("getGlobeIntersection returns the point the camera looks at", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-CAM-009"
    });

    await callCamera("setView", TOKYO_VIEW);
    await expect
      .poll(async () => (await callCamera("getGlobeIntersection", {})) as {
        center?: { lat: number; lng: number };
      } | null)
      .toMatchObject({ center: { lat: expect.any(Number), lng: expect.any(Number) } });

    const result = (await callCamera("getGlobeIntersection", {
      calcViewSize: true
    })) as { center: { lat: number; lng: number }; viewSize: number };
    expect(Math.abs(result.center.lat - 35.681)).toBeLessThan(0.1);
    expect(Math.abs(result.center.lng - 139.767)).toBeLessThan(0.1);
    expect(result.viewSize).toBeGreaterThan(0);
  });

  test("camera.on move is called when the camera flies", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-CAM-010"
    });

    await callCamera("subscribe");
    await callCamera("clear-events");
    await callCamera(
      "flyTo",
      { lat: 36.0, lng: 140.0, height: 10000, heading: 0, pitch: -Math.PI / 2 },
      { duration: 1 }
    );

    // Wait for the flight to end through the host, then read what the plugin
    // got. Asking the plugin for its events during the flight returns nothing.
    await cameraAssertions.waitUntilNear(36.0, 140.0, 0.5);
    const events = (await callCamera("events")) as PluginPosition[];
    expect(events.length).toBeGreaterThan(0);
    expect(events[events.length - 1].lat).toBeCloseTo(36.0, 0);
  });

  test("camera.off stops the move event", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-CAM-011"
    });

    await callCamera("subscribe");
    await callCamera("unsubscribe");
    await callCamera("clear-events");
    await callCamera(
      "flyTo",
      { lat: 36.0, lng: 140.0, height: 10000, heading: 0, pitch: -Math.PI / 2 },
      { duration: 1 }
    );
    await cameraAssertions.waitUntilNear(36.0, 140.0, 0.1);

    expect((await callCamera("events")) as PluginPosition[]).toHaveLength(0);
  });
});
