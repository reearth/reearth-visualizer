// Camera API Test Fragment
// API coverage: reearth.camera — setView, flyTo, zoomIn, zoomOut, lookAt, flyToBoundingBox, move,
//               rotateRight, rotateAround, orbit, getGlobeIntersection, position/fov/aspectRatio/viewport,
//               on/off("move")
// The buttons run one call each. A "camera-op" message runs one camera call and the plugin
// sends the result back as "camera-op-result".
//
// BUILD FRAGMENT — do not call reearth APIs directly at module level.
// Run `node build-plugin.js` to combine all fragments into reearth-api-test.js.

exports.html = `
  <button id="set-tokyo">Set Tokyo</button>
  <button id="fly-sydney">Fly Sydney</button>
  <button id="zoom-in">Zoom In</button>
  <script>
    document.getElementById("set-tokyo").addEventListener("click", function() {
      parent.postMessage({ action: "set-tokyo" }, "*");
    });
    document.getElementById("fly-sydney").addEventListener("click", function() {
      parent.postMessage({ action: "fly-sydney" }, "*");
    });
    document.getElementById("zoom-in").addEventListener("click", function() {
      parent.postMessage({ action: "zoom-in" }, "*");
    });
  </script>
`;

exports.onMessage = function(msg) {
  var action = msg.action;
  if (action === "set-tokyo") {
    reearth.camera.setView({
      lat: 35.681,
      lng: 139.767,
      height: 10000,
      heading: 0,
      pitch: -Math.PI / 2,
      roll: 0
    });
  } else if (action === "fly-sydney") {
    reearth.camera.flyTo(
      {
        lat: -33.87,
        lng: 151.21,
        height: 20000,
        heading: 0,
        pitch: -Math.PI / 2
      },
      { duration: 1 }
    );
  } else if (action === "zoom-in") {
    reearth.camera.zoomIn(2);
  } else if (action === "camera-op") {
    var cameraTest = (globalThis.__cameraTest = globalThis.__cameraTest || {
      events: [],
      handler: null
    });
    var cameraReply = function(payload) {
      payload.action = "camera-op-result";
      payload.id = msg.id;
      reearth.ui.postMessage(payload);
    };
    var cameraArgs = msg.args || [];
    try {
      if (msg.op === "subscribe") {
        cameraTest.handler = function(position) {
          cameraTest.events.push(JSON.parse(JSON.stringify(position)));
        };
        reearth.camera.on("move", cameraTest.handler);
        cameraReply({ value: true });
      } else if (msg.op === "unsubscribe") {
        // Nothing to remove when the plugin never subscribed.
        if (cameraTest.handler) {
          reearth.camera.off("move", cameraTest.handler);
          cameraTest.handler = null;
        }
        cameraReply({ value: true });
      } else if (msg.op === "events") {
        cameraReply({ value: cameraTest.events });
      } else if (msg.op === "clear-events") {
        cameraTest.events = [];
        cameraReply({ value: true });
      } else if (typeof reearth.camera[msg.op] === "function") {
        var cameraResult = reearth.camera[msg.op].apply(reearth.camera, cameraArgs);
        cameraReply({
          value: cameraResult === undefined ? null : JSON.parse(JSON.stringify(cameraResult))
        });
      } else {
        // Plain property such as "position", "fov", "aspectRatio", "viewport".
        var cameraValue = reearth.camera[msg.op];
        cameraReply({
          value: cameraValue === undefined ? null : JSON.parse(JSON.stringify(cameraValue))
        });
      }
    } catch (err) {
      cameraReply({ error: String(err) });
    }
  }
};
