# Layers Plugin API E2E

Tests for `reearth.layers`. Spec: `layers.semantic.spec.ts`.
Fixture: `../../fixtures/plugins/reearth-api-test/layers-test.js`.
For the shared setup, see [README.md](./README.md).

## How it works

The plugin adds its own layers, so the tests need no network and no GraphQL.

```
spec sends { action: "layers-op", id, op, args } from the iframe
  → reearth.extension.on("message")
  → reearth.layers[op](...args)
  → reearth.ui.postMessage({ action: "layers-op-result", id, value | error })
```

One message runs one call. The spec decides the steps, so a failure points at the call that broke.

### Ops

| Op                                                         | What it does                                                                            |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| any `reearth.layers` method (`add`, `hide`, `select`, ...) | Calls it with `args`                                                                    |
| `layers`, `overridden`, `selected`, `selectedFeature`      | Reads the property                                                                      |
| `find`, `findAll`                                          | The arg is a title. The plugin builds the predicate, because a function cannot be sent. |
| `subscribe`, `subscribe-once`, `unsubscribe`               | `on`, `once` and `off` for an event type                                                |
| `events`, `clear-events`                                   | Reads or clears the events the plugin got                                               |

### What a layer looks like to the spec

A layer from the sandbox is lazy: only `id` is enumerable. The fixture reads these fields by name:
`id`, `type`, `title`, `dataType` (from `data.type`) and `featureIds` (from `computed.features`).

Feature ids are made by Re:Earth. They are **not** the GeoJSON `id`. Read them from `featureIds`.

### How the spec sees a layer on the map

Every test layer is a big flat point in the middle of the map, and the camera looks straight down at it. `centerColor()` reads the pixels there and returns `red`, `blue` or `none`. This shows if a layer is really drawn, hidden, deleted or restyled.

The marker needs `style: "point"`. Without it Re:Earth draws the default pin icon.

### Isolation

Layers live in memory only. `afterEach` deletes the layers the test added, removes its listeners, clears the selection, and waits until the host has no layers and the center is empty again.

## Tests

| ID  | What it checks                                                     |
| --- | ------------------------------------------------------------------ |
| 000 | Widget is reachable, the map has no layers                         |
| 001 | `add` returns an id, `findById` finds it, it is drawn              |
| 002 | `layers` lists the layers, same as the host                        |
| 003 | `find`, `findAll`, `findByIds` (unknown ids are left out)          |
| 004 | `delete` removes a layer from the list and from the map            |
| 005 | `delete` with an unknown id changes nothing                        |
| 006 | `hide` removes it from the map, `show` brings it back              |
| 007 | `hide` and `show` with many ids                                    |
| 008 | `visible` event (fixme)                                            |
| 009 | `once` fires one time (uses the `select` event)                    |
| 010 | `off` stops the events (uses the `select` event)                   |
| 011 | `override` changes the look and is listed in `overridden`          |
| 012 | `override(id, null)` removes the override (fixme)                  |
| 013 | `findFeatureById`, `findFeaturesByIds`                             |
| 014 | `select`, `selected`, and the `select` event                       |
| 015 | `selectFeature`, `selectedFeature`, and the `select` event         |
| 016 | `selectFeatures` with one feature                                  |
| 017 | `bringToFront`, `sendToBack` run and keep the layer                |
| 018 | `bringToFront`, `sendToBack` change the draw order (fixme)         |
| 019 | `getFeaturesInScreenRect` returns the features in the rect (fixme) |

## Known problems (`test.fixme`)

Each fixme has a comment in the spec. Remove the `fixme` when the problem is fixed.

| Test | Problem                                                                                                              |
| ---- | -------------------------------------------------------------------------------------------------------------------- |
| 008  | The `visible` event is not reliable. It does not always fire after `add`, and a `hide` right after `add` sends none. |
| 012  | `override(id, null)` should remove the override, but core merges the empty layer into the old one.                   |
| 018  | Neither call changes the draw order of point layers.                                                                 |
| 019  | `getFeaturesInScreenRect` returns `[]` for every rect, also around a visible point.                                  |

## Not covered

- `edit` event: needs the 3D model gizmo in the editor.
- `load` event: does not fire for inline GeoJSON.
- `selectFeatures` with many features: `selected` and `selectedFeature` stay empty.
- The `condition` argument of `getFeaturesInScreenRect`: a function cannot be sent from the plugin.

## Things to know

- The `select` event comes twice when a layer is selected: `[layerId, null]`, then `[layerId, featureId]` (the first feature is picked too).
- `findByIds` leaves out ids that do not exist. Its type says the result can hold `undefined`.
- Add a field to `layersLean` in `layers-test.js` when a test needs to read another layer field.
- After changing the fixture: `node build-plugin.js` and `zip -j ../reearth-api-test.zip reearth.yml reearth-api-test.js` in the fixture folder.

## Run

```bash
cd e2e
npm run test:plugin-api:op -- layers
```
