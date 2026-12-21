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

const UI_SURFACE = ".zushi-ui-surface-container";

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

  // Sends one ui call to the plugin. The plugin sends no reply: the spec reads
  // the result from the host page or from the widget iframe.
  const callUi = async (op: string, ...args: unknown[]) => {
    await pluginFixture.iframe
      .locator("body")
      .evaluate(
        (_body, msg) => parent.postMessage({ action: "ui-op", ...msg }, "*"),
        { op, args }
      );
  };

  const widgetText = (id: string) =>
    pluginFixture.iframe.locator(`#${id}`).textContent();
  const closedCount = async () => Number(await widgetText("ui-closed-count"));
  const surfaceElement = () => page.locator(UI_SURFACE);
  const surfaceFrameElement = () => page.locator(`${UI_SURFACE} iframe`);

  // Echoes a unique value through the plugin. Messages arrive in order, so
  // once the echo shows up, every earlier message from the plugin has arrived.
  let echoCount = 0;
  const waitForPluginMessages = async () => {
    const value = `barrier-${++echoCount}`;
    await callUi("echo", value);
    await expect
      .poll(() => widgetText("ui-received"))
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

    await expect(
      pluginFixture.iframe.getByRole("button", { name: "UI API" })
    ).toBeVisible();
    await expect(surfaceElement()).toBeVisible();
  });

  test("ui.postMessage delivers the message to the widget iframe", async () => {
    story("PLUGIN-UI-001");

    await callUi("echo", { text: "hello ui", count: 2 });

    await expect
      .poll(() => widgetText("ui-received"))
      .toBe(JSON.stringify({ text: "hello ui", count: 2 }));
    await expect.poll(() => widgetText("ui-error")).toBe("");
  });

  test("ui.resize changes the width of the widget iframe", async () => {
    story("PLUGIN-UI-002");
    surfaceChanged = true;

    await callUi("resize", 321, undefined);

    await expect
      .poll(async () => (await surfaceFrameElement().boundingBox())?.width)
      .toBe(321);
    await expect.poll(() => widgetText("ui-error")).toBe("");
  });

  // Zushi adds a script to the widget HTML that sends the content size to the
  // host, and the host sets the iframe size from it. After a resize the height
  // goes back to the height of the content (187 px here), so a taller or
  // shorter height from the plugin does not stay.
  test.fixme("ui.resize changes the height of the widget iframe", async () => {
    story("PLUGIN-UI-002-H");
    surfaceChanged = true;

    await callUi("resize", 321, 400);

    await expect
      .poll(async () => (await surfaceFrameElement().boundingBox())?.height)
      .toBe(400);
  });

  test("ui.close hides the widget and the plugin gets the close event", async () => {
    story("PLUGIN-UI-003");
    surfaceChanged = true;

    await callUi("subscribe-close");
    await callUi("close");

    await expect(surfaceElement()).toBeHidden();
    await expect.poll(closedCount).toBe(1);
  });

  // ui.off does not remove the handler: the close event still reaches the
  // plugin. The plugin sandbox seems to pass a new host function on each call,
  // and the adapter removes handlers by identity.
  test.fixme("ui.off stops the close event", async () => {
    story("PLUGIN-UI-004");
    surfaceChanged = true;

    await callUi("subscribe-close");
    await callUi("unsubscribe-close");
    await callUi("close");

    await expect(surfaceElement()).toBeHidden();
    await waitForPluginMessages();
    expect(await widgetText("ui-error")).toBe("");
    expect(await closedCount()).toBe(0);
  });

  test("ui.on with once gets only the first close event", async () => {
    story("PLUGIN-UI-005");
    surfaceChanged = true;

    await callUi("subscribe-close", "once");
    await callUi("close");
    await callUi("close");

    await expect.poll(closedCount).toBe(1);
    await waitForPluginMessages();
    expect(await closedCount()).toBe(1);
  });

  test("ui.show after ui.close shows the new HTML with the given width", async () => {
    story("PLUGIN-UI-006");
    surfaceChanged = true;

    await callUi("close");
    await expect(surfaceElement()).toBeHidden();

    await callUi(
      "show",
      '<p id="ui-shown">shown again</p>',
      { width: 222, height: 111 }
    );

    await expect(surfaceElement()).toBeVisible();
    await expect(pluginFixture.iframe.locator("#ui-shown")).toHaveText(
      "shown again"
    );
    await expect
      .poll(async () => (await surfaceFrameElement().boundingBox())?.width)
      .toBe(222);
  });

  // The Zushi adapter only handles the "close" event type, so a plugin that
  // listens for "update" never gets a call.
  test.fixme("ui.on update is called when the widget is resized", async () => {
    story("PLUGIN-UI-007");
    surfaceChanged = true;

    await callUi("subscribe-update");
    await callUi("resize", 300, 100);

    await expect.poll(() => widgetText("ui-updated-count")).toBe("1");
  });
});
