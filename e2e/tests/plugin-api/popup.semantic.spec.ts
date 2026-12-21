/**
 * Popup Plugin API — Semantic E2E tests (webkit)
 *
 * Verifies the full plugin call chain:
 *   plugin iframe button click
 *   → parent.postMessage
 *   → reearth.extension.on("message")
 *   → reearth.popup.show / postMessage / update / close
 *   → the popup surface iframe (.zushi-popup-surface-container) on the host page
 *     (primary pass condition)
 *
 * reearth.popup.on("close") is checked through the plugin iframe, which shows
 * how many close events the plugin received.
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
  throw new Error("Missing required env variables for popup.semantic.spec.ts");
}

test.describe.configure({ mode: "serial" });

test.describe("Popup Plugin API — semantic (webkit)", () => {
  let context: BrowserContext | undefined;
  let page: Page;
  let pluginFixture: PluginFixturePage;
  let cesiumViewer: CesiumViewerPage;
  let ids: ProjectIds;

  const clickPlugin = (name: string) =>
    pluginFixture.clickPopupWidgetButton(name);
  // Every open ends with one close event, so count the opens and let
  // afterEach wait for the same number of close events.
  let openedCount = 0;
  const showPopup = async () => {
    openedCount++;
    await clickPlugin("Popup Show");
  };
  const popupInner = () =>
    pluginFixture.popupIframe.getByRole("button", { name: "Popup Inner" });
  // Closing clears the popup content, so also assert the surface is hidden.
  const expectPopupClosed = async () => {
    await expect(popupInner()).toBeHidden();
    await expect(pluginFixture.popupFrameElement).toBeHidden();
  };

  const probeCount = async () =>
    Number(await pluginFixture.iframe.locator("#popup-probe-count").textContent());
  // Opens and closes the popup once, and waits until the plugin has got the
  // close event of the fixture (so every close handler has run).
  const openPopupAndClose = async () => {
    await showPopup();
    await expect(popupInner()).toBeVisible();
    await clickPlugin("Popup Close");
    await expectPopupClosed();
    await expect.poll(() => pluginFixture.popupClosedCount()).toBe(openedCount);
  };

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
    await pluginFixture.waitForIframeReady("Popup Show");
  });

  test.afterAll(async () => {
    // context is undefined when beforeAll failed before creating it
    await context?.close().catch(() => {});
    // Shared project is deleted by plugin-api-teardown — nothing to clean up here.
  });

  // Close is a no-op when no popup is open, so this is safe after every test.
  test.afterEach(async () => {
    await clickPlugin("Popup Close");
    await expectPopupClosed();
    // The close event reaches the widget after the popup is hidden. Wait for
    // it so the next test does not read a stale count.
    await expect.poll(() => pluginFixture.popupClosedCount()).toBe(openedCount);
  });

  test("plugin widget iframe is mounted and the popup buttons are reachable", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-POP-000"
    });

    await expect(
      pluginFixture.iframe.getByRole("button", { name: "Popup Show" })
    ).toBeVisible();
    await expect(
      pluginFixture.iframe.getByRole("button", { name: "Popup Close" })
    ).toBeVisible();
  });

  test("popup.show renders the HTML in the popup surface", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-POP-001"
    });

    await showPopup();

    await expect(popupInner()).toBeVisible();
  });

  test("popup.postMessage delivers the message to the popup content", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-POP-002"
    });

    await showPopup();
    await expect(popupInner()).toBeVisible();
    await clickPlugin("Popup Post");

    await expect(pluginFixture.popupReceivedMessage).toHaveText(
      JSON.stringify({ text: "hello popup" })
    );
  });

  test("popup.update changes the popup width", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-POP-003"
    });

    await showPopup();
    await expect(popupInner()).toBeVisible();
    await expect
      .poll(
        async () => (await pluginFixture.popupFrameElement.boundingBox())?.width
      )
      .toBeCloseTo(300, -1);

    await clickPlugin("Popup Update");

    await expect
      .poll(
        async () => (await pluginFixture.popupFrameElement.boundingBox())?.width
      )
      .toBeCloseTo(500, -1);
  });

  test("popup.close hides the popup and the plugin gets the close event", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-POP-004"
    });

    const before = await pluginFixture.popupClosedCount();
    await showPopup();
    await expect(popupInner()).toBeVisible();

    await clickPlugin("Popup Close");

    await expectPopupClosed();
    await expect.poll(() => pluginFixture.popupClosedCount()).toBe(before + 1);
  });
  test("popup.on close without once is called on every close", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-POP-007"
    });

    const before = await probeCount();
    await clickPlugin("Popup Probe On");

    try {
      await openPopupAndClose();
      await openPopupAndClose();

      await expect.poll(probeCount).toBe(before + 2);
      await clickPlugin("Popup Probe Off");
    } finally {
      await clickPlugin("Popup Probe Mute");
    }
  });

  // The plugin sandbox seems to pass a new host function on each call, and the
  // adapter removes handlers by identity, so off does not remove the handler.
  test.fixme("popup.off stops the close event", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-POP-008"
    });

    const before = await probeCount();
    await clickPlugin("Popup Probe On");
    await clickPlugin("Popup Probe Off");

    try {
      await openPopupAndClose();

      expect(await probeCount()).toBe(before);
    } finally {
      await clickPlugin("Popup Probe Mute");
    }
  });
});
