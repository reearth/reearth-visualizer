// Timeline API Test Fragment
// API coverage: reearth.timeline — setSpeed, setStepType, setRangeType, setTime, play, pause,
//               tick, property reads, on/off (tick, commit)
// The buttons run one call each. A "timeline-op" message runs one read or event call and the
// plugin sends the result back as "timeline-op-result".
//
// BUILD FRAGMENT — do not call reearth APIs directly at module level.
// Run `node build-plugin.js` to combine all fragments into reearth-api-test.js.

exports.html = `
  <button id="timeline-set-speed">Timeline Speed 10x</button>
  <button id="timeline-set-step-fixed">Timeline Step Fixed</button>
  <button id="timeline-set-range-bounced">Timeline Range Bounced</button>
  <button id="timeline-set-time">Timeline Set Time</button>
  <button id="timeline-play">Timeline Play</button>
  <button id="timeline-pause">Timeline Pause</button>
  <script>
    [
      ["timeline-set-speed", "timeline-set-speed"],
      ["timeline-set-step-fixed", "timeline-set-step-fixed"],
      ["timeline-set-range-bounced", "timeline-set-range-bounced"],
      ["timeline-set-time", "timeline-set-time"],
      ["timeline-play", "timeline-play"],
      ["timeline-pause", "timeline-pause"]
    ].forEach(function(pair) {
      document.getElementById(pair[0]).addEventListener("click", function() {
        parent.postMessage({ action: pair[1] }, "*");
      });
    });
  </script>
`;

exports.onMessage = function(msg) {
  var action = msg.action;
  if (action === "timeline-set-speed") {
    reearth.timeline.setSpeed(10);
  } else if (action === "timeline-set-step-fixed") {
    reearth.timeline.setStepType("fixed");
  } else if (action === "timeline-set-range-bounced") {
    reearth.timeline.setRangeType("bounced");
  } else if (action === "timeline-set-time") {
    reearth.timeline.setTime({
      start: "2024-01-01T00:00:00Z",
      stop: "2024-01-02T00:00:00Z",
      current: "2024-01-01T06:00:00Z"
    });
  } else if (action === "timeline-play") {
    reearth.timeline.play();
  } else if (action === "timeline-pause") {
    reearth.timeline.pause();
  } else if (action === "timeline-op") {
    var timelineTest = (globalThis.__timelineTest = globalThis.__timelineTest || {
      events: [],
      handlers: {}
    });
    var timelineReply = function(payload) {
      payload.action = "timeline-op-result";
      payload.id = msg.id;
      reearth.ui.postMessage(payload);
    };
    var timelineIso = function(date) {
      return date instanceof Date ? date.toISOString() : null;
    };
    var timelineArgs = msg.args || [];
    try {
      if (msg.op === "read") {
        var timeline = reearth.timeline;
        timelineReply({
          value: {
            startTime: timelineIso(timeline.startTime),
            stopTime: timelineIso(timeline.stopTime),
            currentTime: timelineIso(timeline.currentTime),
            isPlaying: timeline.isPlaying,
            speed: timeline.speed,
            stepType: timeline.stepType,
            rangeType: timeline.rangeType
          }
        });
      } else if (msg.op === "tick") {
        timelineReply({ value: timelineIso(reearth.timeline.tick()) });
      } else if (msg.op === "subscribe") {
        var timelineType = timelineArgs[0];
        var timelineHandler = function(arg) {
          timelineTest.events.push({
            type: timelineType,
            arg: arg instanceof Date ? arg.toISOString() : arg === undefined ? null : JSON.parse(JSON.stringify(arg))
          });
        };
        timelineTest.handlers[timelineType] = timelineHandler;
        reearth.timeline.on(
          timelineType,
          timelineHandler,
          timelineArgs[1] === "once" ? { once: true } : undefined
        );
        timelineReply({ value: true });
      } else if (msg.op === "unsubscribe") {
        // Nothing to remove when the type was never subscribed.
        if (timelineTest.handlers[timelineArgs[0]]) {
          reearth.timeline.off(timelineArgs[0], timelineTest.handlers[timelineArgs[0]]);
          delete timelineTest.handlers[timelineArgs[0]];
        }
        timelineReply({ value: true });
      } else if (msg.op === "events") {
        timelineReply({ value: timelineTest.events });
      } else if (msg.op === "clear-events") {
        timelineTest.events = [];
        timelineReply({ value: true });
      }
    } catch (err) {
      timelineReply({ error: String(err) });
    }
  }
};
