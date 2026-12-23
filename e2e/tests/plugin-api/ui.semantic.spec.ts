/**
 * UI Plugin API — Semantic E2E tests (webkit)
 *
 * Verifies reearth.ui inside the plugin sandbox:
 *   spec sends { action: "ui-op", op, args } from the plugin iframe
 *   → parent.postMessage
 *   → reearth.extension.on("message")
 *   → reearth.ui.postMessage / resize / close / show / on / off
 *   → the UI surface on the host page (size, visibility, content), or the
 *     widget iframe (messages and close events the plugin sent back)
 *     (primary pass condition)
 *
 * The widget itself is the UI surface, so resize, close and show change the
 * widget the other specs use. Every test that changes the surface reloads the
 * editor afterwards, so the next test starts with the original widget.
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
  throw new Error("Missing required env variables for ui.semantic.spec.ts");
}

test.describe.configure({ mode: "serial" });

test.describe("UI Plugin API — semantic (webkit)", () => {
  let context: BrowserContext | undefined;
  let page: Page;
  let pluginFixture: PluginFixturePage;
  let cesiumViewer: CesiumViewerPage;
  let ids: ProjectIds;

  // Set by tests that resize, close or replace the widget.
  let surfaceChanged = false;

  const story = (description: string) =>
    test.info().annotations.push({ type: "story", description });

  // Echoes a unique value through the plugin. Messages arrive in order, so
  // once the echo shows up, every earlier message from the plugin has arrived.
  let echoCount = 0;
  const waitForPluginMessages = async () => {
    const value = `barrier-${++echoCount}`;
    await pluginFixture.callUi("echo", value);
    await expect
      .poll(() => pluginFixture.widgetText("ui-received"))
      .toBe(JSON.stringify(value));
  };

  const openEditor = async () => {
    await pluginFixture.navigateToEditor(ids.sceneId);
    await cesiumViewer.waitForGlobeReady();
    await pluginFixture.waitForIframeReady("UI API");
  };

  test.beforeAll(async ({ browser }) => {
    context = await createIAPContext(browser, REEARTH_WEB_E2E_BASEURL ?? "", {
      storageState: STORAGE_STATE
    });
    page = await context.newPage();

    pluginFixture = new PluginFixturePage(page);
    cesiumViewer = new CesiumViewerPage(page);
    ids = PluginFixturePage.readSharedState();

    await openEditor();
  });

  test.afterAll(async () => {
    await context?.close().catch(() => {});
  });

  test.afterEach(async () => {
    if (surfaceChanged) {
      surfaceChanged = false;
      await openEditor();
    }
  });

  test("plugin widget iframe is mounted and the ui buttons are reachable", async () => {
    story("PLUGIN-UI-000");

    await expect(pluginFixture.widgetButton("UI API")).toBeVisible();
    await expect(pluginFixture.uiSurface).toBeVisible();
  });

  test("ui.postMessage delivers the message to the widget iframe", async () => {
    story("PLUGIN-UI-001");

    await pluginFixture.callUi("echo", { text: "hello ui", count: 2 });

    await expect
      .poll(() => pluginFixture.widgetText("ui-received"))
      .toBe(JSON.stringify({ text: "hello ui", count: 2 }));
    await expect.poll(() => pluginFixture.widgetText("ui-error")).toBe("");
  });

  test("ui.resize changes the width of the widget iframe", async () => {
    story("PLUGIN-UI-002");
    surfaceChanged = true;

    await pluginFixture.callUi("resize", 321);

    await expect
      .poll(
        async () => (await pluginFixture.uiSurfaceFrame.boundingBox())?.width
      )
      .toBe(321);
    await expect.poll(() => pluginFixture.widgetText("ui-error")).toBe("");
  });

  // Zushi adds a script to the widget HTML that sends the content size to the
  // host, and the host sets the iframe size from it. After a resize the height
  // goes back to the height of the content (187 px here), so a taller or
  // shorter height from the plugin does not stay.
  test.fixme("ui.resize changes the height of the widget iframe", async () => {
    story("PLUGIN-UI-002-H");
    surfaceChanged = true;

    await pluginFixture.callUi("resize", 321, 400);

    await expect
      .poll(
        async () => (await pluginFixture.uiSurfaceFrame.boundingBox())?.height
      )
      .toBe(400);
  });

  test("ui.close hides the widget and the plugin gets the close event", async () => {
    story("PLUGIN-UI-003");
    surfaceChanged = true;

    await pluginFixture.callUi("subscribe-close");
    await pluginFixture.callUi("close");

    await expect(pluginFixture.uiSurface).toBeHidden();
    await expect.poll(() => pluginFixture.uiClosedCount()).toBe(1);
  });

  // ui.off does not remove the handler: the close event still reaches the
  // plugin. The plugin sandbox seems to pass a new host function on each call,
  // and the adapter removes handlers by identity.
  test.fixme("ui.off stops the close event", async () => {
    story("PLUGIN-UI-004");
    surfaceChanged = true;

    await pluginFixture.callUi("subscribe-close");
    await pluginFixture.callUi("unsubscribe-close");
    await pluginFixture.callUi("close");

    await expect(pluginFixture.uiSurface).toBeHidden();
    await waitForPluginMessages();
    expect(await pluginFixture.widgetText("ui-error")).toBe("");
    expect(await pluginFixture.uiClosedCount()).toBe(0);
  });

  test("ui.on with once gets only the first close event", async () => {
    story("PLUGIN-UI-005");
    surfaceChanged = true;

    await pluginFixture.callUi("subscribe-close", "once");
    await pluginFixture.callUi("close");
    await pluginFixture.callUi("close");

    await expect.poll(() => pluginFixture.uiClosedCount()).toBe(1);
    await waitForPluginMessages();
    expect(await pluginFixture.uiClosedCount()).toBe(1);
  });

  test("ui.show after ui.close shows the new HTML with the given width", async () => {
    story("PLUGIN-UI-006");
    surfaceChanged = true;

    await pluginFixture.callUi("close");
    await expect(pluginFixture.uiSurface).toBeHidden();

    await pluginFixture.callUi("show", '<p id="ui-shown">shown again</p>', {
      width: 222,
      height: 111
    });

    await expect(pluginFixture.uiSurface).toBeVisible();
    await expect(pluginFixture.uiShownText).toHaveText("shown again");
    await expect
      .poll(
        async () => (await pluginFixture.uiSurfaceFrame.boundingBox())?.width
      )
      .toBe(222);
  });

  // The Zushi adapter only handles the "close" event type, so a plugin that
  // listens for "update" never gets a call.
  test.fixme("ui.on update is called when the widget is resized", async () => {
    story("PLUGIN-UI-007");
    surfaceChanged = true;

    await pluginFixture.callUi("subscribe-update");
    await pluginFixture.callUi("resize", 300, 100);

    await expect
      .poll(() => pluginFixture.widgetText("ui-updated-count"))
      .toBe("1");
  });
});
