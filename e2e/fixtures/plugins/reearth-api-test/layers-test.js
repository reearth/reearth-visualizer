// Layers API Test Fragment
// API coverage: reearth.layers — add, delete, find*, hide, show, override, select*,
//               findFeature*, bringToFront, sendToBack, getFeaturesInScreenRect, on/off
// The plugin runs ONE layers call per "layers-op" message and sends the result back as
// "layers-op-result". The spec sends the messages from the iframe and decides the steps.
//
// BUILD FRAGMENT — do not call reearth APIs directly at module level.
// Run `node build-plugin.js` to combine all fragments into reearth-api-test.js.

exports.html = `
  <button id="layers-ready" disabled>Layers API</button>
`;

exports.onMessage = function(msg) {
  if (msg.action === "layers-op") {
    var layersTest = (globalThis.__layersTest = globalThis.__layersTest || {
      events: [],
      handlers: {},
      // A second listener the spec never unsubscribes from "off" tests: it counts every
      // event of its type, so the spec can wait for an event that is sent instead of sleeping.
      controlEvents: [],
      controlHandlers: {}
    });
    var layersReply = function(payload) {
      payload.action = "layers-op-result";
      payload.id = msg.id;
      reearth.ui.postMessage(payload);
    };
    // Layers are lazy objects (only "id" is enumerable): read the fields the spec checks
    // by name so they can be sent to the iframe as plain data.
    var layersLean = function(l) {
      var out = { id: l.id };
      ["type", "title", "visible", "isVisible"].forEach(function(k) {
        if (l[k] !== undefined) out[k] = l[k];
      });
      if (l.data) out.dataType = l.data.type;
      if (l.computed && l.computed.features) {
        out.featureIds = l.computed.features.map(function(f) { return f.id; });
      }
      return out;
    };
    var layersPlain = function(value) {
      if (value === undefined) return null;
      if (Array.isArray(value)) {
        return value.map(function(v) {
          return v && v.id !== undefined && v.type !== undefined ? layersLean(v) : layersPlain(v);
        });
      }
      if (value && typeof value === "object" && value.id !== undefined && value.type !== undefined) {
        return layersLean(value);
      }
      return JSON.parse(JSON.stringify(value));
    };
    var layersArgs = msg.args || [];

    try {
      if (msg.op === "subscribe" || msg.op === "subscribe-once") {
        var layersType = layersArgs[0];
        var layersHandler = function() {
          layersTest.events.push({
            type: layersType,
            args: layersPlain(Array.prototype.slice.call(arguments))
          });
        };
        layersTest.handlers[layersType] = layersHandler;
        reearth.layers.on(
          layersType,
          layersHandler,
          msg.op === "subscribe-once" ? { once: true } : undefined
        );
        layersReply({ value: true });
      } else if (msg.op === "unsubscribe") {
        var layersOff = layersTest.handlers[layersArgs[0]];
        // Do not call off() with an undefined handler for a type that was never subscribed.
        if (layersOff) {
          reearth.layers.off(layersArgs[0], layersOff);
          layersTest.handlers[layersArgs[0]] = undefined;
        }
        layersReply({ value: !!layersOff });
      } else if (msg.op === "subscribe-control") {
        var controlType = layersArgs[0];
        var controlHandler = function() {
          layersTest.controlEvents.push({ type: controlType });
        };
        layersTest.controlHandlers[controlType] = controlHandler;
        reearth.layers.on(controlType, controlHandler);
        layersReply({ value: true });
      } else if (msg.op === "unsubscribe-control") {
        var controlOff = layersTest.controlHandlers[layersArgs[0]];
        if (controlOff) {
          reearth.layers.off(layersArgs[0], controlOff);
          layersTest.controlHandlers[layersArgs[0]] = undefined;
        }
        layersReply({ value: !!controlOff });
      } else if (msg.op === "events") {
        layersReply({ value: layersTest.events });
      } else if (msg.op === "control-events") {
        layersReply({ value: layersTest.controlEvents });
      } else if (msg.op === "clear-events") {
        layersTest.events = [];
        layersTest.controlEvents = [];
        layersReply({ value: true });
      } else if (msg.op === "find" || msg.op === "findAll") {
        // The spec cannot send a function, so the predicate matches by title.
        var layersTitle = layersArgs[0];
        layersReply({
          value: layersPlain(
            reearth.layers[msg.op](function(l) {
              return l.title === layersTitle;
            })
          )
        });
      } else if (typeof reearth.layers[msg.op] === "function") {
        layersReply({
          value: layersPlain(reearth.layers[msg.op].apply(reearth.layers, layersArgs))
        });
      } else {
        // Plain property such as "layers", "overridden", "selected", "selectedFeature".
        layersReply({ value: layersPlain(reearth.layers[msg.op]) });
      }
    } catch (err) {
      layersReply({ error: String(err) });
    }
  }
};
