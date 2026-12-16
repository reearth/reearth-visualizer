import { describe, expect, it } from "vitest";

import { validateValue } from "./utils";

describe("validateValue (CZML)", () => {
  it("accepts a document packet with a version", () => {
    expect(
      validateValue('[{"id":"document","version":"1.0"}]', "czml")
    ).toBeUndefined();
  });

  it("rejects a document packet without a version", () => {
    expect(validateValue('[{"id":"document"}]', "czml")).toEqual({
      reason: "invalid"
    });
  });
});
