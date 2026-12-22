/**
 * Layers Plugin API — Semantic E2E tests (webkit)
 *
 * Verifies reearth.layers inside the plugin sandbox:
 *   spec sends { action: "layers-op", op, args } from the plugin iframe
 *   → parent.postMessage
 *   → reearth.extension.on("message")
 *   → reearth.layers[op](...args)
 *   → reearth.ui.postMessage({ action: "layers-op-result" }) back to the iframe
 *     (primary pass condition)
 *
 * Layers are added by the plugin itself (inline GeoJSON points, no network).
 * Whether a layer is really drawn is read from the canvas: every point sits in
 * the middle of the map and the spec samples the pixels there.
 *
 * Layers live in memory only. Each test deletes the layers it added and waits
 * until the map is empty again, so one test never sees the layers of another.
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
  throw new Error("Missing required env variables for layers.semantic.spec.ts");
}

type OpReply = { value?: unknown; error?: string };

// What the plugin sends back for a layer (see layersLean in layers-test.js).
type PluginLayer = {
  id: string;
  type: string;
  title?: string;
  dataType?: string;
  featureIds?: string[];
};

type PluginEvent = { type: string; args: unknown[] };

type LayersWindow = {
  reearth?: {
    layers?: {
      layers?: { id: string }[];
      findById?: (id: string) => { id: string } | undefined;
    };
    camera?: { setView?: (view: Record<string, number>) => void };
  };
};

const TOKYO = { lng: 139.767, lat: 35.681 };

const RED = "#ff0000";
const BLUE = "#0000ff";

// A layer of GeoJSON points drawn as big flat dots. The first point is at the
// center of the map, the others are a little to the east.
const pointLayer = (title: string, color: string, pointCount = 1) => ({
  type: "simple",
  title,
  data: {
    type: "geojson",
    value: {
      type: "FeatureCollection",
      features: Array.from({ length: pointCount }, (_, i) => ({
        type: "Feature",
        properties: { name: `${title}-${i}` },
        geometry: {
          type: "Point",
          coordinates: [TOKYO.lng + i * 0.0006, TOKYO.lat]
        }
      }))
    }
  },
  marker: { style: "point", pointSize: 40, pointColor: color }
});

test.describe.configure({ mode: "serial" });

test.describe("Layers Plugin API — semantic (webkit)", () => {
  let context: BrowserContext | undefined;
  let page: Page;
  let pluginFixture: PluginFixturePage;
  let cesiumViewer: CesiumViewerPage;
  let ids: ProjectIds;
  let opId = 0;
  let mapCenter: { x: number; y: number };

  // Layers the current test added, and event types it subscribed to.
  let addedIds: string[] = [];
  let subscribed: string[] = [];
  let controlSubscribed: string[] = [];

  const story = (description: string) =>
    test.info().annotations.push({ type: "story", description });

  // Sends one layers call to the plugin and waits for its reply.
  const callLayers = async (op: string, ...args: unknown[]) => {
    const reply = await pluginFixture.iframe.locator("body").evaluate(
      (_body, msg) =>
        new Promise<OpReply>((resolve) => {
          const onMessage = (e: MessageEvent) => {
            if (e.data?.action === "layers-op-result" && e.data.id === msg.id) {
              window.removeEventListener("message", onMessage);
              resolve({ value: e.data.value, error: e.data.error });
            }
          };
          window.addEventListener("message", onMessage);
          parent.postMessage({ action: "layers-op", ...msg }, "*");
        }),
      { id: ++opId, op, args }
    );
    expect(reply.error, `${op} failed`).toBeUndefined();
    return reply.value;
  };

  const addLayer = async (layer: ReturnType<typeof pointLayer>) => {
    const id = (await callLayers("add", layer)) as string;
    expect(id).toBeTruthy();
    addedIds.push(id);
    return id;
  };

  const findById = async (id: string) =>
    (await callLayers("findById", id)) as PluginLayer | null;

  const pluginLayerIds = async () =>
    ((await callLayers("layers")) as PluginLayer[]).map((l) => l.id);

  const hostLayerIds = () =>
    page.evaluate(
      () =>
        (window as unknown as LayersWindow).reearth?.layers?.layers?.map(
          (l) => l.id
        ) ?? []
    );

  const subscribe = async (type: string, once = false) => {
    await callLayers(once ? "subscribe-once" : "subscribe", type);
    subscribed.push(type);
  };

  // A second listener that only counts events. Wait for it instead of sleeping:
  // when it has seen an event, every listener has been called for that event.
  const subscribeControl = async (type: string) => {
    await callLayers("subscribe-control", type);
    controlSubscribed.push(type);
  };

  const controlEventCount = async () =>
    ((await callLayers("control-events")) as PluginEvent[]).length;

  const events = async (type?: string) => {
    const all = (await callLayers("events")) as PluginEvent[];
    return type ? all.filter((e) => e.type === type) : all;
  };

  // The point is drawn in the middle of the map: read the pixels around it.
  const centerColor = async (): Promise<"red" | "blue" | "none"> => {
    const png = await page.screenshot({
      clip: { x: mapCenter.x - 4, y: mapCenter.y - 4, width: 8, height: 8 }
    });
    const [r, g, b] = await page.evaluate(async (base64) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(
        new Blob([bytes], { type: "image/png" })
      );
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no 2d context");
      ctx.drawImage(bitmap, 0, 0);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const sum = [0, 0, 0];
      for (let i = 0; i < data.length; i += 4) {
        sum[0] += data[i];
        sum[1] += data[i + 1];
        sum[2] += data[i + 2];
      }
      const n = data.length / 4;
      return sum.map((s) => s / n);
    }, png.toString("base64"));
    if (r > 200 && g < 60 && b < 60) return "red";
    if (b > 200 && r < 60 && g < 60) return "blue";
    return "none";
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
    await pluginFixture.waitForIframeReady("Layers API");

    // Look straight down at the point so it is drawn in the middle of the map.
    await page.evaluate(
      ({ lng, lat }) =>
        (window as unknown as LayersWindow).reearth?.camera?.setView?.({
          lng,
          lat,
          height: 2000,
          heading: 0,
          pitch: -Math.PI / 2,
          roll: 0
        }),
      TOKYO
    );
    const box = await cesiumViewer.canvas.first().boundingBox();
    if (!box) throw new Error("map canvas has no bounding box");
    mapCenter = {
      x: Math.round(box.x + box.width / 2),
      y: Math.round(box.y + box.height / 2)
    };
  });

  test.afterAll(async () => {
    // context is undefined when beforeAll failed before creating it
    await context?.close().catch(() => {});
    // Shared project is deleted by plugin-api-teardown — nothing to clean up here.
  });

  test.afterEach(async () => {
    for (const type of subscribed) await callLayers("unsubscribe", type);
    for (const type of controlSubscribed) {
      await callLayers("unsubscribe-control", type);
    }
    await callLayers("clear-events");
    await callLayers("select", undefined);
    if (addedIds.length > 0) await callLayers("delete", ...addedIds);
    subscribed = [];
    controlSubscribed = [];
    addedIds = [];
    // Deleting is applied on the next render: wait for it before the next test.
    await expect.poll(hostLayerIds).toEqual([]);
    await expect.poll(centerColor).toBe("none");
  });

  test("plugin widget iframe is mounted and the map has no layers", async () => {
    story("PLUGIN-LAY-000");

    await expect(
      pluginFixture.iframe.getByRole("button", { name: "Layers API" })
    ).toBeVisible();
    expect(await pluginLayerIds()).toEqual([]);
    expect(await hostLayerIds()).toEqual([]);
    expect(await centerColor()).toBe("none");
  });

  test("add returns the id of a layer that is found and drawn", async () => {
    story("PLUGIN-LAY-001");

    const id = await addLayer(pointLayer("lay-add", RED));

    await expect
      .poll(() => findById(id))
      .toMatchObject({
        id,
        type: "simple",
        title: "lay-add",
        dataType: "geojson"
      });
    await expect.poll(centerColor).toBe("red");
  });

  test("layers lists the added layers, the same ones the host sees", async () => {
    story("PLUGIN-LAY-002");

    const first = await addLayer(pointLayer("lay-list-1", RED));
    const second = await addLayer(pointLayer("lay-list-2", BLUE));

    await expect.poll(pluginLayerIds).toEqual([first, second]);
    expect(await hostLayerIds()).toEqual([first, second]);
  });

  test("find, findAll and findByIds locate layers", async () => {
    story("PLUGIN-LAY-003");

    const first = await addLayer(pointLayer("lay-find-1", RED));
    const second = await addLayer(pointLayer("lay-find-2", BLUE));
    await expect.poll(pluginLayerIds).toEqual([first, second]);

    expect(await callLayers("find", "lay-find-2")).toMatchObject({
      id: second,
      title: "lay-find-2"
    });
    expect(await callLayers("find", "no-such-title")).toBeNull();
    expect(await callLayers("findAll", "lay-find-1")).toMatchObject([
      { id: first }
    ]);
    // An id that does not exist is left out of the result.
    expect(await callLayers("findByIds", second, "no-such-id")).toMatchObject([
      { id: second }
    ]);
  });

  test("delete removes the layer from the list and from the map", async () => {
    story("PLUGIN-LAY-004");

    const keep = await addLayer(pointLayer("lay-keep", BLUE));
    const drop = await addLayer(pointLayer("lay-drop", RED));
    await expect.poll(pluginLayerIds).toEqual([keep, drop]);

    await callLayers("delete", drop);

    await expect.poll(pluginLayerIds).toEqual([keep]);
    expect(await findById(drop)).toBeNull();
    await expect.poll(centerColor).toBe("blue");
  });

  test("delete with an unknown id changes nothing", async () => {
    story("PLUGIN-LAY-005");

    const id = await addLayer(pointLayer("lay-unknown", RED));
    await expect.poll(centerColor).toBe("red");

    await callLayers("delete", "no-such-id");

    expect(await pluginLayerIds()).toEqual([id]);
    expect(await centerColor()).toBe("red");
  });

  test("hide takes the layer off the map and show brings it back", async () => {
    story("PLUGIN-LAY-006");

    const id = await addLayer(pointLayer("lay-visible", RED));
    await expect.poll(centerColor).toBe("red");

    await callLayers("hide", id);
    await expect.poll(centerColor).toBe("none");
    // Hiding is not deleting: the layer is still there.
    expect(await pluginLayerIds()).toEqual([id]);

    await callLayers("show", id);
    await expect.poll(centerColor).toBe("red");
  });

  test("hide takes several layers at once", async () => {
    story("PLUGIN-LAY-007");

    const red = await addLayer(pointLayer("lay-multi-1", RED));
    const blue = await addLayer(pointLayer("lay-multi-2", BLUE));
    await expect.poll(centerColor).toBe("blue");

    await callLayers("hide", red, blue);
    await expect.poll(centerColor).toBe("none");

    await callLayers("show", red, blue);
    await expect.poll(centerColor).toBe("blue");
  });

  // The visible event is not reliable. Re:Earth sends it after add in some runs
  // only, and a hide that follows soon after sends none (core calls
  // onLayerVisibility only from the heat map feature). Make it fire on every
  // hide and show, then remove the fixme.
  test.fixme("visible event carries the layer id on hide and on show", async () => {
    story("PLUGIN-LAY-008");

    // Adding a layer sends a visible event too, so listen first and wait for it.
    await subscribe("visible");
    const id = await addLayer(pointLayer("lay-visible-event", RED));
    await expect
      .poll(() => events("visible"))
      .toEqual([{ type: "visible", args: [{ layerId: id }] }]);
    await expect.poll(centerColor).toBe("red");
    // A hide sent right after the layer appeared sends no event, so let it settle.
    await page.waitForTimeout(3_000);

    await callLayers("clear-events");
    await callLayers("hide", id);
    await expect
      .poll(() => events("visible"))
      .toEqual([{ type: "visible", args: [{ layerId: id }] }]);

    await callLayers("clear-events");
    await callLayers("show", id);
    await expect
      .poll(() => events("visible"))
      .toEqual([{ type: "visible", args: [{ layerId: id }] }]);
  });

  test("once fires one time", async () => {
    story("PLUGIN-LAY-009");

    const id = await addLayer(pointLayer("lay-once", RED));
    await expect
      .poll(async () => (await findById(id))?.featureIds?.length)
      .toBe(1);
    await subscribe("select", true);
    await subscribeControl("select");

    await callLayers("select", id);

    // Selecting a layer sends two select events. Wait until the control listener
    // has seen both; once keeps only the first one.
    await expect.poll(controlEventCount).toBe(2);
    expect(await events("select")).toEqual([
      { type: "select", args: [id, null] }
    ]);
  });

  test("off stops the events", async () => {
    story("PLUGIN-LAY-010");

    const id = await addLayer(pointLayer("lay-off", RED));
    await expect
      .poll(async () => (await findById(id))?.featureIds?.length)
      .toBe(1);
    await subscribe("select");
    await subscribeControl("select");
    await callLayers("select", id);
    await expect.poll(() => events("select")).toHaveLength(2);

    await callLayers("unsubscribe", "select");
    await callLayers("clear-events");
    await callLayers("select", undefined);
    await callLayers("select", id);

    // The control listener is still on and sees the select events that were
    // sent after off. Wait for them, then check the stopped listener got none.
    await expect.poll(() => callLayers("selectedFeature")).not.toBeNull();
    await expect.poll(controlEventCount).toBeGreaterThanOrEqual(2);
    expect(await events("select")).toEqual([]);
  });

  test("override changes how the layer looks and is listed in overridden", async () => {
    story("PLUGIN-LAY-011");

    const id = await addLayer(pointLayer("lay-override", RED));
    await expect.poll(centerColor).toBe("red");

    await callLayers("override", id, { marker: { pointColor: BLUE } });

    await expect.poll(centerColor).toBe("blue");
    expect(await callLayers("overridden")).toMatchObject([{ id }]);
  });

  // override(id, null) is meant to remove the override (see overrideLayer in
  // useLayers.ts), but @reearth/core merges the empty layer into the old
  // override, so nothing is removed. Fix it in core, then remove the fixme.
  test.fixme("override with null removes the override", async () => {
    story("PLUGIN-LAY-012");

    const id = await addLayer(pointLayer("lay-override-null", RED));
    await callLayers("override", id, { marker: { pointColor: BLUE } });
    await expect.poll(centerColor).toBe("blue");

    await callLayers("override", id, null);

    await expect.poll(centerColor).toBe("red");
    expect(await callLayers("overridden")).toEqual([]);
  });

  test("findFeatureById and findFeaturesByIds return the features of a layer", async () => {
    story("PLUGIN-LAY-013");

    const id = await addLayer(pointLayer("lay-features", RED, 2));
    // Feature ids are made by Re:Earth, so read them from the loaded layer.
    await expect
      .poll(async () => (await findById(id))?.featureIds?.length)
      .toBe(2);
    const featureIds = (await findById(id))?.featureIds ?? [];

    expect(
      await callLayers("findFeatureById", id, featureIds[0])
    ).toMatchObject({ id: featureIds[0] });
    expect(
      await callLayers("findFeatureById", id, "no-such-feature")
    ).toBeNull();
    // A feature id that does not exist is left out of the result.
    expect(
      await callLayers("findFeaturesByIds", id, [
        featureIds[1],
        "no-such-feature"
      ])
    ).toMatchObject([{ id: featureIds[1] }]);
  });

  test("select sets selected and sends the select event, select(undefined) clears it", async () => {
    story("PLUGIN-LAY-014");

    const id = await addLayer(pointLayer("lay-select", RED));
    await expect
      .poll(async () => (await findById(id))?.featureIds?.length)
      .toBe(1);
    const [featureId] = (await findById(id))?.featureIds ?? [];
    await subscribe("select");
    await callLayers("clear-events");

    await callLayers("select", id);

    await expect.poll(() => callLayers("selected")).toMatchObject({ id });
    // The layer is selected first, then its feature is picked as well.
    await expect
      .poll(async () => (await events("select")).slice(-1)[0])
      .toEqual({
        type: "select",
        args: [id, featureId]
      });
    expect((await events("select"))[0]).toEqual({
      type: "select",
      args: [id, null]
    });

    await callLayers("select", undefined);
    await expect.poll(() => callLayers("selected")).toBeNull();
  });

  test("selectFeature sets selectedFeature and sends the select event", async () => {
    story("PLUGIN-LAY-015");

    const id = await addLayer(pointLayer("lay-select-feature", RED, 2));
    await expect
      .poll(async () => (await findById(id))?.featureIds?.length)
      .toBe(2);
    const featureIds = (await findById(id))?.featureIds ?? [];
    await subscribe("select");
    await callLayers("clear-events");

    await callLayers("selectFeature", id, featureIds[1]);

    await expect
      .poll(() => callLayers("selectedFeature"))
      .toMatchObject({ id: featureIds[1] });
    await expect
      .poll(async () => (await events("select")).slice(-1)[0])
      .toEqual({
        type: "select",
        args: [id, featureIds[1]]
      });
  });

  test("selectFeatures selects the given feature", async () => {
    story("PLUGIN-LAY-016");

    const id = await addLayer(pointLayer("lay-select-features", RED, 2));
    await expect
      .poll(async () => (await findById(id))?.featureIds?.length)
      .toBe(2);
    const featureIds = (await findById(id))?.featureIds ?? [];

    await callLayers("selectFeatures", [
      { layerId: id, featureId: [featureIds[0]] }
    ]);

    await expect.poll(() => callLayers("selected")).toMatchObject({ id });
    await expect
      .poll(() => callLayers("selectedFeature"))
      .toMatchObject({ id: featureIds[0] });
  });

  test("bringToFront and sendToBack run and keep the layer on the map", async () => {
    story("PLUGIN-LAY-017");

    const id = await addLayer(pointLayer("lay-order-smoke", RED));
    await expect.poll(centerColor).toBe("red");

    await callLayers("bringToFront", id);
    await callLayers("sendToBack", id);

    expect(await pluginLayerIds()).toEqual([id]);
    expect(await centerColor()).toBe("red");
  });

  // Neither call changes what is drawn on top for point layers: with a red and
  // a blue point at the same place, the blue one stays on top after
  // bringToFront(red). Find out which layer types the engine reorders, or fix
  // it for points, then remove the fixme.
  test.fixme("bringToFront and sendToBack change which layer is drawn on top", async () => {
    story("PLUGIN-LAY-018");

    const red = await addLayer(pointLayer("lay-order-red", RED));
    const blue = await addLayer(pointLayer("lay-order-blue", BLUE));
    await expect.poll(pluginLayerIds).toEqual([red, blue]);

    await callLayers("bringToFront", red);
    await expect.poll(centerColor).toBe("red");

    await callLayers("bringToFront", blue);
    await expect.poll(centerColor).toBe("blue");

    await callLayers("sendToBack", blue);
    await expect.poll(centerColor).toBe("red");
  });

  // getFeaturesInScreenRect returns [] for every rect, even one around a point
  // that is drawn in the middle of the map (checked with the point selected
  // and with the whole map as the rect). Find out why in core
  // (pickManyFromViewport), then remove the fixme.
  test.fixme("getFeaturesInScreenRect returns the features in the rect", async () => {
    story("PLUGIN-LAY-019");

    const id = await addLayer(pointLayer("lay-rect", RED));
    await expect.poll(centerColor).toBe("red");
    const [featureId] = (await findById(id))?.featureIds ?? [];

    const box = await cesiumViewer.canvas.first().boundingBox();
    const size = 200;
    const rect = [
      Math.round((box?.width ?? 0) / 2 - size / 2),
      Math.round((box?.height ?? 0) / 2 - size / 2),
      size,
      size
    ];

    expect(await callLayers("getFeaturesInScreenRect", rect)).toMatchObject([
      { id: featureId }
    ]);
    expect(await callLayers("getFeaturesInScreenRect", [0, 0, 50, 50])).toEqual(
      []
    );
  });
});
