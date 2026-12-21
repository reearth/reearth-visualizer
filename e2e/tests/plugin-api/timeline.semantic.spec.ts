/**
 * Timeline Plugin API — Semantic E2E tests (webkit)
 *
 * Verifies the full plugin call chain:
 *   plugin iframe button click
 *   → parent.postMessage
 *   → reearth.extension.on("message")
 *   → reearth.timeline.setSpeed / setStepType / setRangeType / setTime / play / pause
 *   → timeline manager
 *   → window.reearth.timeline getters (primary pass condition)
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
    "Missing required env variables for timeline.semantic.spec.ts"
  );
}

type TimelineState = {
  speed?: number;
  stepType?: string;
  rangeType?: string;
  isPlaying?: boolean;
  startTime?: number;
  stopTime?: number;
  currentTime?: number;
};

test.describe.configure({ mode: "serial" });

test.describe("Timeline Plugin API — semantic (webkit)", () => {
  let context: BrowserContext;
  let page: Page;
  let pluginFixture: PluginFixturePage;
  let cesiumViewer: CesiumViewerPage;
  let ids: ProjectIds;

  const clickButton = (name: string) =>
    pluginFixture.iframe.getByRole("button", { name }).click();

  type OpReply = { value?: unknown; error?: string };
  type PluginTimeline = {
    startTime: string | null;
    stopTime: string | null;
    currentTime: string | null;
    isPlaying?: boolean;
    speed?: number;
    stepType?: string;
    rangeType?: string;
  };
  type PluginEvent = { type: string; arg: unknown };

  // Sends one timeline read or event call to the plugin and waits for its reply.
  let opId = 0;
  const callTimeline = async (op: string, ...args: unknown[]) => {
    const reply = await pluginFixture.iframe.locator("body").evaluate(
      (_body, msg) =>
        new Promise<OpReply>((resolve) => {
          const onMessage = (e: MessageEvent) => {
            if (
              e.data?.action === "timeline-op-result" &&
              e.data.id === msg.id
            ) {
              window.removeEventListener("message", onMessage);
              resolve({ value: e.data.value, error: e.data.error });
            }
          };
          window.addEventListener("message", onMessage);
          parent.postMessage({ action: "timeline-op", ...msg }, "*");
        }),
      { id: ++opId, op, args }
    );
    expect(reply.error, `${op} failed`).toBeUndefined();
    return reply.value;
  };
  const pluginEvents = async (type: string) =>
    ((await callTimeline("events")) as PluginEvent[]).filter(
      (e) => e.type === type
    );

  // Reads the timeline as the host page sees it. Dates become epoch ms so they
  // survive serialization out of page.evaluate.
  const readTimeline = () =>
    page.evaluate((): TimelineState => {
      const t = (
        window as unknown as {
          reearth?: {
            timeline?: {
              speed?: number;
              stepType?: string;
              rangeType?: string;
              isPlaying?: boolean;
              startTime?: Date;
              stopTime?: Date;
              currentTime?: Date;
            };
          };
        }
      ).reearth?.timeline;
      return {
        speed: t?.speed,
        stepType: t?.stepType,
        rangeType: t?.rangeType,
        isPlaying: t?.isPlaying,
        startTime: t?.startTime?.getTime(),
        stopTime: t?.stopTime?.getTime(),
        currentTime: t?.currentTime?.getTime()
      };
    });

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
    await pluginFixture.waitForIframeReady("Timeline Speed 10x");
  });

  test.afterAll(async () => {
    await context.close().catch(() => {});
    // Shared project is deleted by plugin-api-teardown — nothing to clean up here.
  });

  test.beforeEach(async () => {
    // Keep the clock from running into the next test.
    await clickButton("Timeline Pause");
    await expect.poll(async () => (await readTimeline()).isPlaying).toBe(false);
  });

  test.afterEach(async () => {
    // Unsubscribe and forget the events, so one test does not see the other's.
    await callTimeline("unsubscribe", "tick");
    await callTimeline("unsubscribe", "commit");
    await callTimeline("clear-events");
  });

  test("plugin widget iframe is mounted and timeline buttons are reachable", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-TIM-000"
    });

    for (const name of [
      "Timeline Speed 10x",
      "Timeline Step Fixed",
      "Timeline Range Bounced",
      "Timeline Set Time",
      "Timeline Play",
      "Timeline Pause"
    ]) {
      await expect(
        pluginFixture.iframe.getByRole("button", { name })
      ).toBeVisible();
    }
  });

  test("plugin setSpeed changes the timeline speed", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-TIM-001"
    });

    await clickButton("Timeline Speed 10x");

    await expect.poll(async () => (await readTimeline()).speed).toBe(10);
  });

  test("plugin setStepType changes the step type", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-TIM-002"
    });

    await clickButton("Timeline Step Fixed");

    await expect
      .poll(async () => (await readTimeline()).stepType)
      .toBe("fixed");
  });

  test("plugin setRangeType changes the range type", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-TIM-003"
    });

    await clickButton("Timeline Range Bounced");

    await expect
      .poll(async () => (await readTimeline()).rangeType)
      .toBe("bounced");
  });

  test("plugin setTime sets the start, stop and current time", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-TIM-004"
    });

    await clickButton("Timeline Set Time");

    await expect
      .poll(async () => (await readTimeline()).startTime)
      .toBe(Date.parse("2024-01-01T00:00:00Z"));
    const state = await readTimeline();
    expect(state.stopTime).toBe(Date.parse("2024-01-02T00:00:00Z"));
    expect(state.currentTime).toBe(Date.parse("2024-01-01T06:00:00Z"));
  });

  test("plugin play starts the timeline and pause stops it", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-TIM-005"
    });

    await clickButton("Timeline Play");
    await expect.poll(async () => (await readTimeline()).isPlaying).toBe(true);

    await clickButton("Timeline Pause");
    await expect.poll(async () => (await readTimeline()).isPlaying).toBe(false);
  });
  test("the plugin reads the same timeline state as the host", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-TIM-006"
    });

    await clickButton("Timeline Speed 10x");
    await clickButton("Timeline Step Fixed");
    await clickButton("Timeline Range Bounced");
    await clickButton("Timeline Set Time");
    await expect.poll(async () => (await readTimeline()).speed).toBe(10);

    await expect
      .poll(async () => (await callTimeline("read")) as PluginTimeline)
      .toMatchObject({
        startTime: "2024-01-01T00:00:00.000Z",
        stopTime: "2024-01-02T00:00:00.000Z",
        currentTime: "2024-01-01T06:00:00.000Z",
        isPlaying: false,
        speed: 10,
        stepType: "fixed",
        rangeType: "bounced"
      });
  });

  test("timeline.tick returns the current time", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-TIM-007"
    });

    await clickButton("Timeline Set Time");
    await expect
      .poll(async () => (await readTimeline()).currentTime)
      .toBe(Date.parse("2024-01-01T06:00:00Z"));

    expect(await callTimeline("tick")).toBe("2024-01-01T06:00:00.000Z");
  });

  test("timeline.on tick is called with the time while the timeline plays", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-TIM-008"
    });

    await clickButton("Timeline Set Time");
    await callTimeline("subscribe", "tick");
    await clickButton("Timeline Play");

    await expect
      .poll(async () => (await pluginEvents("tick")).length)
      .toBeGreaterThan(1);
    const [first] = await pluginEvents("tick");
    expect(Number.isNaN(Date.parse(first.arg as string))).toBe(false);
  });

  test("timeline.on tick with once is called one time", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-TIM-009"
    });

    await clickButton("Timeline Set Time");
    await callTimeline("subscribe", "tick", "once");
    await clickButton("Timeline Play");
    await expect
      .poll(async () => (await pluginEvents("tick")).length)
      .toBe(1);

    // The clock keeps running; the plugin must not get a second call.
    const before = (await readTimeline()).currentTime;
    await expect
      .poll(async () => (await readTimeline()).currentTime)
      .toBeGreaterThan(before ?? 0);
    expect(await pluginEvents("tick")).toHaveLength(1);
  });

  test("timeline.off stops the tick event", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-TIM-010"
    });

    await clickButton("Timeline Set Time");
    await callTimeline("subscribe", "tick");
    await callTimeline("unsubscribe", "tick");
    // Subscribing can call the handler once right away. Only calls after
    // unsubscribing count.
    await callTimeline("clear-events");
    await clickButton("Timeline Play");

    const before = (await readTimeline()).currentTime;
    await expect
      .poll(async () => (await readTimeline()).currentTime)
      .toBeGreaterThan(before ?? 0);
    expect(await pluginEvents("tick")).toHaveLength(0);
  });

  test("timeline.on commit is called when the plugin sets the time", async () => {
    test.info().annotations.push({
      type: "story",
      description: "PLUGIN-TIM-011"
    });

    await callTimeline("subscribe", "commit");
    await clickButton("Timeline Set Time");

    await expect
      .poll(async () => (await pluginEvents("commit")).length)
      .toBeGreaterThan(0);
  });
});
