"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.EventType = exports.CallRequestStatus = exports.StreamMode = void 0;
var StreamMode;
(function (StreamMode) {
    StreamMode[StreamMode["Echo"] = 0] = "Echo";
    StreamMode[StreamMode["AiChat"] = 1] = "AiChat";
})(StreamMode || (exports.StreamMode = StreamMode = {}));
var CallRequestStatus;
(function (CallRequestStatus) {
    CallRequestStatus[CallRequestStatus["Failed"] = -1] = "Failed";
    CallRequestStatus[CallRequestStatus["Rejected"] = 0] = "Rejected";
    CallRequestStatus[CallRequestStatus["Success"] = 1] = "Success";
})(CallRequestStatus || (exports.CallRequestStatus = CallRequestStatus = {}));
var EventType;
(function (EventType) {
    EventType[EventType["Upset"] = 0] = "Upset";
    EventType[EventType["Remove"] = 1] = "Remove";
    EventType[EventType["DTMFstring"] = 2] = "DTMFstring";
    EventType[EventType["PromptPlaybackFinished"] = 3] = "PromptPlaybackFinished";
})(EventType || (exports.EventType = EventType = {}));
//# sourceMappingURL=types.js.map