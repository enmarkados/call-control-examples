"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.UNKNOWN_CALL_ERROR = exports.NO_SOURCE_OR_DISCONNECTED = exports.CAMPAIGN_SOURCE_BUSY = exports.WS_CLOSE_REASON_RETRY = exports.WS_CLOSE_REASON_TERMINATE = exports.MAX_WS_RECONNECT_TIMES = exports.NOT_FOUND = exports.INTERNAL_SERVER_ERROR = exports.BAD_REQUEST = exports.UNREGISTERED_DEVICE_ID = exports.PARTICIPANT_CONTROL_ATTACH_DATA = exports.PARTICIPANT_CONTROL_TRANSFER_TO = exports.PARTICIPANT_CONTROL_ROUTE_TO = exports.PARTICIPANT_CONTROL_DIVERT = exports.PARTICIPANT_CONTROL_ANSWER = exports.PARTICIPANT_CONTROL_DROP = exports.PARTICIPANT_STATUS_DIALING = exports.PARTICIPANT_STATUS_CONNECTED = exports.AppType = exports.PARTICIPANT_TYPE_UPDATE = void 0;
exports.PARTICIPANT_TYPE_UPDATE = 'participants';
var AppType;
(function (AppType) {
    AppType[AppType["CustomIvr"] = 0] = "CustomIvr";
    AppType[AppType["Campaign"] = 1] = "Campaign";
    AppType[AppType["Dialer"] = 2] = "Dialer";
    AppType[AppType["AiIntegration"] = 3] = "AiIntegration";
    AppType[AppType["AlfaAI"] = 4] = "AlfaAI";
})(AppType || (exports.AppType = AppType = {}));
exports.PARTICIPANT_STATUS_CONNECTED = 'Connected';
exports.PARTICIPANT_STATUS_DIALING = 'Dialing';
// methods of call control participant
exports.PARTICIPANT_CONTROL_DROP = 'drop';
exports.PARTICIPANT_CONTROL_ANSWER = 'answer';
exports.PARTICIPANT_CONTROL_DIVERT = 'divert';
exports.PARTICIPANT_CONTROL_ROUTE_TO = 'routeto';
exports.PARTICIPANT_CONTROL_TRANSFER_TO = 'transferto';
exports.PARTICIPANT_CONTROL_ATTACH_DATA = 'attach_participant_data';
exports.UNREGISTERED_DEVICE_ID = 'not_registered_dev';
exports.BAD_REQUEST = 'Bad Request';
exports.INTERNAL_SERVER_ERROR = 'Internal Server Error';
exports.NOT_FOUND = 'Not Found';
//ws
exports.MAX_WS_RECONNECT_TIMES = 10;
exports.WS_CLOSE_REASON_TERMINATE = 'TERMINATE';
exports.WS_CLOSE_REASON_RETRY = 'RETRY';
//fail call reasons
exports.CAMPAIGN_SOURCE_BUSY = 'Campaign source is busy, please finish campaign and try again';
exports.NO_SOURCE_OR_DISCONNECTED = 'Application is disconnected or source DN is not found';
exports.UNKNOWN_CALL_ERROR = 'The call has been failed due to unexpected reason';
//# sourceMappingURL=constants.js.map