/**
 * Viewer Plugin API — Semantic E2E tests (webkit)
 *
 * Verifies the full plugin call chain:
 *   plugin iframe button click
 *   → parent.postMessage
 *   → reearth.extension.on("message")
 *   → reearth.viewer.interactionMode.override
 *   → window.reearth.viewer getters (primary pass condition)
 *
 * It also reads the values the Viewer exposes without a plugin call
 * (env, viewport, tools), as the host page sees them.
 *
 * Prerequisite: plugin-api-setup project must have run (uploads zip, installs
 * widget, writes .auth/plugin-project.json). Triggered automatically via:
 *   npx playwright test --project=plugin-api
 */

import { CesiumViewerPage } from "@pages/cesiumViewerPage";
import { PluginFixturePage, ProjectIds } from "@pages/pluginFixturePage";
import { test, expect, BrowserContext, Page } from "@playwright/test";
import { createIAPContext } from "@utils/iap-auth";

import { STORAGE_STATE } from "@/global-setup";

const REEARTH_E2E_EMAIL = process.env.REEARTH_E2E_EMAIL;
const REEARTH_E2E_PASSWORD = process.env.REEARTH_E2E_PASSWORD;
const REEARTH_WEB_E2E_BASEURL = process.env.REEARTH_WEB_E2E_BASEURL;

if (!REEARTH_E2E_EMAIL || !REEARTH_E2E_PASSWORD || !REEARTH_WEB_E2E_BASEURL) {
  throw new Error("Missing required env variables for viewer.semantic.spec.ts");
}

type ViewerWindow = {
  reearth?: {
    viewer?: {
      env?: { inEditor?: boolean; isBuilt?: boolean };
      viewport?: { width?: number; height?: number; isMobile?: boolean };
      interactionMode?: { mode?: string };
      tools?: {
        cartographicToCartesian?: (
          lng: number,
          lat: number,
          height: number
        ) => [number, number, number] | undefined;
      };
    };
  };
};

test.describe.configure({ mode: "serial" });

