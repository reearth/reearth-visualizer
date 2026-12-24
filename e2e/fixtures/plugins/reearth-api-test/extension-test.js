// Extension API Test Fragment
// API coverage: reearth.extension — list, widget, on/off (message, extensionMessage), postMessage
// An "extension-op" message runs one call and the plugin sends the result back as
// "extension-op-result". Handlers that the plugin subscribes record what they receive;
// the spec reads the records with the "events" op.
//
// BUILD FRAGMENT — do not call reearth APIs directly at module level.
// Run `node build-plugin.js` to combine all fragments into reearth-api-test.js.

exports.html = `
  <button id="extension-ready" disabled>Extension</button>
`;

exports.onMessage = function (msg) {
  if (msg.action === "extension-op") {
    var extTest = (globalThis.__extensionTest = globalThis.__extensionTest || {
      events: [],
      handlers: {}
    });
    var extReply = function (payload) {
      payload.action = "extension-op-result";
      payload.id = msg.id;
      reearth.ui.postMessage(payload);
    };
    var extPlain = function (value) {
      return value === undefined ? null : JSON.parse(JSON.stringify(value));
    };
    var extArgs = msg.args || [];
    try {
      if (msg.op === "info") {
        extReply({
          value: {
            list: extPlain(reearth.extension.list),
            widget: extPlain(reearth.extension.widget)
          }
        });
      } else if (msg.op === "subscribe") {
        var extType = extArgs[0];
        // The name of the handler tells the records of two handlers apart.
        var extName = extArgs[2] || extType;
        var extHandler = function (arg) {
          extTest.events.push({
            type: extType,
            name: extName,
            arg: extPlain(arg)
          });
        };
        extTest.handlers[extName] = extHandler;
        reearth.extension.on(
          extType,
          extHandler,
          extArgs[1] === "once" ? { once: true } : undefined
        );
        extReply({ value: true });
      } else if (msg.op === "unsubscribe") {
        // Nothing to remove when the handler was never subscribed.
        var extStored = extTest.handlers[extArgs[1] || extArgs[0]];
        if (extStored) {
          reearth.extension.off(extArgs[0], extStored);
          delete extTest.handlers[extArgs[1] || extArgs[0]];
        }
        extReply({ value: true });
      } else if (msg.op === "events") {
        // A copy, not the live array: handing the live array to the host made later
        // pushes from the handlers go missing.
        extReply({ value: extPlain(extTest.events) });
      } else if (msg.op === "clear-events") {
        extTest.events = [];
        extReply({ value: true });
      } else if (msg.op === "post-to-self") {
        reearth.extension.postMessage(reearth.extension.widget.id, extArgs[0]);
        extReply({ value: true });
      } else {
        extReply({ error: "unknown op: " + msg.op });
      }
    } catch (err) {
      extReply({ error: String(err) });
    }
  }
};
