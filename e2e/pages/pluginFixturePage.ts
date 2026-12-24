import fs from "fs";
import path from "path";

import { FrameLocator, Locator, Page } from "@playwright/test";

import { GraphQLClient } from "../api/graphql/client";
import {
  CREATE_PROJECT,
  CREATE_SCENE,
  DELETE_PROJECT,
  REMOVE_WIDGET,
  UPDATE_PROJECT
} from "../api/graphql/mutations";
import { GET_ME, GET_SCENE_WIDGETS } from "../api/graphql/queries";
import { getOSSClient } from "../utils/project-cleanup";

const PLUGIN_ZIP = path.join(
  __dirname,
  "../fixtures/plugins/reearth-api-test.zip"
);

const UI_SURFACE_SELECTOR = ".zushi-ui-surface-container";

const MODAL_IFRAME_SELECTOR = ".zushi-modal-surface-container iframe";

const POPUP_IFRAME_SELECTOR = ".zushi-popup-surface-container iframe";

const SHARED_STATE_PATH = path.join(__dirname, "../.auth/plugin-project.json");

/** The reply of a plugin call made with PluginFixturePage.callPluginOp. */
export type PluginOpReply = { value?: unknown; error?: string };

export type ProjectIds = {
  projectId: string;
  sceneId: string;
  pluginId: string;
};

/**
 * Handles the shared plugin fixture lifecycle for plugin API E2E tests.
 *
 * Design: one widget is installed once per run (by _setup.ts) and persists
 * for the entire test session. Individual test suites never add or remove widgets.
 *
 * Usage pattern:
 *   _setup.ts    — createProjectAndScene() → uploadPluginZip() → addWidget()
 *   each suite   — new PluginFixturePage(page) → readSharedState() → navigate → test
 *   _teardown.ts — teardown(projectId) deletes the project (widget goes with it)
 */
export class PluginFixturePage {
  constructor(
    private page: Page | null,
    private client?: GraphQLClient
  ) {}

  private get ui(): Page {
    if (!this.page) {
      throw new Error(
        "[PluginFixture] page is not set — this method requires a browser page. " +
          "Pass a real Page instance to the PluginFixturePage constructor."
      );
    }
    return this.page;
  }

  private get baseUrl(): string {
    const url = process.env.REEARTH_WEB_E2E_BASEURL?.replace(/\/$/, "");
    if (!url) {
      throw new Error(
        "[PluginFixture] REEARTH_WEB_E2E_BASEURL is not set. " +
          "Add it to your .env file and restart the test run."
      );
    }
    return url;
  }

  private get gql(): GraphQLClient {
    if (!this.client) {
      throw new Error(
        "[PluginFixture] GraphQL client not provided. " +
          "Pass createPluginClient(request) to the PluginFixturePage constructor."
      );
    }
    return this.client;
  }

  /**
   * Locates the active plugin widget iframe.
   *
   * Re:Earth renders plugin UI in Zushi iframes with no name/title/id.
   * One widget is permanently installed per shared project, so this
   * selector is always unambiguous within a test suite's browser context.
   */
  get iframe(): FrameLocator {
    return this.ui.frameLocator(`${UI_SURFACE_SELECTOR} iframe`);
  }

  /** A button in the plugin widget iframe. */
  widgetButton(name: string): Locator {
    return this.iframe.getByRole("button", { name });
  }

  /** The text of an element in the plugin widget iframe, found by its id. */
  async widgetText(id: string): Promise<string | null> {
    return this.iframe.locator(`#${id}`).textContent();
  }

  /** The number an element in the plugin widget iframe shows, found by its id. */
  async widgetCount(id: string): Promise<number> {
    return Number(await this.widgetText(id));
  }

  /** The UI surface container on the host page (reearth.ui). */
  get uiSurface(): Locator {
    return this.ui.locator(UI_SURFACE_SELECTOR);
  }

  /** The iframe element of the UI surface on the host page (not its content). */
  get uiSurfaceFrame(): Locator {
    return this.ui.locator(`${UI_SURFACE_SELECTOR} iframe`);
  }

  /** The element with the text of the last reearth.ui.show call (id "ui-shown"). */
  get uiShownText(): Locator {
    return this.iframe.locator("#ui-shown");
  }

  /**
   * Sends one reearth.ui call to the plugin. The plugin sends no reply: read
   * the result from the host page or from the widget iframe.
   */
  async callUi(op: string, ...args: unknown[]): Promise<void> {
    await this.iframe
      .locator("body")
      .evaluate(
        (_body, msg) => parent.postMessage({ action: "ui-op", ...msg }, "*"),
        { op, args }
      );
  }