test.describe("Viewer Plugin API — semantic (webkit)", () => {
  let context: BrowserContext | undefined;
  let page: Page;
  let pluginFixture: PluginFixturePage;
  let cesiumViewer: CesiumViewerPage;
  let ids: ProjectIds;

  const clickButton = (name: string) =>
    pluginFixture.iframe.getByRole("button", { name }).click();

  type OpReply = { value?: unknown; error?: string };
  type PluginEvent = { type: string; arg: unknown };

  // Sends one viewer call to the plugin and waits for its reply.
  let opId = 0;
  const callViewer = async (op: string, ...args: unknown[]) => {
    const reply = await pluginFixture.iframe.locator("body").evaluate(
      (_body, msg) =>
        new Promise<OpReply>((resolve) => {
          const onMessage = (e: MessageEvent) => {
            if (e.data?.action === "viewer-op-result" && e.data.id === msg.id) {
              window.removeEventListener("message", onMessage);
              resolve({ value: e.data.value, error: e.data.error });
            }
          };
          window.addEventListener("message", onMessage);
          parent.postMessage({ action: "viewer-op", ...msg }, "*");
        }),
      { id: ++opId, op, args }
    );
    expect(reply.error, `${op} failed`).toBeUndefined();
    return reply.value;
  };
  // Calls reearth.viewer[path](...args) in the plugin, for example
  // "tools.getGlobeHeight".
  const viewerCall = (path: string, ...args: unknown[]) =>
    callViewer("call", path, ...args);
  const viewerGet = (path: string) => callViewer("get", path);
  const pluginEvents = async (type: string) =>
    ((await callViewer("events")) as PluginEvent[]).filter(
      (e) => e.type === type
    );

  const TOKYO = { lat: 35.681, lng: 139.767 };
  // Puts the camera straight above Tokyo, so the middle of the map is Tokyo.
  const lookAtTokyo = async () => {
    await page.evaluate(
      (view) =>
        (
          window as unknown as {
            reearth: { camera: { setView: (v: object) => void } };
          }
        ).reearth.camera.setView(view),
      { ...TOKYO, height: 10000, heading: 0, pitch: -Math.PI / 2, roll: 0 }
    );
    await expect
      .poll(async () =>
        page.evaluate(
          () =>
            (
              window as unknown as {
                reearth: { camera: { position?: { lat: number } } };
              }
            ).reearth.camera.position?.lat
        )
      )
      .toBeCloseTo(TOKYO.lat, 2);
  };

  // The middle of the map, in screen pixels of the viewer.
  const viewerCenter = async () => {
    const { width, height } = (await viewerGet("viewport")) as {
      width: number;
      height: number;
    };
    return { x: Math.round(width / 2), y: Math.round(height / 2) };
  };

  const readMode = () =>
    page.evaluate(
      () =>
        (window as unknown as ViewerWindow).reearth?.viewer?.interactionMode
          ?.mode
    );

  test.beforeAll(async ({ browser }) => {
    context = await createIAPContext(browser, REEARTH_WEB_E2E_BASEURL ?? "", {
      storageState: STORAGE_STATE
    });
    page = await context.newPage();

    // No GraphQL client needed — widget is already installed by plugin-api-setup
    pluginFixture = new PluginFixturePage(page);
    cesiumViewer = new CesiumViewerPage(page);

    ids = PluginFixturePage.readSharedState();

    await pluginFixture.navigateToEditor(ids.sceneId);
    await cesiumViewer.waitForGlobeReady();
    await pluginFixture.waitForIframeReady("Viewer Mode Move");
  });

  test.afterAll(async () => {
    // context is undefined when beforeAll failed before creating it
    await context?.close().catch(() => {});
    // Shared project is deleted by plugin-api-teardown — nothing to clean up here.
  });

  test.beforeEach(async () => {
    await clickButton("Viewer Mode Default");
    await expect.poll(readMode).toBe("default");
  });

  test.afterEach(async () => {
    // Unsubscribe and forget the events, so one test does not see the other's.
    for (const type of ["click", "resize"]) {
      await callViewer("unsubscribe", type);
    }
    await callViewer("clear-events");
  });

  test("plugin widget iframe is mounted and viewer buttons are reachable", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-VWR-000"
    });

    for (const name of ["Viewer Mode Move", "Viewer Mode Default"]) {
      await expect(
        pluginFixture.iframe.getByRole("button", { name })
      ).toBeVisible();
    }
  });

  test("env reports the Editor, not a published page", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-VWR-001"
    });

    const env = await page.evaluate(
      () => (window as unknown as ViewerWindow).reearth?.viewer?.env
    );

    expect(env?.inEditor).toBe(true);
    expect(env?.isBuilt).toBe(false);
  });

  test("viewport has a real size", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-VWR-002"
    });

    const viewport = await page.evaluate(
      () => (window as unknown as ViewerWindow).reearth?.viewer?.viewport
    );

    expect(viewport?.width).toBeGreaterThan(0);
    expect(viewport?.height).toBeGreaterThan(0);
    expect(viewport?.isMobile).toBe(false);
  });

  test("tools.cartographicToCartesian converts lng/lat/height to ECEF", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-VWR-003"
    });

    // (0°, 0°, 0 m) is on the equator at the WGS84 semi-major axis.
    await expect
      .poll(async () => {
        const p = await page.evaluate(() =>
          (
            window as unknown as ViewerWindow
          ).reearth?.viewer?.tools?.cartographicToCartesian?.(0, 0, 0)
        );
        return p?.[0];
      })
      .toBeCloseTo(6378137, 0);

    const p = await page.evaluate(() =>
      (
        window as unknown as ViewerWindow
      ).reearth?.viewer?.tools?.cartographicToCartesian?.(0, 0, 0)
    );
    expect(p?.[1]).toBeCloseTo(0, 0);
    expect(p?.[2]).toBeCloseTo(0, 0);
  });

  test("plugin interactionMode.override switches the mode", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-VWR-004"
    });

    await clickButton("Viewer Mode Move");
    await expect.poll(readMode).toBe("move");

    await clickButton("Viewer Mode Default");
    await expect.poll(readMode).toBe("default");
  });
  test("the plugin reads the viewport size and query", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-VWR-005"
    });

    const viewport = (await viewerGet("viewport")) as {
      width: number;
      height: number;
      isMobile: boolean;
      query: Record<string, string>;
    };

    expect(viewport.width).toBeGreaterThan(0);
    expect(viewport.height).toBeGreaterThan(0);
    expect(viewport.isMobile).toBe(false);
    expect(typeof viewport.query).toBe("object");
  });

  test("capture returns an image data URL of the map", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-VWR-006"
    });

    expect(await viewerCall("capture")).toMatch(/^data:image\/png;base64,/);
    expect(await viewerCall("capture", "image/jpeg", 0.5)).toMatch(
      /^data:image\/jpeg;base64,/
    );
  });

  test("overrideProperty changes the viewer property the plugin reads", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-VWR-007"
    });

    const readBaseColor = async () =>
      (
        (await viewerGet("property")) as {
          globe?: { baseColor?: string };
        } | null
      )?.globe?.baseColor;

    expect(await viewerGet("property")).not.toBeUndefined();
    const original = await readBaseColor();

    try {
      await viewerCall("overrideProperty", {
        globe: { baseColor: "#ff0000" }
      });

      await expect.poll(readBaseColor).toBe("#ff0000");
    } finally {
      // Put the color back, so the next tests do not run with a red globe.
      await viewerCall("overrideProperty", {
        globe: { baseColor: original }
      });
    }
    await expect.poll(readBaseColor).toBe(original);
  });

  test("tools.getLocationFromScreenCoordinate returns the place under the middle of the map", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-VWR-008"
    });

    await lookAtTokyo();
    const { x, y } = await viewerCenter();

    await expect
      .poll(
        async () =>
          (await viewerCall("tools.getLocationFromScreenCoordinate", x, y)) as {
            lat: number;
            lng: number;
          } | null
      )
      .not.toBeNull();
    const location = (await viewerCall(
      "tools.getLocationFromScreenCoordinate",
      x,
      y
    )) as { lat: number; lng: number };
    expect(Math.abs(location.lat - TOKYO.lat)).toBeLessThan(0.05);
    expect(Math.abs(location.lng - TOKYO.lng)).toBeLessThan(0.05);
  });

  test("tools.getScreenCoordinateFromPosition returns the middle of the map for Tokyo", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-VWR-009"
    });

    await lookAtTokyo();
    const position = await viewerCall(
      "tools.cartographicToCartesian",
      TOKYO.lng,
      TOKYO.lat,
      0
    );
    const { x, y } = await viewerCenter();

    await expect
      .poll(async () => {
        const screen = (await viewerCall(
          "tools.getScreenCoordinateFromPosition",
          position
        )) as [number, number] | null;
        return screen
          ? Math.hypot(screen[0] - x, screen[1] - y) < 10
          : false;
      })
      .toBe(true);
  });

  test("tools.cartesianToCartographic undoes cartographicToCartesian", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-VWR-010"
    });

    const cartesian = await viewerCall(
      "tools.cartographicToCartesian",
      TOKYO.lng,
      TOKYO.lat,
      123
    );
    const [lng, lat, height] = (await viewerCall(
      "tools.cartesianToCartographic",
      ...(cartesian as number[])
    )) as [number, number, number];

    expect(lng).toBeCloseTo(TOKYO.lng, 5);
    expect(lat).toBeCloseTo(TOKYO.lat, 5);
    expect(height).toBeCloseTo(123, 1);
  });

  test("tools.getGlobeHeight and getGlobeHeightByCamera return the ground height", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-VWR-011"
    });

    await lookAtTokyo();

    // The shared project has no terrain, so the ground is the ellipsoid.
    // Right after the camera moves the globe height is not settled yet (it can
    // read -12 m for a moment), so wait until it is near zero. The fixture turns
    // undefined into null and Math.abs(null) is 0, so only a number counts.
    const distanceFromZero = async (path: string, ...args: unknown[]) => {
      const value = await viewerCall(path, ...args);
      return typeof value === "number" ? Math.abs(value) : Infinity;
    };
    await expect
      .poll(() => distanceFromZero("tools.getGlobeHeightByCamera"))
      .toBeLessThan(1);
    await expect
      .poll(() =>
        distanceFromZero("tools.getGlobeHeight", TOKYO.lng, TOKYO.lat)
      )
      .toBeLessThan(1);
  });

  test("tools.isPositionVisibleOnGlobe is true near the camera and false on the far side", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-VWR-012"
    });

    await lookAtTokyo();
    const near = await viewerCall(
      "tools.cartographicToCartesian",
      TOKYO.lng,
      TOKYO.lat,
      0
    );
    // The opposite side of the Earth.
    const far = await viewerCall(
      "tools.cartographicToCartesian",
      TOKYO.lng - 180,
      -TOKYO.lat,
      0
    );

    await expect
      .poll(async () => viewerCall("tools.isPositionVisibleOnGlobe", near))
      .toBe(true);
    expect(await viewerCall("tools.isPositionVisibleOnGlobe", far)).toBe(false);
  });

  test("viewer.on click is called with the position when the map is clicked", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-VWR-013"
    });

    await lookAtTokyo();
    await callViewer("subscribe", "click");
    const { x, y } = await viewerCenter();
    const box = await cesiumViewer.canvas.boundingBox();
    if (!box) throw new Error("map canvas has no box");

    await page.mouse.click(box.x + x, box.y + y);

    await expect
      .poll(async () => (await pluginEvents("click")).length)
      .toBeGreaterThan(0);
    const [event] = await pluginEvents("click");
    expect(event.arg).toMatchObject({
      x: expect.any(Number),
      y: expect.any(Number)
    });
  });

  test("viewer.on resize is called with the new size and off stops it", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-VWR-014"
    });

    const original = page.viewportSize();
    if (!original) throw new Error("page has no viewport size");

    // The width of the viewer as the host page sees it. Waiting through the
    // host and reading the plugin's events once works; asking the plugin for
    // its events in a loop right after the resize returns nothing.
    const hostWidth = () =>
      page.evaluate(
        () =>
          (
            window as unknown as {
              reearth: { viewer: { viewport: { width: number } } };
            }
          ).reearth.viewer.viewport.width
      );

    try {
      await callViewer("subscribe", "resize");
      const before = await hostWidth();
      await page.setViewportSize({
        width: original.width - 100,
        height: original.height
      });
      await expect.poll(hostWidth).toBeLessThan(before);
      const shrunk = await hostWidth();
      const events = await pluginEvents("resize");
      expect(events.length).toBeGreaterThan(0);
      expect(events[events.length - 1].arg).toMatchObject({
        width: await hostWidth()
      });

      await callViewer("unsubscribe", "resize");
      await callViewer("clear-events");
      await page.setViewportSize(original);
      await expect.poll(hostWidth).toBeGreaterThan(shrunk);
      expect(await pluginEvents("resize")).toHaveLength(0);
    } finally {
      await page.setViewportSize(original);
    }
  });
});
