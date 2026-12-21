// UI API Test Fragment
// API coverage: reearth.ui — show, postMessage, resize, close, on("close"), off("close"),
//               on("update")
// The plugin runs ONE ui call per "ui-op" message. Results are read from the widget
// iframe (#ui-received, #ui-closed-count, #ui-updated-count, #ui-error), or from the host
// page (the size and visibility of the UI surface).
//
// BUILD FRAGMENT — do not call reearth APIs directly at module level.
// Run `node build-plugin.js` to combine all fragments into reearth-api-test.js.

exports.html = `
  <button id="ui-ready" disabled>UI API</button>
  <output id="ui-received"></output>
  <output id="ui-closed-count">0</output>
  <output id="ui-updated-count">0</output>
  <output id="ui-error"></output>
  <script>
    window.addEventListener("message", function(e) {
      var data = e.data;
      if (!data) return;
      if (data.action === "ui-echo") {
        document.getElementById("ui-received").textContent = JSON.stringify(data.payload);
      } else if (data.action === "ui-closed") {
        var closed = document.getElementById("ui-closed-count");
        closed.textContent = String(Number(closed.textContent) + 1);
      } else if (data.action === "ui-updated") {
        var updated = document.getElementById("ui-updated-count");
        updated.textContent = String(Number(updated.textContent) + 1);
      } else if (data.action === "ui-error") {
        document.getElementById("ui-error").textContent = data.message;
      }
    });
  </script>
`;

exports.onMessage = function(msg) {
  if (msg.action === "ui-op") {
    var uiTest = (globalThis.__uiTest = globalThis.__uiTest || {
      closeHandler: null,
      updateHandler: null
    });
    var uiArgs = msg.args || [];
    try {
      if (msg.op === "echo") {
        reearth.ui.postMessage({ action: "ui-echo", payload: uiArgs[0] });
      } else if (msg.op === "subscribe-close") {
        if (uiTest.closeHandler) reearth.ui.off("close", uiTest.closeHandler);
        uiTest.closeHandler = function() {
          reearth.ui.postMessage({ action: "ui-closed" });
        };
        reearth.ui.on(
          "close",
          uiTest.closeHandler,
          uiArgs[0] === "once" ? { once: true } : undefined
        );
      } else if (msg.op === "unsubscribe-close") {
        if (uiTest.closeHandler) {
          reearth.ui.off("close", uiTest.closeHandler);
          uiTest.closeHandler = null;
        }
      } else if (msg.op === "subscribe-update") {
        if (uiTest.updateHandler) reearth.ui.off("update", uiTest.updateHandler);
        uiTest.updateHandler = function() {
          reearth.ui.postMessage({ action: "ui-updated" });
        };
        reearth.ui.on("update", uiTest.updateHandler);
      } else if (msg.op === "close") {
        reearth.ui.close();
      } else if (msg.op === "show") {
        reearth.ui.show(uiArgs[0], uiArgs[1]);
      } else if (msg.op === "resize") {
        reearth.ui.resize(uiArgs[0], uiArgs[1], uiArgs[2]);
      }
    } catch (err) {
      reearth.ui.postMessage({ action: "ui-error", message: String(err) });
    }
  }
};
