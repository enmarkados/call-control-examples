"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CustomIVRAppService = void 0;
const tslib_1 = require("tslib");
const types_1 = require("../../types");
const tsyringe_1 = require("tsyringe");
const fs = require("fs");
const utils_1 = require("../../utils");
const constants_1 = require("../../constants");
const path = require("path");
const axios_1 = require("axios");
const ExternalApi_service_1 = require("../ExternalApi.service");
const Error_1 = require("../../Error");
const ws_1 = require("ws");
const AiIntegration_service_1 = require("../AiIntegrationExample/AiIntegration.service");
const chalk = require("chalk");
let CustomIVRAppService = class CustomIVRAppService {
    constructor(externalApiSvc, aiSvc) {
        this.externalApiSvc = externalApiSvc;
        this.aiSvc = aiSvc;
        this.sourceDn = null;
        this.config = null;
        this.callQueue = new utils_1.Queue();
        this.incomingCallsParticipants = new Map();
        this.failedCalls = [];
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
         * event handler for incoming webhooks from PBX
         * @param wsEvent
         * @returns
         */
        this.wsEventHandler = (json) => {
            var _a, _b, _c, _d;
            try {
                const wsEvent = JSON.parse(json);
                if (!this.externalApiSvc.connected || !((_a = wsEvent === null || wsEvent === void 0 ? void 0 : wsEvent.event) === null || _a === void 0 ? void 0 : _a.entity)) {
                    return;
                }
                const { dn, id, type } = (0, utils_1.determineOperation)(wsEvent.event.entity);
                switch (wsEvent.event.event_type) {
                    case types_1.EventType.Upset:
                        {
                            this.externalApiSvc
                                .requestUpdatedEntityFromWebhookEvent(wsEvent)
                                .then((res) => {
                                var _a;
                                const data = res.data;
                                this.updateParticipant(parseFloat(id), data, wsEvent.event.entity);
                                if (dn === this.sourceDn) {
                                    if (type === constants_1.PARTICIPANT_TYPE_UPDATE) {
                                        /**
                                         * handle here updated participants
                                         */
                                        const participant = this.getParticipantOfDnById(dn, parseFloat(id));
                                        if (!participant || !this.externalApiSvc.connected) {
                                            return;
                                        }
                                        if (participant.status === constants_1.PARTICIPANT_STATUS_CONNECTED) {
                                            if ((_a = this.config) === null || _a === void 0 ? void 0 : _a.aiModeOn) {
                                                this.handleAIStreams(participant.id);
                                            }
                                            else {
                                                this.handleParticipantPromptStream(participant.id);
                                            }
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
                        }
                        break;
                    case types_1.EventType.DTMFstring:
                        {
                            if (dn === this.sourceDn) {
                                if (type === constants_1.PARTICIPANT_TYPE_UPDATE) {
                                    /**
                                     * handle here recieved DTMF strings
                                     */
                                    const participant = this.getParticipantOfDnById(dn, parseFloat(id));
                                    if (this.externalApiSvc.connected &&
                                        participant &&
                                        typeof ((_c = (_b = wsEvent.event) === null || _b === void 0 ? void 0 : _b.attached_data) === null || _c === void 0 ? void 0 : _c.dtmf_input) === 'string' &&
                                        !participant.dtmfHandlingInProcess) {
                                        this.handleDTMFInput(participant.id, wsEvent.event.attached_data.dtmf_input).catch((e) => console.error(chalk.red('🚨', e)));
                                    }
                                }
                            }
                        }
                        break;
                    case types_1.EventType.Remove: {
                        if (dn === this.sourceDn) {
                            if (type === constants_1.PARTICIPANT_TYPE_UPDATE) {
                                /**
                                 * handle here removed participants
                                 */
                                const idNumeric = parseFloat(id);
                                if (idNumeric) {
                                    this.gracefulShutdownStream(idNumeric).finally(() => {
                                        (0, utils_1.set)(this.fullInfo, wsEvent.event.entity, undefined);
                                        const participants = this.getParticipantsOfDn(this.sourceDn);
                                        if (!participants || (participants === null || participants === void 0 ? void 0 : participants.size) < 1) {
                                            this.makeCallsToDst();
                                        }
                                    });
                                }
                            }
                        }
                    }
                }
            }
            catch (err) {
                if (axios_1.default.isAxiosError(err)) {
                    console.error(chalk.red(`❌AXIOS ERROR code: ${(_d = err.response) === null || _d === void 0 ? void 0 : _d.status}`));
                }
                else
                    console.error('Unknown error', err);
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
            if (connectConfig.appId === undefined ||
                connectConfig.appSecret === undefined ||
                connectConfig.pbxBase === undefined ||
                appType !== constants_1.AppType.CustomIvr) {
                throw new Error_1.BadRequest('App Connection configuration is broken');
            }
            await this.externalApiSvc.setup(connectConfig, appType);
            if (!this.externalApiSvc.wsClient)
                throw new Error_1.BadRequest('Websocket client is not initialized');
            (0, utils_1.useWebsocketListeners)(this.externalApiSvc.wsClient, this.wsEventHandler, this.onReconnectWs, this.externalApiSvc.restoreTries);
            const fullInfo = await this.externalApiSvc.getFullInfo();
            this.fullInfo = (0, utils_1.fullInfoToObject)(fullInfo.data);
            const thesource = Array.from(this.fullInfo.callcontrol.values()).find((val) => val.type === 'Wroutepoint');
            if (!thesource) {
                throw new Error_1.BadRequest('Application bound to the wrong dn, dn is not found or application hook is invalid, type should be Extension');
            }
            this.sourceDn = (_a = thesource.dn) !== null && _a !== void 0 ? _a : null;
            if (!this.sourceDn) {
                throw new Error_1.BadRequest('Source DN is missing');
            }
            this.externalApiSvc.connected = true;
        }
        catch (e) {
            this.externalApiSvc.disconnect();
            throw e;
        }
    }
    /**
     * Disconnect application
     */
    async disconnect() {
        var _a, _b, _c, _d;
        for (const part of (_b = (_a = this.getParticipantsOfDn(this.sourceDn)) === null || _a === void 0 ? void 0 : _a.values()) !== null && _b !== void 0 ? _b : []) {
            if (part.streamCancelationToken) {
                await this.gracefulShutdownStream(part.id);
            }
        }
        this.externalApiSvc.disconnect();
        this.config = null;
        this.sourceDn = null;
        (_c = this.fullInfo) === null || _c === void 0 ? void 0 : _c.callcontrol.clear();
        this.failedCalls = [];
        this.callQueue.clear();
        (_d = this.externalApiSvc.wsClient) === null || _d === void 0 ? void 0 : _d.terminate();
    }
    /**
     * App status
     * @returns
     */
    status() {
        var _a, _b, _c, _d, _e;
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
            keymap: (_a = this.config) === null || _a === void 0 ? void 0 : _a.keyCommands,
            callQueue,
            wavSource: (_b = this.config) === null || _b === void 0 ? void 0 : _b.wavSource,
            failedCalls: this.failedCalls,
            currentParticipants: participants
                ? Array.from(participants.values()).map((participant) => ({
                    ...participant,
                    streamCancelationToken: undefined,
                    flushChunksToken: undefined,
                    recognizeStream: undefined,
                    dtmfHandlingInProcess: undefined,
                    stream: undefined,
                }))
                : [],
            wsConnected: ((_c = this.externalApiSvc.wsClient) === null || _c === void 0 ? void 0 : _c.readyState) !== ws_1.WebSocket.CLOSED,
            aiModeOn: (_d = this.config) === null || _d === void 0 ? void 0 : _d.aiModeOn,
            aiStreamMode: (_e = this.config) === null || _e === void 0 ? void 0 : _e.aiStreamMode,
        };
    }
    /**
     * Ivr config update
     * prompt, dtmf values
     * @param config
     */
    setup(config) {
        this.config = {
            ...config,
            aiStreamMode: Number(config.aiStreamMode),
        };
    }
    getParticipantOfDnById(dn, id) {
        var _a, _b;
        return (_b = (_a = this.fullInfo) === null || _a === void 0 ? void 0 : _a.callcontrol.get(dn)) === null || _b === void 0 ? void 0 : _b.participants.get(String(id));
    }
    getParticipantOfTheSourceDnById(id) {
        if (!this.sourceDn)
            return undefined;
        return this.getParticipantOfDnById(this.sourceDn, id);
    }
    getParticipantsOfDn(dn) {
        var _a, _b;
        return dn ? (_b = (_a = this.fullInfo) === null || _a === void 0 ? void 0 : _a.callcontrol.get(dn)) === null || _b === void 0 ? void 0 : _b.participants : undefined;
    }
    updateParticipant(participantId, newData, whookEventEntity) {
        if (!this.fullInfo || !this.sourceDn)
            throw Error('Full Info is missing');
        const exParticipant = this.getParticipantOfTheSourceDnById(participantId);
        if (!exParticipant) {
            return (0, utils_1.set)(this.fullInfo, whookEventEntity, newData);
        }
        else {
            return (0, utils_1.set)(this.fullInfo, (0, utils_1.getParticipantUpdatePath)(participantId, this.sourceDn), {
                ...exParticipant,
                ...newData,
            });
        }
    }
    /**
     * Starts handling stream for participant
     * getting audio stream from participant + post stream from file
     * @param participant
     * @returns
     */
    async handleParticipantPromptStream(participantId) {
        if (!this.config) {
            return;
        }
        const participant = this.getParticipantOfTheSourceDnById(participantId);
        if (!participant || !this.sourceDn || !participant.id || participant.stream !== undefined)
            return;
        try {
            const outputStream = new TransformStream();
            const outputWriter = outputStream.writable.getWriter();
            const updated = this.updateParticipant(participant.id, {
                stream: outputWriter,
                streamCancelationToken: new utils_1.CancelationToken(),
            });
            const postAudio = this.externalApiSvc.postAudioStream(this.sourceDn, participant.id, outputStream.readable, updated.streamCancelationToken);
            const getAudio = this.externalApiSvc
                .getAudioStream(this.sourceDn, participant.id)
                .then((response) => {
                response.data.on('close', () => {
                    this.gracefulShutdownStream(participant.id);
                });
            });
            this.startStreamFromFile('output.wav', participant.id);
            return Promise.all([getAudio, postAudio]).catch(() => {
                this.gracefulShutdownStream(participant.id);
            });
        }
        catch (_a) {
            this.gracefulShutdownStream(participant.id);
        }
    }
    async processTranscription(chunk, participant) {
        var _a, _b, _c, _d, _e, _f;
        const transcription = ((_d = (_c = (_b = (_a = chunk.results) === null || _a === void 0 ? void 0 : _a[0]) === null || _b === void 0 ? void 0 : _b.alternatives) === null || _c === void 0 ? void 0 : _c[0]) === null || _d === void 0 ? void 0 : _d.transcript) || '';
        if (((_f = (_e = chunk.results) === null || _e === void 0 ? void 0 : _e[0]) === null || _f === void 0 ? void 0 : _f.isFinal) && transcription) {
            if (this.config.aiStreamMode === types_1.StreamMode.AiChat) {
                await this.handleAiChatMode(participant, transcription);
            }
            else if (this.config.aiStreamMode === types_1.StreamMode.Echo) {
                await this.handleEchoMode(participant, transcription);
            }
        }
    }
    async streamOutgoingAudio(participantId, recognizeStream) {
        try {
            const response = await this.externalApiSvc.getAudioStream(this.sourceDn, participantId);
            let chunks = [];
            response.data.on('data', (chunk) => {
                chunks.push(chunk);
                if (chunks.length >= 50) {
                    recognizeStream.write(Buffer.concat(chunks));
                    chunks = [];
                }
            });
            response.data.on('close', () => this.gracefulShutdownStream(participantId));
        }
        catch (err) {
            console.error(chalk.red('Speech API error:', err));
        }
    }
    async handleAiChatMode(participant, transcription) {
        var _a, _b, _c, _d;
        try {
            const responseChat = this.aiSvc.createChatCompletion();
            const response = await responseChat.sendMessage(transcription);
            const parts = ((_d = (_c = (_b = (_a = response === null || response === void 0 ? void 0 : response.response) === null || _a === void 0 ? void 0 : _a.candidates) === null || _b === void 0 ? void 0 : _b[0]) === null || _c === void 0 ? void 0 : _c.content) === null || _d === void 0 ? void 0 : _d.parts) || [];
            let responseText = parts
                .map((part) => { var _a; return (_a = part.text) === null || _a === void 0 ? void 0 : _a.replace(/\*+/gm, ''); })
                .join(' ')
                .trim();
            console.info(chalk.green('🌞🚀 Prompt created:'), chalk.blue(responseText));
            if (responseText && participant.flushChunksToken) {
                participant.flushChunksToken.emit('cancel');
                console.info(chalk.cyan('💬 Creating speech...'));
                const audioResponse = await this.aiSvc.createSpeech(responseText);
                console.info(chalk.green('✅ Audio response created'));
                await this.sendAudioToStream(audioResponse, participant);
            }
        }
        catch (err) {
            console.error(chalk.red('❌ Vertex AI error:', err));
        }
    }
    async handleEchoMode(participant, transcription) {
        try {
            const audioResponse = await this.aiSvc.createSpeech(transcription);
            await this.sendAudioToStream(audioResponse, participant);
        }
        catch (err) {
            console.error(chalk.red('❌ Error in Echo mode create speech:', err));
        }
    }
    async sendAudioToStream(audioResponse, participant) {
        var _a;
        if (((_a = audioResponse === null || audioResponse === void 0 ? void 0 : audioResponse[0]) === null || _a === void 0 ? void 0 : _a.audioContent) && participant.flushChunksToken) {
            console.warn(chalk.green('✅ Audio response recieved'));
            try {
                await (0, utils_1.writeSlicedAudioStream)(audioResponse[0].audioContent, participant.stream, participant.flushChunksToken);
            }
            catch (err) {
                console.warn(chalk.yellow('🤚 Sliced audio stream has been stopped...', err));
            }
        }
    }
    initializeStreams(participanId) {
        const outputStream = new TransformStream();
        const outputWriter = outputStream.writable.getWriter();
        const recognizeStream = this.aiSvc.createRecognizeStream();
        const updatedParticipant = this.updateParticipant(participanId, {
            stream: outputWriter,
            streamCancelationToken: new utils_1.CancelationToken(),
            flushChunksToken: new utils_1.CancelationToken(),
            recognizeStream,
        });
        if (!updatedParticipant)
            return { updatedParticipant: undefined, outputStream: undefined };
        recognizeStream.on('error', (error) => {
            console.error(chalk.red('❌ Google Speech API Stream Error:', error));
            recognizeStream.destroy();
        });
        recognizeStream.on('data', async (chunk) => {
            await this.processTranscription(chunk, updatedParticipant);
        });
        return { updatedParticipant, outputStream };
    }
    handleAIStreams(participantId) {
        if (!this.config)
            return;
        const participant = this.getParticipantOfTheSourceDnById(participantId);
        if (!participant || !this.sourceDn || !participant.id || participant.stream !== undefined)
            return;
        try {
            const { updatedParticipant, outputStream } = this.initializeStreams(participantId);
            if (!updatedParticipant || !outputStream) {
                console.error(chalk.red('❌ Cannot proceed with the stream, participant is missing'));
                return;
            }
            const audioStreamingTasks = [
                this.streamOutgoingAudio(participant.id, updatedParticipant.recognizeStream),
                this.externalApiSvc.postAudioStream(this.sourceDn, participant.id, outputStream.readable, updatedParticipant.streamCancelationToken),
            ];
            return Promise.all(audioStreamingTasks).catch(() => {
                this.gracefulShutdownStream(participant.id);
            });
        }
        catch (error) {
            console.error(chalk.red('❌ Error handling AI streams:', error));
        }
    }
    /**
     * Writing from file to writeable stream
     * @param wavPath
     * @param participantId
     * @param needRefrsh
     * @param isLoop
     */
    startStreamFromFile(wavPath, participantId, needRefrsh = false, isLoop = false) {
        var _a;
        const participant = this.getParticipantOfTheSourceDnById(participantId);
        if (!participant)
            return;
        if (participant.stream !== undefined) {
            let participantUpd = participant;
            if (needRefrsh || !participant.flushChunksToken) {
                // * interrupt chunked stream
                (_a = participant.flushChunksToken) === null || _a === void 0 ? void 0 : _a.emit('cancel');
                participantUpd = this.updateParticipant(participant.id, {
                    flushChunksToken: new utils_1.CancelationToken(),
                });
            }
            const readable = fs.createReadStream(path.resolve(__dirname, '../../../', 'public', wavPath));
            const chunks = [];
            readable.on('data', async (chunk) => {
                chunks.push(chunk);
            });
            readable.on('end', async () => {
                try {
                    if (isLoop) {
                        // Repeat stream from audio file
                        while (true) {
                            await (0, utils_1.writeSlicedAudioStream)(Buffer.concat(chunks), participantUpd.stream, participantUpd.flushChunksToken);
                        }
                    }
                    else {
                        await (0, utils_1.writeSlicedAudioStream)(Buffer.concat(chunks), participantUpd.stream, participantUpd.flushChunksToken);
                    }
                }
                catch (_a) { }
            });
        }
    }
    /**
     * Stop writing to writeable stream and Shutdown all streams for participant
     * @param participantId
     */
    gracefulShutdownStream(participantId) {
        var _a, _b;
        const participant = this.getParticipantOfTheSourceDnById(participantId);
        if (participant === null || participant === void 0 ? void 0 : participant.recognizeStream) {
            participant.recognizeStream.destroy();
        }
        if ((participant === null || participant === void 0 ? void 0 : participant.streamCancelationToken) || (participant === null || participant === void 0 ? void 0 : participant.flushChunksToken)) {
            (_a = participant.flushChunksToken) === null || _a === void 0 ? void 0 : _a.emit('cancel'); // FLush chunk writer
            (_b = participant.streamCancelationToken) === null || _b === void 0 ? void 0 : _b.emit('cancel'); // Cancel Request
            if (participant.stream) {
                return participant.stream
                    .close()
                    .catch((e) => console.error(chalk.red(e)))
                    .finally(() => {
                    this.updateParticipant(participant.id, {
                        stream: undefined,
                        streamCancelationToken: undefined,
                        flushChunksToken: undefined,
                    });
                });
            }
        }
        console.warn(chalk.yellow('✅ Streams have been gracefully ended'));
        return Promise.resolve();
    }
    /**
     * handles incoming dtmfs from participant
     * @param participant
     * @param dtmfCode
     */
    async handleDTMFInput(participantId, dtmfCode) {
        var _a, _b;
        if (!this.config || !this.sourceDn) {
            throw new Error_1.BadRequest(chalk.red('❌ Config is missing'));
        }
        const participant = this.getParticipantOfTheSourceDnById(participantId);
        if (!participant)
            return;
        const redirectionNumber = (_a = this.config) === null || _a === void 0 ? void 0 : _a.keyCommands[parseFloat(dtmfCode)];
        if (redirectionNumber) {
            try {
                this.startStreamFromFile('USProgresstone.wav', participant.id, true, true);
                await this.externalApiSvc.controlParticipant(this.sourceDn, participant.id, constants_1.PARTICIPANT_CONTROL_ROUTE_TO, redirectionNumber);
                // SUCCESS
                this.gracefulShutdownStream(participant.id);
                await this.externalApiSvc.controlParticipant(this.sourceDn, participant.id, constants_1.PARTICIPANT_CONTROL_DROP);
            }
            catch (_c) {
                // CANCEL CURRENT SLICED STREAM
                (_b = participant.flushChunksToken) === null || _b === void 0 ? void 0 : _b.emit('cancel');
                // START AGAIN
                this.startStreamFromFile('output.wav', participant.id, true);
            }
        }
        else {
            throw new Error_1.BadRequest('Redirection Number is not defined');
        }
    }
    /**
     *  start prepare queue and start makeCalls
     * @param dialingSetup
     */
    startDialing(dialingSetup) {
        const arr = dialingSetup.sources
            .split(',')
            .map((num) => num.trim())
            .filter((numb) => {
            return !!numb;
        });
        arr.forEach((destNumber) => this.callQueue.enqueue(destNumber));
        this.makeCallsToDst();
    }
    /**
     * makes calls from call queue
     * @returns
     */
    async makeCallsToDst() {
        var _a, _b, _c, _d, _e;
        if (!this.callQueue.isEmpty()) {
            if (this.callQueue.items.head !== null) {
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
                    if (!((_c = response.data.result) === null || _c === void 0 ? void 0 : _c.id)) {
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
        }
        else {
            // queue is empty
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
        const participant = this.getParticipantOfDnById(this.sourceDn, participantId);
        if (!participant) {
            return;
        }
        return this.externalApiSvc.controlParticipant(this.sourceDn, participant.id, action, destination);
    }
};
exports.CustomIVRAppService = CustomIVRAppService;
exports.CustomIVRAppService = CustomIVRAppService = tslib_1.__decorate([
    (0, tsyringe_1.injectable)(),
    (0, tsyringe_1.singleton)(),
    tslib_1.__param(0, (0, tsyringe_1.inject)(ExternalApi_service_1.ExternalApiService)),
    tslib_1.__param(1, (0, tsyringe_1.inject)(AiIntegration_service_1.AiIntegrationService)),
    tslib_1.__metadata("design:paramtypes", [ExternalApi_service_1.ExternalApiService,
        AiIntegration_service_1.AiIntegrationService])
], CustomIVRAppService);
//# sourceMappingURL=CustomIVRApp.service.js.map