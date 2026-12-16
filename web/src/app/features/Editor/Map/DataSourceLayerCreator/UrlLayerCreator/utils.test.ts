import { afterEach, describe, expect, it, vi } from "vitest";

import { checkResponse, inferFormat, isWmsUrl } from "./utils";

describe("isWmsUrl", () => {
  it.each([
    "https://maps.example.com/geoserver/wms",
    "https://maps.example.com/geoserver/wms/",
    "https://maps.example.com/cgi-bin/wms.cgi",
    "https://maps.example.com/cgi-bin/tokyo_wms.cgi?LAYERS=roads",
    "https://maps.example.com/ows?service=WMS&request=GetCapabilities",
    "https://maps.example.com/ows?SERVICE=wms"
  ])("recognises %s", (url) => {
    expect(isWmsUrl(url)).toBe(true);
  });

  it.each([
    "https://example.com/data/roads.geojson",
    "https://example.com/wms/roads.geojson",
    "https://example.com/ows?service=WFS",
    "not a url"
  ])("rejects %s", (url) => {
    expect(isWmsUrl(url)).toBe(false);
  });
});

describe("inferFormat", () => {
  it("picks WMS for a wms.cgi endpoint", () => {
    expect(inferFormat("https://maps.example.com/cgi-bin/wms.cgi")).toBe("wms");
  });

  it("still goes by the extension otherwise", () => {
    expect(inferFormat("https://example.com/data/roads.geojson")).toBe(
      "geojson"
    );
  });
});

describe("checkResponse (CZML)", () => {
  const SAMPLE_BYTES = 64 * 1024;
  // A minimal response streaming the body in chunks. A real `Response` can't
  // be read under jsdom with the web-streams polyfill on Node 24.
  const fakeResponse = (body: string) => {
    const bytes = new TextEncoder().encode(body);
    let offset = 0;
    const stream = {
      getReader: () => ({
        read: async () => {
          if (offset >= bytes.length) return { done: true, value: undefined };
          const value = bytes.slice(offset, offset + 16 * 1024);
          offset += value.length;
          return { done: false, value };
        },
        cancel: async () => undefined
      }),
      cancel: async () => undefined
    };
    return { ok: true, status: 200, body: stream } as unknown as Response;
  };
  const check = (body: string) => {
    vi.stubGlobal("fetch", async () => fakeResponse(body));
    return checkResponse(
      "https://example.com/data.czml",
      "czml",
      new AbortController().signal
    );
  };
  // Larger than the sample, so only the truncated-sample check runs.
  const pad = (packets: object[]) => {
    const body = JSON.stringify([
      ...packets,
      ...Array.from({ length: 4000 }, (_, i) => ({ id: `p${i}`, name: "x" }))
    ]);
    expect(new TextEncoder().encode(body).length).toBeGreaterThan(SAMPLE_BYTES);
    return body;
  };
  const longName = "x".repeat(70000);

  afterEach(() => vi.unstubAllGlobals());

  it("accepts a document packet with a version", async () => {
    expect(await check('[{"id":"document","version":"1.0"}]')).toBeUndefined();
    expect(
      await check(pad([{ id: "document", version: "1.0" }]))
    ).toBeUndefined();
  });

  it("accepts a version with escaped characters", async () => {
    const packet = '{"id":"document","version":"1\\u002e0"}';
    expect(await check(`[${packet}]`)).toBeUndefined();
    expect(await check(pad([]).replace(/^\[/, `[${packet},`))).toBeUndefined();
  });

  it("accepts a document packet that ends past the sample", async () => {
    expect(
      await check(pad([{ id: "document", name: longName, version: "1.0" }]))
    ).toBeUndefined();
  });

  it("rejects a document packet past the sample without a valid version", async () => {
    expect(
      await check(pad([{ id: "document", name: longName, version: "2.0" }]))
    ).toEqual({ reason: "invalidData" });
    expect(
      await check(pad([{ id: "document", version: "2.0", name: longName }]))
    ).toEqual({ reason: "invalidData" });
    expect(await check(pad([{ id: "document", name: longName }]))).toEqual({
      reason: "invalidData"
    });
  });

  it("rejects a document packet without a version", async () => {
    expect(await check('[{"id":"document"}]')).toEqual({
      reason: "invalidData"
    });
    expect(await check(pad([{ id: "document" }]))).toEqual({
      reason: "invalidData"
    });
  });

  it("rejects data whose first packet isn't the document packet", async () => {
    expect(
      await check(pad([{ id: "p", name: longName }, { id: "document" }]))
    ).toEqual({ reason: "invalidData" });
  });

  it("rejects a version Cesium can't read", async () => {
    expect(await check('[{"id":"document","version":1}]')).toEqual({
      reason: "invalidData"
    });
    expect(await check('[{"id":"document","version":"2.0"}]')).toEqual({
      reason: "invalidData"
    });
  });
});
