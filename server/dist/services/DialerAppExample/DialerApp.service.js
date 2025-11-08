"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DialerAppService = void 0;
const tslib_1 = require("tslib");
const tsyringe_1 = require("tsyringe");
const types_1 = require("../../types");
const ExternalApi_service_1 = require("../ExternalApi.service");
const constants_1 = require("../../constants");
const utils_1 = require("../../utils");
const EventEmitter = require("events");
const axios_1 = require("axios");
const Error_1 = require("../../Error");
const ws_1 = require("ws");
const chalk = require("chalk");
let DialerAppService = class DialerAppService {
    constructor(externalApiSvc) {
        this.externalApiSvc = externalApiSvc;
        this.sourceDn = null;
        this.activeDeviceId = null;
        this.sseEventEmitter = new EventEmitter();
        this.deviceMap = new Map();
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
        this.wsEventHandler = async (json) => {
            var _a, _b, _c, _d;
            try {
                const wsEvent = JSON.parse(json);
                if (!this.externalApiSvc.connected || !((_a = wsEvent === null || wsEvent === void 0 ? void 0 : wsEvent.event) === null || _a === void 0 ? void 0 : _a.entity) || !this.activeDeviceId) {
                    return;
                }
                const { dn, id, type } = (0, utils_1.determineOperation)(wsEvent.event.entity);
                switch (wsEvent.event.event_type) {
                    case types_1.EventType.Upset: {
                        this.externalApiSvc
                            .requestUpdatedEntityFromWebhookEvent(wsEvent)
                            .then((res) => {
                            var _a, _b;
                            const data = res.data;
                            (0, utils_1.set)(this.fullInfo, wsEvent.event.entity, data);
                            if (dn === this.sourceDn) {
                                if (type === constants_1.PARTICIPANT_TYPE_UPDATE) {
                                    const participant = this.getParticipantOfDnById(dn, id);
                                    if (participant === null || participant === void 0 ? void 0 : participant.id) {
                                        let device = (participant === null || participant === void 0 ? void 0 : participant.device_id)
                                            ? this.deviceMap.get(participant.device_id)
                                            : undefined;
                                        if (!device) {
                                            device = this.deviceMap.get(constants_1.UNREGISTERED_DEVICE_ID);
                                        }
                                        device === null || device === void 0 ? void 0 : device.currentCalls.set(participant.id, {
                                            participantId: participant === null || participant === void 0 ? void 0 : participant.id,
                                            party: participant === null || participant === void 0 ? void 0 : participant.party_caller_id,
                                            status: participant === null || participant === void 0 ? void 0 : participant.status,
                                            name: participant === null || participant === void 0 ? void 0 : participant.party_caller_name,
                                            callid: participant === null || participant === void 0 ? void 0 : participant.callid,
                                            legid: participant === null || participant === void 0 ? void 0 : participant.legid,
                                            directControll: participant === null || participant === void 0 ? void 0 : participant.direct_control,
                                        });
                                        (_a = this.sseEventEmitter) === null || _a === void 0 ? void 0 : _a.emit('data', {
                                            currentCalls: (_b = this.status()) === null || _b === void 0 ? void 0 : _b.currentCalls,
                                        });
                                    }
                                }
                            }
                        })
                            .catch((err) => {
                            var _a;
                            if (axios_1.default.isAxiosError(err)) {
                                console.error(chalk.red(`❌ AXIOS ERROR code: ${(_a = err.response) === null || _a === void 0 ? void 0 : _a.status}`));
                            }
                            else
                                console.error(chalk.red('❌ Unknown error', err));
                        });
                        break;
                    }
                    case types_1.EventType.Remove:
                        {
                            const removed = (0, utils_1.set)(this.fullInfo, wsEvent.event.entity, undefined);
                            if (dn === this.sourceDn) {
                                if (type === constants_1.PARTICIPANT_TYPE_UPDATE) {
                                    /**
                                     * handle here removed participants
                                     */
                                    const numId = parseFloat(id);
                                    if (removed === null || removed === void 0 ? void 0 : removed.id) {
                                        // standart case with registered device
                                        let device = removed.device_id
                                            ? this.deviceMap.get(removed.device_id)
                                            : undefined;
                                        if (!device) {
                                            device = this.deviceMap.get(constants_1.UNREGISTERED_DEVICE_ID);
                                        }
                                        device === null || device === void 0 ? void 0 : device.currentCalls.delete(removed.id);
                                    }
                                    else if (numId) {
                                        //participant already removed from fullInfo for any race conditions
                                        const deletedCallDevice = Array.from(this.deviceMap.values()).find((dev) => dev.currentCalls.has(numId));
                                        if (deletedCallDevice) {
                                            deletedCallDevice.currentCalls.delete(numId);
                                        }
                                    }
                                    (_b = this.sseEventEmitter) === null || _b === void 0 ? void 0 : _b.emit('data', {
                                        currentCalls: (_c = this.status()) === null || _c === void 0 ? void 0 : _c.currentCalls,
                                    });
                                }
                            }
                        }
                        break;
                }
            }
            catch (err) {
                if (axios_1.default.isAxiosError(err)) {
                    console.error(`AXIOS ERROR code: ${(_d = err.response) === null || _d === void 0 ? void 0 : _d.status}`);
                }
                else
                    console.error('Unknown error', err);
            }
        };
        this.sseEventEmitter.setMaxListeners(0);
    }
    async connect(conenctConfig, appType) {
        var _a, _b, _c;
        try {
            if (conenctConfig.appId === undefined ||
                conenctConfig.appSecret === undefined ||
                conenctConfig.pbxBase === undefined ||
                appType !== constants_1.AppType.Dialer) {
                throw new Error_1.BadRequest('App Connection configuration is broken');
            }
            await this.externalApiSvc.setup(conenctConfig, appType);
            // * ws part
            if (!this.externalApiSvc.wsClient)
                throw new Error_1.BadRequest('Websocket client is not initialized');
            (0, utils_1.useWebsocketListeners)(this.externalApiSvc.wsClient, this.wsEventHandler, this.onReconnectWs, this.externalApiSvc.restoreTries);
            //*
            const fullInfo = await this.externalApiSvc.getFullInfo();
            this.fullInfo = (0, utils_1.fullInfoToObject)(fullInfo.data);
            const thesource = Array.from(this.fullInfo.callcontrol.values()).find((val) => val.type === 'Wextension');
            if (!thesource) {
                throw new Error_1.BadRequest('Application bound to the wrong dn, dn is not found or application hook is invalid, type should be Extension');
            }
            if (thesource.devices.size > 0) {
                for (const device of thesource.devices.values()) {
                    if (device.device_id) {
                        this.deviceMap.set(device.device_id, {
                            ...device,
                            currentCalls: new Map(),
                        });
                    }
                }
            }
            this.deviceMap.set(constants_1.UNREGISTERED_DEVICE_ID, {
                dn: thesource.dn,
                device_id: constants_1.UNREGISTERED_DEVICE_ID,
                user_agent: 'Unregistered Devices',
                currentCalls: new Map(),
            });
            if (!this.activeDeviceId) {
                const firstDevice = (_a = this.deviceMap.values().next()) === null || _a === void 0 ? void 0 : _a.value;
                this.activeDeviceId = firstDevice.device_id;
            }
            this.sourceDn = (_b = thesource.dn) !== null && _b !== void 0 ? _b : null;
            if (!this.sourceDn) {
                throw new Error_1.BadRequest('Source DN is missing');
            }
            this.externalApiSvc.connected = true;
            this.sseEventEmitter.emit('data', {
                currentCalls: (_c = this.status()) === null || _c === void 0 ? void 0 : _c.currentCalls,
            });
        }
        catch (e) {
            this.externalApiSvc.disconnect();
            throw e;
        }
    }
    /**
     * App disconect from pbx method
     */
    async disconnect() {
        var _a, _b, _c;
        this.externalApiSvc.disconnect();
        this.sourceDn = null;
        (_a = this.fullInfo) === null || _a === void 0 ? void 0 : _a.callcontrol.clear();
        this.deviceMap.clear();
        this.activeDeviceId = null;
        this.sseEventEmitter.emit('data', {
            currentCalls: (_b = this.status()) === null || _b === void 0 ? void 0 : _b.currentCalls,
        });
        (_c = this.externalApiSvc.wsClient) === null || _c === void 0 ? void 0 : _c.terminate();
        this.externalApiSvc.connected = false;
    }
    status() {
        var _a, _b;
        const activeDevice = this.activeDeviceId ? this.deviceMap.get(this.activeDeviceId) : undefined;
        return {
            connected: this.externalApiSvc.connected,
            sorceDn: this.sourceDn,
            devices: Array.from(this.deviceMap.values()),
            activeDeviceId: (_a = this.activeDeviceId) !== null && _a !== void 0 ? _a : undefined,
            currentCalls: (activeDevice === null || activeDevice === void 0 ? void 0 : activeDevice.currentCalls)
                ? Array.from(activeDevice.currentCalls.values())
                : [],
            wsConnected: ((_b = this.externalApiSvc.wsClient) === null || _b === void 0 ? void 0 : _b.readyState) !== ws_1.WebSocket.CLOSED,
        };
    }
    setActiveDeviceId(id) {
        var _a;
        if (!this.deviceMap.has(id)) {
            throw new Error_1.BadRequest('Unknown device');
        }
        this.activeDeviceId = id;
        this.sseEventEmitter.emit('data', {
            currentCalls: (_a = this.status()) === null || _a === void 0 ? void 0 : _a.currentCalls,
        });
        return this.activeDeviceId;
    }
    async makeCall(dest) {
        if (!this.sourceDn || !this.externalApiSvc.connected || !this.activeDeviceId) {
            throw new Error_1.InternalServerError('Source Dn is not defined or application is not connected or device no device selected');
        }
        const selectedDevice = this.getDeviceById(this.activeDeviceId);
        if (!(selectedDevice === null || selectedDevice === void 0 ? void 0 : selectedDevice.device_id)) {
            throw new Error_1.InternalServerError('Device id missing');
        }
        try {
            if (selectedDevice.device_id !== constants_1.UNREGISTERED_DEVICE_ID) {
                await this.externalApiSvc.makeCallFromDevice(this.sourceDn, encodeURIComponent(selectedDevice.device_id), dest);
            }
            else {
                await this.externalApiSvc.makeCall(this.sourceDn, dest);
            }
        }
        catch (err) {
            if ((0, axios_1.isAxiosError)(err)) {
                console.error(chalk.red('❌', err.code, err.message));
            }
            else {
                console.error(chalk.red('❌', err));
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
    getDeviceById(id) {
        if (!this.sourceDn) {
            throw new Error_1.InternalServerError('Source DN is not defined');
        }
        return this.deviceMap.get(id);
    }
    getParticipantOfDnById(dn, id) {
        var _a, _b;
        return (_b = (_a = this.fullInfo) === null || _a === void 0 ? void 0 : _a.callcontrol.get(dn)) === null || _b === void 0 ? void 0 : _b.participants.get(id);
    }
};
exports.DialerAppService = DialerAppService;
exports.DialerAppService = DialerAppService = tslib_1.__decorate([
    (0, tsyringe_1.injectable)(),
    (0, tsyringe_1.singleton)(),
    tslib_1.__param(0, (0, tsyringe_1.inject)(ExternalApi_service_1.ExternalApiService)),
    tslib_1.__metadata("design:paramtypes", [ExternalApi_service_1.ExternalApiService])
], DialerAppService);
//# sourceMappingURL=DialerApp.service.js.map