  /** How many ui close events the plugin has received (shown by the widget). */
  async uiClosedCount(): Promise<number> {
    return this.widgetCount("ui-closed-count");
  }

  /** How many times the modal close probes ran (shown by the widget). */
  async modalProbeCount(): Promise<number> {
    return this.widgetCount("modal-probe-count");
  }

  /** How many times the popup close probes ran (shown by the widget). */
  async popupProbeCount(): Promise<number> {
    return this.widgetCount("popup-probe-count");
  }

  private opId = 0;

  /**
   * Sends one call to the plugin and waits for its reply. The fixture plugin
   * listens for `{ action: "<kind>-op", id, op, args }` from its iframe and
   * answers with `{ action: "<kind>-op-result", id, value | error }`.
   * Use it for the kinds camera, data, extension, layers, timeline and viewer.
   */
  async callPluginOp(
    kind: "camera" | "data" | "extension" | "layers" | "timeline" | "viewer",
    op: string,
    ...args: unknown[]
  ): Promise<PluginOpReply> {
    return this.iframe.locator("body").evaluate(
      (_body, msg) =>
        new Promise<PluginOpReply>((resolve) => {
          const onMessage = (e: MessageEvent) => {
            if (
              e.data?.action === `${msg.kind}-op-result` &&
              e.data.id === msg.id
            ) {
              window.removeEventListener("message", onMessage);
              resolve({ value: e.data.value, error: e.data.error });
            }
          };
          window.addEventListener("message", onMessage);
          parent.postMessage({ action: `${msg.kind}-op`, ...msg }, "*");
        }),
      { kind, id: ++this.opId, op, args }
    );
  }

  /** The iframe of the plugin popup surface (reearth.popup.show). */
  get popupIframe(): FrameLocator {
    return this.ui.frameLocator(POPUP_IFRAME_SELECTOR);
  }

  /**
   * The popup surface iframe element on the host page (not its content).
   * Closing a popup clears the content, so assert on this to know the
   * surface itself is hidden.
   */
  get popupFrameElement(): Locator {
    return this.ui.locator(POPUP_IFRAME_SELECTOR);
  }

  /** The element in the popup content that shows the last message it received. */
  get popupReceivedMessage(): Locator {
    return this.popupIframe.locator("#popup-received");
  }

  /** Clicks a button in the plugin widget iframe. */
  async clickPopupWidgetButton(name: string): Promise<void> {
    await this.iframe.getByRole("button", { name }).click();
  }

  /** How many popup close events the plugin has received (shown by the widget). */
  async popupClosedCount(): Promise<number> {
    return Number(
      await this.iframe.locator("#popup-closed-count").textContent()
    );
  }

  /** The iframe of the plugin modal surface (reearth.modal.show). */
  get modalIframe(): FrameLocator {
    return this.ui.frameLocator(MODAL_IFRAME_SELECTOR);
  }

  /**
   * The modal surface iframe element on the host page (not its content).
   * Closing a modal clears the content, so assert on this to know the
   * surface itself is hidden.
   */
  get modalFrameElement(): Locator {
    return this.ui.locator(MODAL_IFRAME_SELECTOR);
  }

  /**
   * Clicks a button in the plugin widget iframe with dispatchEvent.
   * A real click can be blocked by the modal background covering the widget.
   */
  async clickWidgetButton(name: string): Promise<void> {
    await this.iframe.getByRole("button", { name }).dispatchEvent("click");
  }

  /** How many modal close events the plugin has received (shown by the widget). */
  async modalClosedCount(): Promise<number> {
    return Number(
      await this.iframe.locator("#modal-closed-count").textContent()
    );
  }

  /**
   * Clicks the modal background near its top-left corner, away from the
   * modal in the middle. The background fills the visualizer area, which is
   * the parent of the modal surface container.
   */
  async clickModalBackground(): Promise<void> {
    const area = await this.ui
      .locator(".zushi-modal-surface-container")
      .locator("..")
      .boundingBox();
    if (!area) {
      throw new Error("[PluginFixture] modal background area not found");
    }
    await this.ui.mouse.click(area.x + 10, area.y + 10);
  }

  /**
   * Creates a project and scene via GraphQL.
   * Called once from _setup.ts — shared across all API test suites.
   */
  async createProjectAndScene(projectName: string): Promise<ProjectIds> {
    const { data: me } = await this.gql.query<{
      me: { myWorkspaceId: string };
    }>(GET_ME);

    const { data: projData } = await this.gql.mutate<{
      createProject: { project: { id: string } };
    }>(CREATE_PROJECT, {
      input: {
        workspaceId: me.me.myWorkspaceId,
        visualizer: "CESIUM",
        name: projectName,
        coreSupport: true
      }
    });
    const projectId = projData.createProject.project.id;

    const { data: sceneData } = await this.gql.mutate<{
      createScene: { scene: { id: string } };
    }>(CREATE_SCENE, { input: { projectId } });
    const sceneId = sceneData.createScene.scene.id;

    const pluginId = "reearth-api-test-plugin";
    return { projectId, sceneId, pluginId };
  }

