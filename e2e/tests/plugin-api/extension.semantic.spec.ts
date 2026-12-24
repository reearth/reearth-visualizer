/**
 * Extension Plugin API — Semantic E2E tests (webkit)
 *
 * Verifies reearth.extension inside the plugin sandbox:
 *   spec sends { action: "extension-op", op, args } from the plugin iframe
 *   → parent.postMessage
 *   → reearth.extension.on("message")
 *   → reearth.extension.* call
 *   → reearth.ui.postMessage({ action: "extension-op-result" }) back to the iframe
 *     (primary pass condition)
 *
 * Messages for on("message") are sent from the iframe with { action: "ext-ping", n }.
 * Handlers stay registered for the whole run (off("message") does not remove them,
 * see the fixme below), so every test names its own handlers and reads only its own records.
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
  throw new Error(
    "Missing required env variables for extension.semantic.spec.ts"
  );
}

test.describe.configure({ mode: "serial" });

type ExtensionEvent = {
  type: string;
  name: string;
  arg: { action?: string; n?: number };
};

test.describe("Extension Plugin API — semantic (webkit)", () => {
  let context: BrowserContext | undefined;
  let page: Page;
  let pluginFixture: PluginFixturePage;
  let cesiumViewer: CesiumViewerPage;
  let ids: ProjectIds;

  const callExtension = async (op: string, ...args: unknown[]) => {
    const reply = await pluginFixture.callPluginOp("extension", op, ...args);
    expect(reply.error, `${op} failed`).toBeUndefined();
    return reply.value;
  };

  const subscribe = (type: string, mode: "normal" | "once", name: string) =>
    callExtension("subscribe", type, mode, name);

  // Sends a message from the plugin iframe to the plugin (the "message" event).
  const ping = (n: number) =>
    pluginFixture.iframe
      .locator("body")
      .evaluate(
        (_body, n) => parent.postMessage({ action: "ext-ping", n }, "*"),
        n
      );

  // The ping numbers that the handler with this name has received so far.
  const pingsOf = async (name: string) =>
    ((await callExtension("events")) as ExtensionEvent[])
      .filter((e) => e.name === name && e.arg?.action === "ext-ping")
      .map((e) => e.arg.n);

  // All records of the handler with this name, whatever message they are for.
  const countOf = async (name: string) =>
    ((await callExtension("events")) as ExtensionEvent[]).filter(
      (e) => e.name === name
    ).length;

  const info = async () =>
    (await callExtension("info")) as {
      list: {
        id: string;
        pluginId: string;
        extensionId: string;
        extensionType: string;
      }[];
      widget: {
        id: string;
        pluginId: string;
        extensionId: string;
        extended: { horizontally: boolean; vertically: boolean };
        layout: unknown;
      } | null;
    };

  const openEditor = async () => {
    await pluginFixture.navigateToEditor(ids.sceneId);
    await cesiumViewer.waitForGlobeReady();
    await pluginFixture.waitForIframeReady("Extension");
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

    await openEditor();
  });

  test.afterAll(async () => {
    // context is undefined when beforeAll failed before creating it
    await context?.close().catch(() => {});
    // Shared project is deleted by plugin-api-teardown — nothing to clean up here.
  });

  test("plugin widget iframe is mounted and the extension widget is reachable", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-EXT-000"
    });

    await expect(
      pluginFixture.iframe.getByRole("button", { name: "Extension" })
    ).toBeVisible();
  });

  test("list contains this plugin's widget extension", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-EXT-001"
    });

    const { list } = await info();
    const own = list.find((e) => e.extensionId === "reearth-api-test");

    expect(own).toBeDefined();
    expect(own?.extensionType).toBe("widget");
    expect(own?.pluginId).toContain("reearth-api-test-plugin");
  });

  test("widget describes this widget and matches its entry in list", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-EXT-002"
    });

    const { list, widget } = await info();
    const own = list.find((e) => e.extensionId === "reearth-api-test");

    expect(widget).not.toBeNull();
    expect(widget?.extensionId).toBe("reearth-api-test");
    expect(widget?.pluginId).toContain("reearth-api-test-plugin");
    expect(widget?.id).toBe(own?.id);
    expect(widget?.extended).toEqual({
      horizontally: false,
      vertically: false
    });
    expect(widget?.layout).toBeTruthy();
  });

  test("on message receives a message sent from the plugin iframe", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-EXT-003"
    });

    await subscribe("message", "normal", "ext-003");
    await ping(1);
    await ping(2);

    await expect.poll(() => pingsOf("ext-003")).toEqual([1, 2]);
  });

  test("two on message handlers both receive the same message", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-EXT-004"
    });

    await subscribe("message", "normal", "ext-004-a");
    await subscribe("message", "normal", "ext-004-b");
    await ping(10);

    await expect.poll(() => pingsOf("ext-004-a")).toEqual([10]);
    await expect.poll(() => pingsOf("ext-004-b")).toEqual([10]);
  });

  test("a once handler is called one time, and the normal handler keeps being called", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-EXT-005"
    });

    await subscribe("message", "normal", "ext-005-all");
    await subscribe("message", "once", "ext-005");
    await ping(20);
    await ping(21);
    await ping(22);

    // The normal handler has seen all three pings, so the once handler had its chance.
    await expect.poll(() => pingsOf("ext-005-all")).toEqual([20, 21, 22]);
    // A once handler registered while a message is handled is also called for that
    // message, so what counts is that it was called one time and not more.
    expect(await countOf("ext-005")).toBe(1);
  });

  // The plugin sandbox passes a new function object on each call, and the
  // message handlers are removed by object identity (messageEvents.delete in
  // useZushiPlugin.ts), so off("message") removes nothing. Same cause as ui,
  // modal and popup off("close"). Found by running this test against the editor.
  test.fixme("off message stops the handler", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-EXT-006"
    });

    await subscribe("message", "normal", "ext-006");
    await ping(30);
    await expect.poll(() => pingsOf("ext-006")).toEqual([30]);

    await callExtension("unsubscribe", "message", "ext-006");
    await ping(31);
    await ping(32);

    // Wait until the plugin has surely handled the later pings.
    await subscribe("message", "normal", "ext-006-after");
    await ping(33);
    await expect.poll(() => pingsOf("ext-006-after")).toEqual([33]);
    expect(await pingsOf("ext-006")).toEqual([30]);
  });

  // A plugin can only post to another plugin's extension id, and this fixture is
  // one widget. Posting to its own widget id delivers no extensionMessage event
  // (checked by hand). Needs a second fixture widget.
  test.fixme("postMessage delivers an extensionMessage event to the target widget", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-EXT-007"
    });

    await subscribe("extensionMessage", "normal", "ext-007");
    await callExtension("post-to-self", { hello: "world" });

    await expect
      .poll(async () =>
        ((await callExtension("events")) as ExtensionEvent[]).some(
          (e) => e.name === "ext-007"
        )
      )
      .toBe(true);
  });
});
