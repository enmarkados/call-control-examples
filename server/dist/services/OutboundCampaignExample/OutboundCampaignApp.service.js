"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OutboundCampaignService = void 0;
const tslib_1 = require("tslib");
const utils_1 = require("../../utils");
const types_1 = require("../../types");
const constants_1 = require("../../constants");
const tsyringe_1 = require("tsyringe");
const ExternalApi_service_1 = require("../ExternalApi.service");
const Error_1 = require("../../Error");
const ws_1 = require("ws");
const axios_1 = require("axios");
const chalk_1 = require("chalk");
let OutboundCampaignService = class OutboundCampaignService {
    constructor(externalApiSvc) {
        this.externalApiSvc = externalApiSvc;
        this.sourceDn = null;
        this.callQueue = new utils_1.Queue();
        this.failedCalls = [];
        this.incomingCallsParticipants = new Map();
        this.onReconnectWs = () => {
            this.externalApiSvc
                .reconnectWs()
                .then((ws) => {
                (0, utils_1.useWebsocketListeners)(ws, this.wsEventHandler, this.onReconnectWs, this.externalApiSvc.restoreTries);
            })
                .catch((reason) => {
                if (reason === constants_1.WS_CLOSE_REASON_TERMINATE) {
                    this.disconnect();
                }
            });
        };
        /**
         * webhook event handler
         * @param webhook
         * @returns
         */
        this.wsEventHandler = (json) => {
            var _a, _b;
            try {
                const wsEvent = JSON.parse(json);
                if (!this.externalApiSvc.connected || !((_a = wsEvent === null || wsEvent === void 0 ? void 0 : wsEvent.event) === null || _a === void 0 ? void 0 : _a.entity)) {
                    return;
                }
                const { dn, type } = (0, utils_1.determineOperation)(wsEvent.event.entity);
                switch (wsEvent.event.event_type) {
                    case types_1.EventType.Upset:
                        {
                            this.externalApiSvc
                                .requestUpdatedEntityFromWebhookEvent(wsEvent)
                                .then((res) => {
                                const data = res.data;
                                (0, utils_1.set)(this.fullInfo, wsEvent.event.entity, data);
                                if (dn === this.sourceDn) {
                                    if (type === constants_1.PARTICIPANT_TYPE_UPDATE) {
                                        /**
                                         * handle here update of participants
                                         */
                                    }
                                }
                            })
                                .catch((err) => {
                                var _a;
                                if (axios_1.default.isAxiosError(err)) {
                                    console.error(chalk_1.default.red(`❌ AXIOS ERROR code: ${(_a = err.response) === null || _a === void 0 ? void 0 : _a.status}`));
                                }
                                else
                                    console.error(chalk_1.default.red('❌ Unknown error', err));
                            });
                        }
                        break;
                    case types_1.EventType.Remove: {
                        const removed = (0, utils_1.set)(this.fullInfo, wsEvent.event.entity, undefined);
                        if (dn === this.sourceDn) {
                            if (type === constants_1.PARTICIPANT_TYPE_UPDATE) {
                                /**
                                 * handle here removed participants
                                 */
                                if (removed === null || removed === void 0 ? void 0 : removed.id) {
                                    this.incomingCallsParticipants.delete(removed.id);
                                    const participants = this.getParticipantsOfDn(this.sourceDn);
                                    if (!participants || (participants === null || participants === void 0 ? void 0 : participants.size) < 1) {
                                        this.makeCallsToDst();
                                    }
                                }
                            }
                        }
                    }
                }
            }
            catch (err) {
                if (axios_1.default.isAxiosError(err)) {
                    console.error(chalk_1.default.red(`❌ AXIOS ERROR code: ${(_b = err.response) === null || _b === void 0 ? void 0 : _b.status}`));
                }
                else
                    console.error(chalk_1.default.red('❌ Unknown error', err));
            }
        };
    }
    /**
     *  App Connect to pbx method
     * @param connectConfig
     */
    async connect(connectConfig, appType) {
        var _a;
        try {
            if (!connectConfig.appId ||
                !connectConfig.appSecret ||
                !connectConfig.pbxBase ||
                appType !== constants_1.AppType.Campaign) {
                throw new Error_1.BadRequest('App Connection configuration is broken');
            }
            await this.externalApiSvc.setup(connectConfig, appType);
            //* ws part
            if (!this.externalApiSvc.wsClient)
                throw new Error_1.BadRequest('Websocket client is not initialized');
            (0, utils_1.useWebsocketListeners)(this.externalApiSvc.wsClient, this.wsEventHandler, this.onReconnectWs, this.externalApiSvc.restoreTries);
            //* other part
            const fullInfo = await this.externalApiSvc.getFullInfo();
            this.fullInfo = (0, utils_1.fullInfoToObject)(fullInfo.data);
            const thesource = Array.from(this.fullInfo.callcontrol.values()).find((val) => val.type === 'Wivr' || val.type === 'Wqueue');
            if (!thesource) {
                throw new Error_1.BadRequest('Application bound to the wrong dn, dn is not found or application hook is invalid, type should be IVR/Queue');
            }
            this.sourceDn = (_a = thesource.dn) !== null && _a !== void 0 ? _a : null;
            if (!this.sourceDn) {
                throw new Error_1.BadRequest('Source DN is missing');
            }
            this.externalApiSvc.connected = true;
        }
        catch (err) {
            this.externalApiSvc.disconnect();
            throw err;
        }
    }
    /**
     * App disconect from pbx method
     */
    async disconnect() {
        var _a, _b;
        this.externalApiSvc.disconnect();
        this.sourceDn = null;
        this.incomingCallsParticipants.clear();
        (_a = this.fullInfo) === null || _a === void 0 ? void 0 : _a.callcontrol.clear();
        this.failedCalls = [];
        this.callQueue.clear();
        (_b = this.externalApiSvc.wsClient) === null || _b === void 0 ? void 0 : _b.terminate();
        this.externalApiSvc.connected = false;
    }
    /**
     * receive app status
     * @returns
     */
    status() {
        var _a;
        const callQueue = [];
        for (const item of this.callQueue.items) {
            if (item) {
                callQueue.push(item);
            }
        }
        const participants = this.getParticipantsOfDn(this.sourceDn);
        return {
            connected: this.externalApiSvc.connected,
            sorceDn: this.sourceDn,
            failedCalls: this.failedCalls,
            callQueue,
            currentParticipants: participants ? Array.from(participants.values()) : [],
            wsConnected: ((_a = this.externalApiSvc.wsClient) === null || _a === void 0 ? void 0 : _a.readyState) !== ws_1.WebSocket.CLOSED,
        };
    }
    getParticipantOfDnById(dn, id) {
        var _a, _b;
        return (_b = (_a = this.fullInfo) === null || _a === void 0 ? void 0 : _a.callcontrol.get(dn)) === null || _b === void 0 ? void 0 : _b.participants.get(id);
    }
    getParticipantsOfDn(dn) {
        var _a, _b;
        return dn ? (_b = (_a = this.fullInfo) === null || _a === void 0 ? void 0 : _a.callcontrol.get(dn)) === null || _b === void 0 ? void 0 : _b.participants : undefined;
    }
    /**
     * start prepare queue and start makeCalls
     * @param dialingSetup
     */
    startDialing(dialingSetup) {
        const destinations = dialingSetup.sources
            .split(',')
            .map((num) => num.trim())
            .filter(Boolean);
        destinations.forEach((destNumber) => this.callQueue.enqueue(destNumber));
        this.makeCallsToDst();
    }
    /**
     * makes calls from call queue
     * @returns
     */
    async makeCallsToDst() {
        var _a, _b, _c, _d, _e;
        if (this.callQueue.isEmpty())
            return;
        const destNumber = this.callQueue.dequeue();
        if (!this.sourceDn || !this.externalApiSvc.connected) {
            if (destNumber)
                this.failedCalls.push({
                    callerId: destNumber,
                    reason: constants_1.NO_SOURCE_OR_DISCONNECTED,
                });
            return;
        }
        const participants = this.getParticipantsOfDn(this.sourceDn);
        if (participants && participants.size > 0) {
            if (destNumber)
                this.failedCalls.push({
                    callerId: destNumber,
                    reason: constants_1.CAMPAIGN_SOURCE_BUSY,
                });
            return;
        }
        try {
            const source = (_a = this.fullInfo) === null || _a === void 0 ? void 0 : _a.callcontrol.get(this.sourceDn);
            const device = (_b = source === null || source === void 0 ? void 0 : source.devices) === null || _b === void 0 ? void 0 : _b.values().next().value;
            if (!(device === null || device === void 0 ? void 0 : device.device_id)) {
                throw new Error_1.BadRequest('Devices not found');
            }
            const response = await this.externalApiSvc.makeCallFromDevice(this.sourceDn, encodeURIComponent(device.device_id), destNumber);
            if ((_c = response.data.result) === null || _c === void 0 ? void 0 : _c.id) {
                this.incomingCallsParticipants.set(response.data.result.id, response.data.result);
            }
            else {
                this.failedCalls.push({
                    callerId: destNumber,
                    reason: ((_d = response === null || response === void 0 ? void 0 : response.data) === null || _d === void 0 ? void 0 : _d.reasontext) || constants_1.UNKNOWN_CALL_ERROR,
                });
            }
        }
        catch (error) {
            if (axios_1.default.isAxiosError(error)) {
                this.failedCalls.push({
                    callerId: destNumber,
                    reason: ((_e = error.response) === null || _e === void 0 ? void 0 : _e.data.reasontext) || constants_1.UNKNOWN_CALL_ERROR,
                });
            }
            else {
                this.failedCalls.push({
                    callerId: destNumber,
                    reason: constants_1.UNKNOWN_CALL_ERROR,
                });
            }
        }
    }
    /**
     * drop call
     * @param participantId
     * @returns
     */
    controlParticipant(participantId, action, destination) {
        if (!this.sourceDn) {
            throw new Error_1.InternalServerError('Source Dn is not defined or application is not connected');
        }
        const participant = this.getParticipantOfDnById(this.sourceDn, String(participantId));
        if (!participant) {
            return;
        }
        return this.externalApiSvc.controlParticipant(this.sourceDn, participant.id, action, destination);
    }
};
exports.OutboundCampaignService = OutboundCampaignService;
exports.OutboundCampaignService = OutboundCampaignService = tslib_1.__decorate([
    (0, tsyringe_1.injectable)(),
    (0, tsyringe_1.singleton)(),
    tslib_1.__param(0, (0, tsyringe_1.inject)(ExternalApi_service_1.ExternalApiService)),
    tslib_1.__metadata("design:paramtypes", [ExternalApi_service_1.ExternalApiService])
], OutboundCampaignService);
//# sourceMappingURL=OutboundCampaignApp.service.js.map