  /**
   * Uploads the unified plugin zip to the project via the real UI.
   * Called once from _setup.ts.
   *
   * Uses "networkidle" so Apollo Client's scene query finishes before
   * interaction. Without it, sceneId is null and uploadPlugin silently returns.
   */
  async uploadPluginZip(projectId: string): Promise<void> {
    console.log(
      `[PluginFixture] Navigating to plugin settings for project ${projectId}`
    );
    await this.ui.goto(
      `${this.baseUrl}/settings/projects/${projectId}/plugins`,
      { waitUntil: "networkidle" }
    );

    await this.ui
      .getByTestId("project-settings-tab-plugins")
      .waitFor({ state: "visible", timeout: 15_000 });

    await this.ui.getByTestId("tab-Personal").click();

    console.log(`[PluginFixture] Uploading zip: ${PLUGIN_ZIP}`);
    const [fileChooser] = await Promise.all([
      this.ui.waitForEvent("filechooser"),
      this.ui.getByText("Zip file from PC").click()
    ]);
    await fileChooser.setFiles(PLUGIN_ZIP);

    await this.ui
      .getByText("ReEarth API Test", { exact: true })
      .waitFor({ state: "visible", timeout: 30_000 });
    console.log(`[PluginFixture] Plugin zip uploaded successfully`);
  }

  /**
   * Adds the unified widget to the scene via the UI editor, then returns its
   * widgetId via GET_SCENE_WIDGETS. Called once from _setup.ts — the widget
   * persists for the lifetime of the shared project.
   *
   * @param sceneId     - scene to add the widget to
   * @param widgetName  - display name in the Add Widget popup (reearth.yml extension.name)
   * @param extensionId - yml extension id, used to locate the widget after add
   */
  async addWidget(
    sceneId: string,
    widgetName: string,
    extensionId: string
  ): Promise<string> {
    await this.addWidgetFromEditorUI(sceneId, widgetName);

    const { data } = await this.gql.query<{
      node: { widgets: { id: string; extensionId: string }[] };
    }>(GET_SCENE_WIDGETS, { sceneId });

    const widget = (data?.node?.widgets ?? []).find(
      (w) => w.extensionId === extensionId
    );
    if (!widget) {
      throw new Error(
        `[PluginFixture] addWidget: no widget with extensionId "${extensionId}" found after UI add`
      );
    }
    console.log(
      `[PluginFixture] Widget added: widgetId=${widget.id} extensionId=${extensionId}`
    );
    return widget.id;
  }

  private async addWidgetFromEditorUI(
    sceneId: string,
    widgetName: string
  ): Promise<void> {
    console.log(
      `[PluginFixture] Navigating to editor widgets tab for scene ${sceneId}`
    );
    await this.ui.goto(`${this.baseUrl}/scene/${sceneId}/widgets`, {
      waitUntil: "domcontentloaded"
    });

    // Panel uses camelCase dataTestid prop — outer testid is not in DOM;
    // use "widget-manager-wrapper" from the inner Wrapper styled-div instead.
    await this.ui
      .getByTestId("widget-manager-wrapper")
      .waitFor({ state: "visible", timeout: 60_000 });

    // Sidebar nav also has role="menu" — must scope to floating-ui popup attr.
    await this.ui.getByTestId("add-widget-button").click();

    const popupMenu = this.ui.locator(
      '[role="menu"][data-floating-ui-focusable]'
    );
    await popupMenu.waitFor({ state: "visible", timeout: 10_000 });

    console.log(`[PluginFixture] Clicking "${widgetName}" menuitem`);
    await popupMenu.getByRole("menuitem", { name: widgetName }).click();

    await this.ui
      .getByTestId("installed-widgets-list")
      .getByText(widgetName)
      .first()
      .waitFor({ state: "visible", timeout: 20_000 });
    console.log(`[PluginFixture] Widget "${widgetName}" added via UI`);
  }

  /**
   * Removes a widget via GraphQL. Not used in normal test flow (widget persists
   * for the entire run). Kept for ad-hoc cleanup if needed.
   */
  async removeWidget(sceneId: string, widgetId: string): Promise<void> {
    console.log(`[PluginFixture] Removing widget: ${widgetId}`);
    await this.gql
      .mutate(REMOVE_WIDGET, { input: { type: "DESKTOP", sceneId, widgetId } })
      .catch((err) =>
        console.warn(`[PluginFixture] removeWidget failed (non-fatal): ${err}`)
      );
  }

