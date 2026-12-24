// Viewer API Test Fragment
// API coverage: reearth.viewer — interactionMode.override, property, overrideProperty, viewport,
//               capture, tools.*, on/off (click, resize), reload
// The buttons run one call each. A "viewer-op" message runs one call by its path (for example
// "tools.cartesianToCartographic") and the plugin sends the result back as "viewer-op-result".
//
// BUILD FRAGMENT — do not call reearth APIs directly at module level.
// Run `node build-plugin.js` to combine all fragments into reearth-api-test.js.

exports.html = `
  <button id="viewer-mode-move">Viewer Mode Move</button>
  <button id="viewer-mode-default">Viewer Mode Default</button>
  <script>
    [
      ["viewer-mode-move", "viewer-mode-move"],
      ["viewer-mode-default", "viewer-mode-default"]
    ].forEach(function(pair) {
      document.getElementById(pair[0]).addEventListener("click", function() {
        parent.postMessage({ action: pair[1] }, "*");
      });
    });
  </script>
`;

exports.onMessage = function(msg) {
  var action = msg.action;
  if (action === "viewer-mode-move") {
    reearth.viewer.interactionMode.override("move");
  } else if (action === "viewer-mode-default") {
    reearth.viewer.interactionMode.override("default");
  } else if (action === "viewer-op") {
    var viewerTest = (globalThis.__viewerTest = globalThis.__viewerTest || {
      events: [],
      handlers: {}
    });
    var viewerReply = function(payload) {
      payload.action = "viewer-op-result";
      payload.id = msg.id;
      reearth.ui.postMessage(payload);
    };
    var viewerPlain = function(value) {
      return value === undefined ? null : JSON.parse(JSON.stringify(value));
    };
    var viewerArgs = msg.args || [];
    // Finds the object and the member for a path such as "tools.getGlobeHeight".
    var viewerResolve = function(path) {
      var parts = path.split(".");
      var owner = reearth.viewer;
      for (var i = 0; i < parts.length - 1; i++) owner = owner[parts[i]];
      return { owner: owner, name: parts[parts.length - 1] };
    };
    try {
      if (msg.op === "subscribe") {
        var viewerType = viewerArgs[0];
        var viewerHandler = function(arg) {
          viewerTest.events.push({ type: viewerType, arg: viewerPlain(arg) });
        };
        viewerTest.handlers[viewerType] = viewerHandler;
        reearth.viewer.on(
          viewerType,
          viewerHandler,
          viewerArgs[1] === "once" ? { once: true } : undefined
        );
        viewerReply({ value: true });
      } else if (msg.op === "unsubscribe") {
        // Nothing to remove when the type was never subscribed.
        if (viewerTest.handlers[viewerArgs[0]]) {
          reearth.viewer.off(viewerArgs[0], viewerTest.handlers[viewerArgs[0]]);
          delete viewerTest.handlers[viewerArgs[0]];
        }
        viewerReply({ value: true });
      } else if (msg.op === "events") {
        viewerReply({ value: viewerTest.events });
      } else if (msg.op === "clear-events") {
        viewerTest.events = [];
        viewerReply({ value: true });
      } else if (msg.op === "call") {
        var target = viewerResolve(viewerArgs[0]);
        // The result can be a promise (for example tools.getTerrainHeightAsync).
        Promise.resolve(target.owner[target.name].apply(target.owner, viewerArgs.slice(1))).then(
          function(result) { viewerReply({ value: viewerPlain(result) }); },
          function(err) { viewerReply({ error: String(err) }); }
        );
      } else if (msg.op === "get") {
        var source = viewerResolve(viewerArgs[0]);
        viewerReply({ value: viewerPlain(source.owner[source.name]) });
      } else if (msg.op === "reload") {
        reearth.viewer.reload();
      }
    } catch (err) {
      viewerReply({ error: String(err) });
    }
  }
};
