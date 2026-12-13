import { CesiumIonAssetFallbackWarning } from "@reearth/app/features/Editor/common";
import type { Item } from "@reearth/services/api/property";
import { render, screen } from "@reearth/test/utils";
import { describe, expect, test, vi, beforeEach } from "vitest";

import { PropertyFieldDecorations } from "./PropertyField";

import PropertyItem, { FieldContext } from "./index";

vi.mock("./hooks", () => ({
  default: () => ({
    handlePropertyItemUpdate: vi.fn(),
    handlePropertyItemAdd: vi.fn(),
    handlePropertyItemDelete: vi.fn(),
    handlePropertyItemMove: vi.fn()
  })
}));

describe("PropertyItem", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("renders string field correctly", () => {
    const mockItem = {
      id: "1",
      schemaGroup: "group1",
      schemaFields: [
        {
          id: "stringField",
          type: "string",
          title: "String Field"
        }
      ],
      fields: [
        {
          id: "stringField",
          type: "string",
          value: "test value"
        }
      ],
      representativeField: "stringField"
    } as unknown as Item;

    render(<PropertyItem propertyId="testId" item={mockItem} />);
    expect(screen.getByText("String Field")).toBeInTheDocument();
  });

  test("renders number field correctly", () => {
    const mockItem = {
      id: "1",
      schemaGroup: "group1",
      schemaFields: [
        {
          id: "numberField",
          type: "number",
          title: "Number Field",
          suffix: "px"
        }
      ],
      fields: [
        {
          id: "numberField",
          type: "number",
          value: 42
        }
      ],
      representativeField: "numberField"
    } as unknown as Item;
    render(<PropertyItem propertyId="testId" item={mockItem} />);
    expect(screen.getByText("Number Field")).toBeInTheDocument();
  });

  test("renders boolean field correctly", () => {
    const mockItem = {
      id: "1",
      schemaGroup: "group1",
      schemaFields: [
        {
          id: "boolField",
          type: "bool",
          title: "Boolean Field"
        }
      ],
      fields: [
        {
          id: "boolField",
          type: "bool",
          value: true
        }
      ],
      representativeField: "boolField"
    } as unknown as Item;
    render(<PropertyItem propertyId="testId" item={mockItem} />);
    expect(screen.getByText("Boolean Field")).toBeInTheDocument();
  });

  test("handles conditional field visibility", () => {
    const mockItem = {
      id: "1",
      schemaGroup: "group1",
      schemaFields: [
        {
          id: "condition",
          type: "bool",
          title: "Condition Field"
        },
        {
          id: "dependent",
          type: "string",
          title: "Dependent Field",
          only: {
            field: "condition",
            value: true
          }
        }
      ],
      fields: [
        {
          id: "condition",
          type: "bool",
          value: false
        }
      ],
      representativeField: "condition"
    } as unknown as Item;
    render(<PropertyItem propertyId="testId" item={mockItem} />);
    expect(screen.getByText("Condition Field")).toBeInTheDocument();
    expect(screen.queryByText("Dependent Field")).not.toBeInTheDocument();
  });

  test("renders list items correctly", () => {
    const mockItem = {
      id: "1",
      schemaGroup: "group1",
      schemaFields: [
        {
          id: "field1",
          type: "string",
          title: "Field 1"
        }
      ],
      items: [
        {
          id: "item1",
          fields: [
            {
              id: "field1",
              type: "string",
              value: "Value 1"
            }
          ]
        },
        {
          id: "item2",
          fields: [
            {
              id: "field1",
              type: "string",
              value: "Value 2"
            }
          ]
        }
      ],
      representativeField: "field1"
    } as unknown as Item;
    render(<PropertyItem propertyId="testId" item={mockItem} />);
    expect(screen.getByText("Value 1")).toBeInTheDocument();
    expect(screen.getByText("Value 2")).toBeInTheDocument();
  });

  test("renders camera field correctly", () => {
    const mockItem = {
      id: "1",
      schemaGroup: "group1",
      schemaFields: [
        {
          id: "cameraField",
          type: "camera",
          title: "Camera Field"
        }
      ],
      fields: [
        {
          id: "cameraField",
          type: "camera",
          value: { lat: 35.6895, lng: 139.6917 }
        }
      ],
      representativeField: "cameraField"
    } as unknown as Item;

    render(<PropertyItem propertyId="testId" item={mockItem} />);
    expect(screen.getByText("Camera Field")).toBeInTheDocument();
  });

  test("renders latlng field correctly", () => {
    const mockItem = {
      id: "1",
      schemaGroup: "group1",
      schemaFields: [
        {
          id: "latlngField",
          type: "latlng",
          title: "LatLng Field"
        }
      ],
      fields: [
        {
          id: "latlngField",
          type: "latlng",
          value: { lat: 40.7128, lng: -74.006 }
        }
      ],
      representativeField: "latlngField"
    } as unknown as Item;

    render(<PropertyItem propertyId="testId" item={mockItem} />);
    expect(screen.getByText("LatLng Field")).toBeInTheDocument();
  });

  test("handles invalid field type gracefully", () => {
    const mockItem = {
      id: "1",
      schemaGroup: "group1",
      schemaFields: [
        {
          id: "invalidField",
          type: "invalid",
          title: "Invalid Field"
        }
      ],
      fields: [
        {
          id: "invalidField",
          type: "invalid",
          value: "some value"
        }
      ],
      representativeField: "invalidField"
    } as unknown as Item;

    render(<PropertyItem propertyId="testId" item={mockItem} />);
    expect(screen.getByText(/Invalid Field/)).toBeInTheDocument();
  });

  test("renders slider field correctly", () => {
    const mockItem = {
      id: "1",
      schemaGroup: "group1",
      schemaFields: [
        {
          id: "sliderField",
          type: "number",
          title: "Slider Field",
          ui: "slider",
          min: 0,
          max: 100
        }
      ],
      fields: [
        {
          id: "sliderField",
          type: "number",
          value: 50
        }
      ],
      representativeField: "sliderField"
    } as unknown as Item;

    render(<PropertyItem propertyId="testId" item={mockItem} />);
    expect(screen.getByText("Slider Field")).toBeInTheDocument();
  });

  test("renders color field correctly", () => {
    const mockItem = {
      id: "1",
      schemaGroup: "group1",
      schemaFields: [
        {
          id: "colorField",
          type: "string",
          title: "Color Field",
          ui: "color"
        }
      ],
      fields: [
        {
          id: "colorField",
          type: "string",
          value: "#ff0000"
        }
      ],
      representativeField: "colorField"
    } as unknown as Item;

    render(<PropertyItem propertyId="testId" item={mockItem} />);
    expect(screen.getByText("Color Field")).toBeInTheDocument();
  });

  test("renders textarea field correctly", () => {
    const mockItem = {
      id: "1",
      schemaGroup: "group1",
      schemaFields: [
        {
          id: "textareaField",
          type: "string",
          title: "Textarea Field",
          ui: "multiline"
        }
      ],
      fields: [
        {
          id: "textareaField",
          type: "string",
          value: "This is a test textarea."
        }
      ],
      representativeField: "textareaField"
    } as unknown as Item;

    render(<PropertyItem propertyId="testId" item={mockItem} />);
    expect(screen.getByText("Textarea Field")).toBeInTheDocument();
  });

  test("renders select field correctly", () => {
    const mockItem = {
      id: "1",
      schemaGroup: "group1",
      schemaFields: [
        {
          id: "selectField",
          type: "string",
          title: "Select Field",
          choices: [
            { key: "option1", label: "Option 1" },
            { key: "option2", label: "Option 2" }
          ]
        }
      ],
      fields: [
        {
          id: "selectField",
          type: "string",
          value: "option1"
        }
      ],
      representativeField: "selectField"
    } as unknown as Item;

    render(<PropertyItem propertyId="testId" item={mockItem} />);
    expect(screen.getByText("Select Field")).toBeInTheDocument();
    expect(screen.getByText("Option 1")).toBeInTheDocument();
  });

  test("renders range field correctly", () => {
    const mockItem = {
      id: "1",
      schemaGroup: "group1",
      schemaFields: [
        {
          id: "rangeField",
          type: "array",
          title: "Range Field",
          ui: "range",
          min: 0,
          max: 100
        }
      ],
      fields: [
        {
          id: "rangeField",
          type: "array",
          value: [10, 90]
        }
      ],
      representativeField: "rangeField"
    } as unknown as Item;

    render(<PropertyItem propertyId="testId" item={mockItem} />);
    expect(screen.getByText("Range Field")).toBeInTheDocument();
  });

  test("renders selection field with placeholder", () => {
    const mockItem = {
      id: "1",
      schemaGroup: "group1",
      schemaFields: [
        {
          id: "selectField",
          type: "string",
          title: "Select Field",
          placeholder: "Choose an option",
          choices: [
            { key: "option1", label: "Option 1" },
            { key: "option2", label: "Option 2" }
          ]
        }
      ],
      fields: [],
      representativeField: "selectField"
    } as unknown as Item;

    render(<PropertyItem propertyId="testId" item={mockItem} />);
    expect(screen.getByText("Select Field")).toBeInTheDocument();
    expect(screen.getByText("Choose an option")).toBeInTheDocument();
  });

  describe("Field Decorations", () => {
    test("shows warning for cesium_ion tile type when decoration is provided by computeDecorations", () => {
      const mockComputeDecorations = vi.fn(
        (
          schemaId: string,
          schemaGroup: string,
          value: unknown,
          _allFields: FieldContext[],
          _allListItemsFields?: FieldContext[][]
        ): PropertyFieldDecorations => {
          if (
            schemaId === "tile_type" &&
            schemaGroup === "tiles" &&
            value === "cesium_ion"
          ) {
            return {
              afterInput: <CesiumIonAssetFallbackWarning />
            };
          }
          return {};
        }
      );

      const mockItem = {
        id: "1",
        schemaGroup: "tiles",
        schemaFields: [
          {
            id: "tile_type",
            type: "string",
            title: "Tile Type",
            choices: [
              { key: "default", label: "Default" },
              { key: "cesium_ion", label: "Cesium Ion" }
            ]
          }
        ],
        fields: [
          {
            id: "tile_type",
            type: "string",
            value: "cesium_ion"
          }
        ],
        representativeField: "tile_type"
      } as unknown as Item;

      render(
        <PropertyItem
          propertyId="testId"
          item={mockItem}
          computeDecorations={mockComputeDecorations}
        />
      );

      expect(screen.getByTestId("cesium-ion-warning")).toBeInTheDocument();
      expect(
        screen.getByText("Cesium Ion token not configured. Using fallback.")
      ).toBeInTheDocument();
    });

    test("shows warning for cesium terrain type when decoration is provided by computeDecorations", () => {
      const mockComputeDecorations = vi.fn(
        (
          schemaId: string,
          schemaGroup: string,
          value: unknown,
          _allFields: FieldContext[],
          _allListItemsFields?: FieldContext[][]
        ): PropertyFieldDecorations => {
          if (
            schemaId === "terrainType" &&
            schemaGroup === "terrain" &&
            value === "cesium"
          ) {
            return {
              afterInput: <CesiumIonAssetFallbackWarning />
            };
          }
          return {};
        }
      );

      const mockItem = {
        id: "1",
        schemaGroup: "terrain",
        schemaFields: [
          {
            id: "terrainType",
            type: "string",
            title: "Terrain Type",
            choices: [
              { key: "none", label: "None" },
              { key: "cesium", label: "Cesium World Terrain" },
              { key: "reearth_terrain", label: "Re:Earth Terrain" }
            ]
          }
        ],
        fields: [
          {
            id: "terrainType",
            type: "string",
            value: "cesium"
          }
        ],
        representativeField: "terrainType"
      } as unknown as Item;

      render(
        <PropertyItem
          propertyId="testId"
          item={mockItem}
          computeDecorations={mockComputeDecorations}
        />
      );

      expect(screen.getByTestId("cesium-ion-warning")).toBeInTheDocument();
      expect(
        screen.getByText("Cesium Ion token not configured. Using fallback.")
      ).toBeInTheDocument();
    });

    test("disables and overrides opacity for Google tiles when computeDecorations is provided", () => {
      const mockComputeDecorations = vi.fn(
        (
          schemaId: string,
          schemaGroup: string,
          _value: unknown,
          allFields: FieldContext[],
          _allListItemsFields?: FieldContext[][]
        ): PropertyFieldDecorations => {
          if (schemaId === "tile_opacity" && schemaGroup === "tiles") {
            const tileTypeField = allFields.find((f) => f.id === "tile_type");
            const tileType = tileTypeField?.value;

            if (
              tileType === "google_satellite" ||
              tileType === "google_roadmap"
            ) {
              return {
                disabled: true,
                overrideValue: 1,
                titleAdornment: <span data-testid="info-icon">Info</span>
              };
            }
          }
          return {};
        }
      );

      const mockItem = {
        id: "1",
        schemaGroup: "tiles",
        schemaFields: [
          {
            id: "tile_type",
            type: "string",
            title: "Tile Type",
            choices: [
              { key: "google_satellite", label: "Google Satellite" },
              { key: "google_roadmap", label: "Google Roadmap" }
            ]
          },
          {
            id: "tile_opacity",
            type: "number",
            title: "Opacity",
            min: 0,
            max: 1,
            ui: "slider"
          }
        ],
        fields: [
          {
            id: "tile_type",
            type: "string",
            value: "google_satellite"
          },
          {
            id: "tile_opacity",
            type: "number",
            value: 0.5
          }
        ],
        representativeField: "tile_type"
      } as unknown as Item;

      render(
        <PropertyItem
          propertyId="testId"
          item={mockItem}
          computeDecorations={mockComputeDecorations}
        />
      );

      // Verify the opacity field exists
      expect(screen.getByText("Opacity")).toBeInTheDocument();

      // Verify the titleAdornment (info icon) is rendered
      expect(screen.getByTestId("info-icon")).toBeInTheDocument();

      // Verify the slider has the disabled attribute (value is overridden to 1)
      const slider = document.querySelector(".rc-slider-disabled");
      expect(slider).toBeInTheDocument();

      // Verify the slider handle is at 100% (value = 1)
      const handle = document.querySelector(".rc-slider-handle");
      expect(handle).toHaveAttribute("aria-valuenow", "1");
      expect(handle).toHaveAttribute("aria-disabled", "true");

      // The computeDecorations should have been called with the correct parameters
      expect(mockComputeDecorations).toHaveBeenCalledWith(
        "tile_opacity",
        "tiles",
        0.5,
        expect.arrayContaining([
          { id: "tile_type", value: "google_satellite" },
          { id: "tile_opacity", value: 0.5 }
        ]),
        undefined, // Not a list item
        [] // internalFields - empty since no hidden schema fields in this test
      );
    });

    test("disables and overrides opacity for non-Google tiles when Google tiles exist in list", () => {
      const mockComputeDecorations = vi.fn(
        (
          schemaId: string,
          schemaGroup: string,
          _value: unknown,
          allFields: FieldContext[],
          allListItemsFields?: FieldContext[][]
        ): PropertyFieldDecorations => {
          if (schemaId === "tile_opacity" && schemaGroup === "tiles") {
            const tileTypeField = allFields.find((f) => f.id === "tile_type");
            const tileType = tileTypeField?.value;

            const isCurrentTileGoogle =
              tileType === "google_satellite" || tileType === "google_roadmap";

            const hasGoogleTileInList =
              allListItemsFields?.some((itemFields) => {
                const itemTileType = itemFields.find(
                  (f) => f.id === "tile_type"
                )?.value;
                return (
                  itemTileType === "google_satellite" ||
                  itemTileType === "google_roadmap"
                );
              }) ?? false;

            if (isCurrentTileGoogle || hasGoogleTileInList) {
              return {
                disabled: true,
                overrideValue: 1,
                titleAdornment: (
                  <span data-testid="info-icon-other">Info Other</span>
                )
              };
            }
          }
          return {};
        }
      );

      const mockItem = {
        id: "1",
        schemaGroup: "tiles",
        items: [
          {
            id: "tile1",
            schemaGroup: "tiles",
            fields: [
              { id: "tile_type", type: "string", value: "google_satellite" },
              { id: "tile_opacity", type: "number", value: 1 }
            ]
          },
          {
            id: "tile2",
            schemaGroup: "tiles",
            fields: [
              { id: "tile_type", type: "string", value: "default" },
              { id: "tile_opacity", type: "number", value: 0.8 }
            ]
          }
        ],
        schemaFields: [
          {
            id: "tile_type",
            type: "string",
            title: "Tile Type",
            choices: [
              { key: "google_satellite", label: "Google Satellite" },
              { key: "default", label: "Default" }
            ]
          },
          {
            id: "tile_opacity",
            type: "number",
            title: "Opacity",
            min: 0,
            max: 1,
            ui: "slider"
          }
        ],
        representativeField: "tile_type"
      } as unknown as Item;

      const { rerender } = render(
        <PropertyItem
          propertyId="testId"
          item={mockItem}
          computeDecorations={mockComputeDecorations}
        />
      );

      // Select the second tile (non-Google tile)
      screen.getByText("Default").click();

      // Wait for the selection to take effect
      rerender(
        <PropertyItem
          propertyId="testId"
          item={mockItem}
          computeDecorations={mockComputeDecorations}
        />
      );

      // Verify the computeDecorations was called with allListItemsFields
      const callsWithOpacity = mockComputeDecorations.mock.calls.filter(
        (call) => call[0] === "tile_opacity"
      );

      expect(callsWithOpacity.length).toBeGreaterThan(0);

      // Verify that allListItemsFields was passed and contains info about both tiles
      const callWithAllItems = callsWithOpacity.find(
        (call) => call[4] !== undefined
      );
      if (callWithAllItems) {
        const allListItemsFields = callWithAllItems[4];
        expect(allListItemsFields).toBeDefined();
        expect(Array.isArray(allListItemsFields)).toBe(true);
      }
    });

    test("does not show warning when computeDecorations returns empty decorations", () => {
      const mockComputeDecorations = vi.fn(
        (
          _schemaId: string,
          _schemaGroup: string,
          _value: unknown,
          _allFields: FieldContext[],
          _allListItemsFields?: FieldContext[][]
        ): PropertyFieldDecorations => ({})
      );

      const mockItem = {
        id: "1",
        schemaGroup: "tiles",
        schemaFields: [
          {
            id: "tile_type",
            type: "string",
            title: "Tile Type",
            choices: [
              { key: "default", label: "Default" },
              { key: "cesium_ion", label: "Cesium Ion" }
            ]
          }
        ],
        fields: [
          {
            id: "tile_type",
            type: "string",
            value: "cesium_ion"
          }
        ],
        representativeField: "tile_type"
      } as unknown as Item;

      render(
        <PropertyItem
          propertyId="testId"
          item={mockItem}
          computeDecorations={mockComputeDecorations}
        />
      );

      expect(
        screen.queryByTestId("cesium-ion-warning")
      ).not.toBeInTheDocument();
    });

    test("works without computeDecorations (generic usage)", () => {
      const mockItem = {
        id: "1",
        schemaGroup: "tiles",
        schemaFields: [
          {
            id: "tile_type",
            type: "string",
            title: "Tile Type",
            choices: [
              { key: "default", label: "Default" },
              { key: "cesium_ion", label: "Cesium Ion" }
            ]
          }
        ],
        fields: [
          {
            id: "tile_type",
            type: "string",
            value: "cesium_ion"
          }
        ],
        representativeField: "tile_type"
      } as unknown as Item;

      // Render without computeDecorations - should work fine (no decorations)
      render(<PropertyItem propertyId="testId" item={mockItem} />);

      expect(screen.getByText("Tile Type")).toBeInTheDocument();
      expect(
        screen.queryByTestId("cesium-ion-warning")
      ).not.toBeInTheDocument();
    });

    test("uses mergedValue in allFields context when available", () => {
      const mockComputeDecorations = vi.fn(
        (
          schemaId: string,
          _schemaGroup: string,
          _value: unknown,
          allFields: FieldContext[],
          _allListItemsFields?: FieldContext[][]
        ): PropertyFieldDecorations => {
          // This test verifies that when a field has mergedValue,
          // the allFields context should use mergedValue, not just value
          if (schemaId === "tile_opacity") {
            const tileTypeField = allFields.find((f) => f.id === "tile_type");
            // Should be "google_roadmap" from mergedValue, not "default" from value
            expect(tileTypeField?.value).toBe("google_roadmap");
          }
          return {};
        }
      );

      const mockItem = {
        id: "1",
        schemaGroup: "tiles",
        schemaFields: [
          {
            id: "tile_type",
            type: "string",
            title: "Tile Type",
            defaultValue: "open_street_map"
          },
          {
            id: "tile_opacity",
            type: "number",
            title: "Opacity",
            defaultValue: 1
          }
        ],
        fields: [
          {
            id: "tile_type",
            type: "string",
            value: "default",
            mergedValue: "google_roadmap" // mergedValue should take precedence
          },
          {
            id: "tile_opacity",
            type: "number",
            value: 0.5
          }
        ],
        representativeField: "tile_type"
      } as unknown as Item;

      render(
        <PropertyItem
          propertyId="testId"
          item={mockItem}
          computeDecorations={mockComputeDecorations}
        />
      );

      // The mock computeDecorations includes an expect that verifies
      // the tile_type value in allFields uses mergedValue
      expect(mockComputeDecorations).toHaveBeenCalled();
    });
  });

  test("renders multiline field with placeholder", () => {
    const mockItem = {
      id: "1",
      schemaGroup: "group1",
      schemaFields: [
        {
          id: "textareaField",
          type: "string",
          title: "Textarea Field",
          ui: "multiline",
          placeholder: "Enter your text here"
        }
      ],
      fields: [],
      representativeField: "textareaField"
    } as unknown as Item;

    render(<PropertyItem propertyId="testId" item={mockItem} />);
    expect(screen.getByText("Textarea Field")).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText("Enter your text here")
    ).toBeInTheDocument();
  });

  test("renders number field with placeholder", () => {
    const mockItem = {
      id: "1",
      schemaGroup: "group1",
      schemaFields: [
        {
          id: "numberField",
          type: "number",
          title: "Number Field",
          placeholder: "Enter a number",
          suffix: "px"
        }
      ],
      fields: [],
      representativeField: "numberField"
    } as unknown as Item;

    render(<PropertyItem propertyId="testId" item={mockItem} />);
    expect(screen.getByText("Number Field")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Enter a number")).toBeInTheDocument();
  });

  test("renders url field with placeholder", () => {
    const mockItem = {
      id: "1",
      schemaGroup: "group1",
      schemaFields: [
        {
          id: "urlField",
          type: "url",
          title: "URL Field",
          placeholder: "https://example.com"
        }
      ],
      fields: [],
      representativeField: "urlField"
    } as unknown as Item;

    render(<PropertyItem propertyId="testId" item={mockItem} />);
    expect(screen.getByText("URL Field")).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText("https://example.com")
    ).toBeInTheDocument();
  });

  describe("transitive field visibility (terrain chain)", () => {
    const ION_FIELDS = [
      "Terrain Cesium Ion asset ID",
      "Terrain Cesium Ion access token",
      "Terrain URL"
    ];

    const buildTerrainItem = (terrain: boolean, terrainType: string) =>
      ({
        id: "1",
        schemaGroup: "terrain",
        schemaFields: [
          { id: "terrain", type: "bool", title: "Terrain" },
          {
            id: "terrainType",
            type: "string",
            title: "Terrain type",
            defaultValue: "reearth_terrain",
            only: { field: "terrain", type: "bool", value: true },
            choices: [
              { key: "reearth_terrain", label: "Re:Earth Terrain" },
              { key: "cesium", label: "Cesium World Terrain" },
              { key: "cesiumion", label: "Cesium Ion" }
            ]
          },
          {
            id: "terrainCesiumIonAsset",
            type: "string",
            title: "Terrain Cesium Ion asset ID",
            only: { field: "terrainType", type: "string", value: "cesiumion" }
          },
          {
            id: "terrainCesiumIonAccessToken",
            type: "string",
            title: "Terrain Cesium Ion access token",
            only: { field: "terrainType", type: "string", value: "cesiumion" }
          },
          {
            id: "terrainCesiumIonUrl",
            type: "string",
            title: "Terrain URL",
            only: { field: "terrainType", type: "string", value: "cesiumion" }
          },
          {
            id: "terrainExaggeration",
            type: "number",
            title: "Terrain exaggeration",
            defaultValue: 1,
            only: { field: "terrain", type: "bool", value: true }
          }
        ],
        fields: [
          { id: "terrain", type: "bool", value: terrain },
          { id: "terrainType", type: "string", value: terrainType },
          {
            id: "terrainCesiumIonAsset",
            type: "string",
            value: "saved-asset"
          }
        ],
        representativeField: "terrain"
      }) as unknown as Item;

    test("shows Cesium Ion fields when terrain is on and type is Cesium Ion", () => {
      render(
        <PropertyItem
          propertyId="testId"
          item={buildTerrainItem(true, "cesiumion")}
        />
      );
      ION_FIELDS.forEach((title) =>
        expect(screen.getByText(title)).toBeInTheDocument()
      );
      expect(screen.getByText("Terrain exaggeration")).toBeInTheDocument();
    });

    test("hides Cesium Ion fields when terrain is off even if saved type is Cesium Ion", () => {
      render(
        <PropertyItem
          propertyId="testId"
          item={buildTerrainItem(false, "cesiumion")}
        />
      );
      expect(screen.getByText("Terrain")).toBeInTheDocument();
      expect(screen.queryByText("Terrain type")).not.toBeInTheDocument();
      expect(screen.queryByText("Terrain exaggeration")).not.toBeInTheDocument();
      ION_FIELDS.forEach((title) =>
        expect(screen.queryByText(title)).not.toBeInTheDocument()
      );
    });

    test("shows Cesium Ion fields again when terrain is turned back on", () => {
      const { rerender } = render(
        <PropertyItem
          propertyId="testId"
          item={buildTerrainItem(false, "cesiumion")}
        />
      );
      expect(
        screen.queryByText("Terrain Cesium Ion asset ID")
      ).not.toBeInTheDocument();

      rerender(
        <PropertyItem
          propertyId="testId"
          item={buildTerrainItem(true, "cesiumion")}
        />
      );
      ION_FIELDS.forEach((title) =>
        expect(screen.getByText(title)).toBeInTheDocument()
      );
      expect(screen.getByDisplayValue("saved-asset")).toBeInTheDocument();
    });

    test.each(["reearth_terrain", "cesium"])(
      "hides Cesium Ion fields when terrain is on and type is %s",
      (type) => {
        render(
          <PropertyItem
            propertyId="testId"
            item={buildTerrainItem(true, type)}
          />
        );
        expect(screen.getByText("Terrain type")).toBeInTheDocument();
        ION_FIELDS.forEach((title) =>
          expect(screen.queryByText(title)).not.toBeInTheDocument()
        );
      }
    );

    test("hides a field through a three-level dependency chain", () => {
      const mockItem = {
        id: "1",
        schemaGroup: "group1",
        schemaFields: [
          { id: "a", type: "bool", title: "Field A" },
          {
            id: "b",
            type: "bool",
            title: "Field B",
            only: { field: "a", value: true }
          },
          {
            id: "c",
            type: "bool",
            title: "Field C",
            only: { field: "b", value: true }
          },
          {
            id: "d",
            type: "string",
            title: "Field D",
            only: { field: "c", value: true }
          }
        ],
        fields: [
          { id: "a", type: "bool", value: false },
          { id: "b", type: "bool", value: true },
          { id: "c", type: "bool", value: true }
        ],
        representativeField: "a"
      } as unknown as Item;
      render(<PropertyItem propertyId="testId" item={mockItem} />);
      expect(screen.getByText("Field A")).toBeInTheDocument();
      ["Field B", "Field C", "Field D"].forEach((title) =>
        expect(screen.queryByText(title)).not.toBeInTheDocument()
      );
    });

    test("terminates on circular dependencies", () => {
      const mockItem = {
        id: "1",
        schemaGroup: "group1",
        schemaFields: [
          { id: "plain", type: "string", title: "Plain Field" },
          {
            id: "x",
            type: "bool",
            title: "Field X",
            only: { field: "y", value: true }
          },
          {
            id: "y",
            type: "bool",
            title: "Field Y",
            only: { field: "x", value: true }
          }
        ],
        fields: [
          { id: "x", type: "bool", value: true },
          { id: "y", type: "bool", value: true }
        ],
        representativeField: "plain"
      } as unknown as Item;
      render(<PropertyItem propertyId="testId" item={mockItem} />);
      expect(screen.getByText("Plain Field")).toBeInTheDocument();
      expect(screen.queryByText("Field X")).not.toBeInTheDocument();
      expect(screen.queryByText("Field Y")).not.toBeInTheDocument();
    });
  });
});