  /**
   * Soft-deletes then permanently deletes the shared test project.
   * Called once from _teardown.ts. Errors are swallowed.
   */
  async teardown(projectId: string): Promise<void> {
    await this.gql
      .mutate(UPDATE_PROJECT, { input: { projectId, deleted: true } })
      .catch(() => {});
    await this.gql
      .mutate(DELETE_PROJECT, { input: { projectId } })
      .catch(() => {});
  }

  async navigateToEditor(sceneId: string): Promise<void> {
    await this.ui.goto(`${this.baseUrl}/scene/${sceneId}/map`, {
      waitUntil: "domcontentloaded"
    });
  }

  /**
   * Waits for the widget iframe to mount and a specific button to be visible.
   * Pass the first button text that the spec interacts with (e.g. "Set Tokyo").
   */
  async waitForIframeReady(readyButtonText = "Set Tokyo"): Promise<void> {
    await this.iframe
      .getByRole("button", { name: readyButtonText })
      .waitFor({ state: "visible", timeout: 30_000 });
  }

  // Camera API trigger helpers

  async triggerSetTokyo(): Promise<void> {
    await this.iframe.getByRole("button", { name: "Set Tokyo" }).click();
  }

  async triggerFlyToSydney(): Promise<void> {
    await this.iframe.getByRole("button", { name: "Fly Sydney" }).click();
  }

  async triggerZoomIn(): Promise<void> {
    await this.iframe.getByRole("button", { name: "Zoom In" }).click();
  }

  /**
   * Reads the shared project state written by _setup.ts.
   * Throws a descriptive error if the file is missing (run plugin-api-setup first).
   */
  static readSharedState(): ProjectIds {
    if (!fs.existsSync(SHARED_STATE_PATH)) {
      throw new Error(
        `[PluginFixture] ${SHARED_STATE_PATH} not found. ` +
          "Run the plugin-api-setup project first: " +
          "npx playwright test --project=plugin-api-setup"
      );
    }
    try {
      return JSON.parse(fs.readFileSync(SHARED_STATE_PATH, "utf-8"));
    } catch {
      throw new Error(
        `[PluginFixture] ${SHARED_STATE_PATH} is malformed. ` +
          "Delete it and run plugin-api-setup again: " +
          "npx playwright test --project=plugin-api-setup"
      );
    }
  }
}

/**
 * Creates a GraphQLClient for use in _setup.ts and _teardown.ts.
 * On a Cloud Run PR preview the UI talks to a different backend than
 * REEARTH_E2E_API_URL, so use that backend; otherwise read the token from
 * .auth/api-token.json or fall back to the Auth0 access_token in .auth/user.json.
 */
export async function createPluginClient(
  request: import("@playwright/test").APIRequestContext
): Promise<GraphQLClient> {
  const ossClient = await getOSSClient(request);
  if (ossClient) return ossClient;

  const apiTokenPath = path.join(__dirname, "../.auth/api-token.json");
  const storagePath = path.join(__dirname, "../.auth/user.json");
  const apiUrl = process.env.REEARTH_E2E_API_URL?.replace(/\/$/, "");
  if (!apiUrl) {
    throw new Error(
      "createPluginClient: REEARTH_E2E_API_URL is not set. " +
        "Add it to your .env file and restart the test run."
    );
  }
  const endpoint = `${apiUrl}/api/graphql`;

  if (fs.existsSync(apiTokenPath)) {
    try {
      const { token, extraHeaders } = JSON.parse(
        fs.readFileSync(apiTokenPath, "utf-8")
      );
      return new GraphQLClient(request, token, extraHeaders ?? {}, endpoint);
    } catch {
      // malformed, fall through
    }
  }

  if (fs.existsSync(storagePath)) {
    try {
      const state = JSON.parse(fs.readFileSync(storagePath, "utf-8"));
      for (const origin of state.origins ?? []) {
        for (const item of origin.localStorage ?? []) {
          if (!item.name.startsWith("@@auth0spajs@@") || !item.value) continue;
          const parsed = JSON.parse(item.value);
          const token = parsed?.body?.access_token;
          if (token) {
            return new GraphQLClient(request, token, {}, endpoint);
          }
        }
      }
    } catch {
      // malformed, fall through
    }
  }

  throw new Error(
    "createPluginClient: no auth token found in .auth/api-token.json or .auth/user.json. " +
      "Run the api-setup project first: npx playwright test --project=api-setup"
  );
}
