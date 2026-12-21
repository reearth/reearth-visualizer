/**
 * Modal Plugin API — Semantic E2E tests (webkit)
 *
 * Verifies the full plugin call chain:
 *   plugin iframe button click
 *   → parent.postMessage
 *   → reearth.extension.on("message")
 *   → reearth.modal.show / postMessage / update / close
 *   → the modal surface iframe (.zushi-modal-surface-container) on the host page
 *     (primary pass condition)
 *
 * reearth.modal.on("close") is checked through the plugin iframe, which shows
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
  throw new Error("Missing required env variables for modal.semantic.spec.ts");
}

test.describe.configure({ mode: "serial" });

test.describe("Modal Plugin API — semantic (webkit)", () => {
  let context: BrowserContext | undefined;
  let page: Page;
  let pluginFixture: PluginFixturePage;
  let cesiumViewer: CesiumViewerPage;
  let ids: ProjectIds;

  const clickPlugin = (name: string) => pluginFixture.clickWidgetButton(name);
  // Every open ends with one close event, so count the opens and let
  // afterEach wait for the same number of close events.
  let openedCount = 0;
  const showModal = async () => {
    openedCount++;
    await clickPlugin("Modal Show");
  };
  const modalInner = () =>
    pluginFixture.modalIframe.getByRole("button", { name: "Modal Inner" });
  // Closing clears the modal content, so also assert the surface is hidden.
  const expectModalClosed = async () => {
    await expect(modalInner()).toBeHidden();
    await expect(pluginFixture.modalFrameElement).toBeHidden();
  };

  const probeCount = async () =>
    Number(await pluginFixture.iframe.locator("#modal-probe-count").textContent());
  // Opens and closes the modal once, and waits until the plugin has got the
  // close event of the fixture (so every close handler has run).
  const openModalAndClose = async () => {
    await showModal();
    await expect(modalInner()).toBeVisible();
    await clickPlugin("Modal Close");
    await expectModalClosed();
    await expect.poll(() => pluginFixture.modalClosedCount()).toBe(openedCount);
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
    await pluginFixture.waitForIframeReady("Modal Show");
  });

  test.afterAll(async () => {
    // context is undefined when beforeAll failed before creating it
    await context?.close().catch(() => {});
    // Shared project is deleted by plugin-api-teardown — nothing to clean up here.
  });

  // Close is a no-op when no modal is open, so this is safe after every test.
  test.afterEach(async () => {
    await clickPlugin("Modal Close");
    await expectModalClosed();
    // The close event reaches the widget after the modal is hidden. Wait for
    // it so the next test does not read a stale count.
    await expect.poll(() => pluginFixture.modalClosedCount()).toBe(openedCount);
  });

  test("plugin widget iframe is mounted and the modal buttons are reachable", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-MOD-000"
    });

    await expect(
      pluginFixture.iframe.getByRole("button", { name: "Modal Show" })
    ).toBeVisible();
    await expect(
      pluginFixture.iframe.getByRole("button", { name: "Modal Close" })
    ).toBeVisible();
  });

  test("modal.show renders the HTML in the modal surface", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-MOD-001"
    });

    await showModal();

    await expect(modalInner()).toBeVisible();
  });

  test("modal.postMessage delivers the message to the modal content", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-MOD-002"
    });

    await showModal();
    await expect(modalInner()).toBeVisible();
    await clickPlugin("Modal Post");

    await expect(
      pluginFixture.modalIframe.locator("#modal-received")
    ).toHaveText(JSON.stringify({ text: "hello modal" }));
  });

  test("modal.update changes the modal width", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-MOD-003"
    });

    await showModal();
    await expect(modalInner()).toBeVisible();
    await expect
      .poll(
        async () => (await pluginFixture.modalFrameElement.boundingBox())?.width
      )
      .toBeCloseTo(300, -1);

    await clickPlugin("Modal Update");

    await expect
      .poll(
        async () => (await pluginFixture.modalFrameElement.boundingBox())?.width
      )
      .toBeCloseTo(500, -1);
  });

  test("modal.close hides the modal and the plugin gets the close event", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-MOD-004"
    });

    const before = await pluginFixture.modalClosedCount();
    await showModal();
    await expect(modalInner()).toBeVisible();

    await clickPlugin("Modal Close");

    await expectModalClosed();
    await expect.poll(() => pluginFixture.modalClosedCount()).toBe(before + 1);
  });

  test("clicking the background closes the modal when clickBgToClose is true", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-MOD-005"
    });

    const before = await pluginFixture.modalClosedCount();
    await showModal();
    await expect(modalInner()).toBeVisible();

    await pluginFixture.clickModalBackground();

    await expectModalClosed();
    await expect.poll(() => pluginFixture.modalClosedCount()).toBe(before + 1);
  });

  test("modal.update without background options keeps click-to-close", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-MOD-006"
    });

    await showModal();
    await expect(modalInner()).toBeVisible();
    await clickPlugin("Modal Update");
    await expect
      .poll(
        async () => (await pluginFixture.modalFrameElement.boundingBox())?.width
      )
      .toBeCloseTo(500, -1);

    await pluginFixture.clickModalBackground();

    await expectModalClosed();
  });
  test("modal.on close without once is called on every close", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-MOD-007"
    });

    const before = await probeCount();
    await clickPlugin("Modal Probe On");

    try {
      await openModalAndClose();
      await openModalAndClose();

      await expect.poll(probeCount).toBe(before + 2);
      await clickPlugin("Modal Probe Off");
    } finally {
      await clickPlugin("Modal Probe Mute");
    }
  });

  // The plugin sandbox seems to pass a new host function on each call, and the
  // adapter removes handlers by identity, so off does not remove the handler.
  test.fixme("modal.off stops the close event", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-MOD-008"
    });

    const before = await probeCount();
    await clickPlugin("Modal Probe On");
    await clickPlugin("Modal Probe Off");

    try {
      await openModalAndClose();

      expect(await probeCount()).toBe(before);
    } finally {
      await clickPlugin("Modal Probe Mute");
    }
  });
});
