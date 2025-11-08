"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppService = void 0;
const tslib_1 = require("tslib");
const constants_1 = require("../constants");
const busboy = require("busboy");
const tsyringe_1 = require("tsyringe");
const wav = require("wav");
const CustomIVRApp_service_1 = require("./CustomIVRAppExample/CustomIVRApp.service");
const OutboundCampaignApp_service_1 = require("./OutboundCampaignExample/OutboundCampaignApp.service");
const path = require("path");
const DialerApp_service_1 = require("./DialerAppExample/DialerApp.service");
const AlfaAIService_service_1 = require("./AlfaAIServiceExample/AlfaAIService.service");
const Error_1 = require("../Error");
let AppService = class AppService {
    constructor(customIvrSvc, outboundCampaignSvc, dialerAppSvc, alfaAISvc) {
        this.customIvrSvc = customIvrSvc;
        this.outboundCampaignSvc = outboundCampaignSvc;
        this.dialerAppSvc = dialerAppSvc;
        this.alfaAISvc = alfaAISvc;
    }
    /**
     * entire method to connect specified application
     * @param body
     * @param intId
     */
    async connectApplication(body, intId) {
        if (intId === constants_1.AppType.CustomIvr) {
            await this.customIvrSvc.connect(body, intId);
        }
        else if (intId === constants_1.AppType.Campaign) {
            await this.outboundCampaignSvc.connect(body, intId);
        }
        else if (intId === constants_1.AppType.Dialer) {
            await this.dialerAppSvc.connect(body, intId);
        }
        else if (intId === constants_1.AppType.AlfaAI) {
            await this.alfaAISvc.connect(body, intId);
        }
        else {
            throw new Error_1.BadRequest('Unknown application type');
        }
    }
    /**
     * entire method to disconnect specified application
     * @param intId
     */
    async disconnectApplication(intId) {
        if (intId === constants_1.AppType.CustomIvr) {
            await this.customIvrSvc.disconnect();
        }
        else if (intId === constants_1.AppType.Campaign) {
            await this.outboundCampaignSvc.disconnect();
        }
        else if (intId === constants_1.AppType.Dialer) {
            await this.dialerAppSvc.disconnect();
        }
        else if (intId === constants_1.AppType.AlfaAI) {
            await this.alfaAISvc.disconnect();
        }
        else {
            throw new Error_1.BadRequest('Unknown application type');
        }
    }
    getAppStatus(intId) {
        if (intId === constants_1.AppType.CustomIvr) {
            return this.customIvrSvc.status();
        }
        else if (intId === constants_1.AppType.Campaign) {
            return this.outboundCampaignSvc.status();
        }
        else if (intId === constants_1.AppType.Dialer) {
            return this.dialerAppSvc.status();
        }
        else if (intId === constants_1.AppType.AlfaAI) {
            return this.alfaAISvc.status();
        }
        else {
            throw new Error_1.BadRequest('Unknown application type');
        }
    }
    /**
     * Load config for custom IVR
     * @param req
     * @returns
     */
    async loadIVRconfig(req) {
        return new Promise((res, rej) => {
            const bb = busboy({ headers: req.headers });
            const config = {};
            bb.on('file', (fieldName, file, info) => {
                const { filename, mimeType } = info;
                if (mimeType === 'audio/wav') {
                    config.wavSource = filename;
                    const pathToFile = path.resolve(__dirname, '../../', 'public');
                    const outputWriter = new wav.FileWriter(path.join(pathToFile, 'output.wav'), {
                        sampleRate: 8000,
                        channels: 1,
                    });
                    file.pipe(outputWriter);
                }
            });
            bb.on('field', (name, val) => {
                try {
                    config[name] = JSON.parse(val);
                }
                catch (_a) {
                    config[name] = val;
                }
            });
            bb.on('close', async () => {
                try {
                    this.customIvrSvc.setup(config);
                    res();
                }
                catch (_a) {
                    rej(new Error_1.BadRequest('Configuration contains errors'));
                }
            });
            bb.on('error', () => rej(new Error_1.InternalServerError('Form upload failed')));
            req.pipe(bb);
        });
    }
    /**
     * Load config for ALFA AI
     * @param req
     * @returns
     */
    async loadAlfaAIConfig(req) {
        return new Promise((res, rej) => {
            const bb = busboy({ headers: req.headers });
            const config = {};
            bb.on('field', (name, val) => {
                try {
                    config[name] = JSON.parse(val);
                }
                catch (_a) {
                    config[name] = val;
                }
            });
            bb.on('close', async () => {
                try {
                    this.alfaAISvc.setup(config);
                    res();
                }
                catch (_a) {
                    rej(new Error_1.BadRequest('Configuration contains errors'));
                }
            });
            bb.on('error', () => rej(new Error_1.InternalServerError('Form upload failed')));
            req.pipe(bb);
        });
    }
    setDialerActiveDevice({ activeDeviceId }) {
        return this.dialerAppSvc.setActiveDeviceId(activeDeviceId);
    }
    /**
     * entire method for control participant for specified application
     * @param body
     * @param intId
     */
    controlParticipant(body, intId) {
        if (body.participantId === undefined || body.action === undefined) {
            throw new Error_1.BadRequest(`${body.participantId === undefined ? 'participantID' : ''}${body.action === undefined ? 'action' : ''} is not specified`);
        }
        if (intId === constants_1.AppType.Campaign) {
            return this.outboundCampaignSvc.controlParticipant(body.participantId, body.action, body.destination);
        }
        else if (intId === constants_1.AppType.CustomIvr) {
            return this.customIvrSvc.controlParticipant(body.participantId, body.action, body.destination);
        }
        else if (intId === constants_1.AppType.Dialer) {
            return this.dialerAppSvc.controlParticipant(body.participantId, body.action, body.destination);
        }
        else if (intId === constants_1.AppType.AlfaAI) {
            return this.alfaAISvc.controlParticipant(body.participantId, body.action, body.destination);
        }
        else {
            throw new Error_1.BadRequest('Unknown Application Type');
        }
    }
    /**
     * entire method for dialing for specified application
     * @param dialingSetup
     * @param intId
     */
    async startDialing(dialingSetup, intId) {
        if (intId === constants_1.AppType.Campaign) {
            this.outboundCampaignSvc.startDialing(dialingSetup);
        }
        else if (intId === constants_1.AppType.CustomIvr) {
            this.customIvrSvc.startDialing(dialingSetup);
        }
        else if (intId === constants_1.AppType.Dialer) {
            this.dialerAppSvc.makeCall(dialingSetup.sources);
        }
        else if (intId === constants_1.AppType.AlfaAI) {
            this.alfaAISvc.startDialing(dialingSetup);
        }
        else {
            throw new Error_1.BadRequest('Failed to start Dialing: Unknown Application Type');
        }
    }
};
exports.AppService = AppService;
exports.AppService = AppService = tslib_1.__decorate([
    (0, tsyringe_1.injectable)(),
    (0, tsyringe_1.singleton)(),
    tslib_1.__param(0, (0, tsyringe_1.inject)(CustomIVRApp_service_1.CustomIVRAppService)),
    tslib_1.__param(1, (0, tsyringe_1.inject)(OutboundCampaignApp_service_1.OutboundCampaignService)),
    tslib_1.__param(2, (0, tsyringe_1.inject)(DialerApp_service_1.DialerAppService)),
    tslib_1.__param(3, (0, tsyringe_1.inject)(AlfaAIService_service_1.AlfaAIService)),
    tslib_1.__metadata("design:paramtypes", [CustomIVRApp_service_1.CustomIVRAppService,
        OutboundCampaignApp_service_1.OutboundCampaignService,
        DialerApp_service_1.DialerAppService,
        AlfaAIService_service_1.AlfaAIService])
], AppService);
//# sourceMappingURL=App.service.js.map