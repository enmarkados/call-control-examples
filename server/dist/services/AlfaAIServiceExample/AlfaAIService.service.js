"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AlfaAIService = void 0;
const tslib_1 = require("tslib");
const types_1 = require("../../types");
const tsyringe_1 = require("tsyringe");
const fs = require("fs");
const path = require("path");
const utils_1 = require("../../utils");
const web_1 = require("stream/web");
const constants_1 = require("../../constants");
const axios_1 = require("axios");
const ExternalApi_service_1 = require("../ExternalApi.service");
const AlfaAIIntegration_service_1 = require("../AlfaAIIntegrationExample/AlfaAIIntegration.service");
const Error_1 = require("../../Error");
const ws_1 = require("ws");
const chalk = require("chalk");
let AlfaAIService = class AlfaAIService {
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
            var _a, _b, _c, _d, _e, _f, _g;
            try {
                const wsEvent = JSON.parse(json);
                if (!this.externalApiSvc.connected || !((_a = wsEvent === null || wsEvent === void 0 ? void 0 : wsEvent.event) === null || _a === void 0 ? void 0 : _a.entity)) {
                    return;
                }
                const { dn, id, type } = (0, utils_1.determineOperation)(wsEvent.event.entity);
                // Log para debugging de eventos - verificar si el DN coincide
                const isTargetDn = dn === this.sourceDn || dn === '8001' || dn === 'apitest';
                if (isTargetDn) {
                    console.log(chalk.cyan(`📞 Evento recibido: ${wsEvent.event.event_type} para DN: ${dn}, ID: ${id}, Tipo: ${type}`));
                    console.log(chalk.cyan(`   Source DN configurado: ${this.sourceDn}`));
                }
                switch (wsEvent.event.event_type) {
                    case types_1.EventType.Upset:
                        {
                            this.externalApiSvc
                                .requestUpdatedEntityFromWebhookEvent(wsEvent)
                                .then((res) => {
                                var _a;
                                const data = res.data;
                                this.updateParticipant(parseFloat(id), data, wsEvent.event.entity);
                                // Verificar si el DN coincide (apitest, 8001 o el sourceDn configurado)
                                const shouldHandle = dn === this.sourceDn || dn === '8001' || dn === 'apitest';
                                if (shouldHandle) {
                                    if (type === constants_1.PARTICIPANT_TYPE_UPDATE) {
                                        /**
                                         * handle here updated participants
                                         */
                                        const participant = this.getParticipantOfDnById(dn, parseFloat(id));
                                        if (!participant) {
                                            if (isTargetDn) {
                                                console.log(chalk.yellow(`⚠️  Participante no encontrado para DN: ${dn}, ID: ${id}`));
                                            }
                                            return;
                                        }
                                        if (!this.externalApiSvc.connected) {
                                            if (isTargetDn) {
                                                console.log(chalk.yellow(`⚠️  Servicio no conectado`));
                                            }
                                            return;
                                        }
                                        if (isTargetDn) {
                                            console.log(chalk.cyan(`   Estado del participante: ${participant.status}`));
                                        }
                                        if (participant.status === constants_1.PARTICIPANT_STATUS_CONNECTED) {
                                            console.log(chalk.green(`✅ Participante conectado: ID ${participant.id}, DN: ${dn}`));
                                            if ((_a = this.config) === null || _a === void 0 ? void 0 : _a.aiModeOn) {
                                                console.log(chalk.cyan('🤖 Iniciando flujos de IA...'));
                                                this.handleAIStreams(participant.id, dn);
                                            }
                                            else {
                                                console.log(chalk.cyan('🎵 Iniciando flujo estándar de IVR...'));
                                                this.handleParticipantPromptStream(participant.id, dn);
                                            }
                                        }
                                        else if (isTargetDn) {
                                            console.log(chalk.yellow(`⏳ Participante en estado: ${participant.status}, esperando conexión...`));
                                        }
                                    }
                                }
                            })
                                .catch((err) => {
                                var _a, _b, _c, _d;
                                if (axios_1.default.isAxiosError(err)) {
                                    const status = (_a = err.response) === null || _a === void 0 ? void 0 : _a.status;
                                    const statusText = (_b = err.response) === null || _b === void 0 ? void 0 : _b.statusText;
                                    const url = (_c = err.config) === null || _c === void 0 ? void 0 : _c.url;
                                    const data = (_d = err.response) === null || _d === void 0 ? void 0 : _d.data;
                                    console.error(chalk.red(`❌ AXIOS ERROR:`));
                                    console.error(chalk.red(`   Status: ${status} ${statusText}`));
                                    console.error(chalk.red(`   URL: ${url}`));
                                    if (data) {
                                        console.error(chalk.red(`   Response: ${JSON.stringify(data, null, 2)}`));
                                    }
                                }
                                else {
                                    console.error(chalk.red('❌ Unknown error:', err));
                                }
                            });
                        }
                        break;
                    case types_1.EventType.DTMFstring:
                        {
                            // Manejar DTMF para 8001 o sourceDn
                            const shouldHandle = dn === '8001' || dn === this.sourceDn;
                            if (shouldHandle) {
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
                        // Manejar remoción para 8001 o sourceDn
                        const shouldHandle = dn === '8001' || dn === this.sourceDn;
                        if (shouldHandle) {
                            if (type === constants_1.PARTICIPANT_TYPE_UPDATE) {
                                /**
                                 * handle here removed participants
                                 */
                                const idNumeric = parseFloat(id);
                                if (idNumeric) {
                                    this.gracefulShutdownStream(idNumeric, dn).finally(() => {
                                        (0, utils_1.set)(this.fullInfo, wsEvent.event.entity, undefined);
                                        // Verificar participantes en todos los DNs relevantes
                                        const sourceParticipants = this.getParticipantsOfDn(this.sourceDn);
                                        const dn8001Participants = this.getParticipantsOfDn('8001');
                                        const apitestParticipants = this.getParticipantsOfDn('apitest');
                                        const totalParticipants = ((sourceParticipants === null || sourceParticipants === void 0 ? void 0 : sourceParticipants.size) || 0) +
                                            ((dn8001Participants === null || dn8001Participants === void 0 ? void 0 : dn8001Participants.size) || 0) +
                                            ((apitestParticipants === null || apitestParticipants === void 0 ? void 0 : apitestParticipants.size) || 0);
                                        if (totalParticipants < 1) {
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
                    const status = (_d = err.response) === null || _d === void 0 ? void 0 : _d.status;
                    const statusText = (_e = err.response) === null || _e === void 0 ? void 0 : _e.statusText;
                    const url = (_f = err.config) === null || _f === void 0 ? void 0 : _f.url;
                    const data = (_g = err.response) === null || _g === void 0 ? void 0 : _g.data;
                    console.error(chalk.red(`❌ AXIOS ERROR:`));
                    console.error(chalk.red(`   Status: ${status} ${statusText}`));
                    console.error(chalk.red(`   URL: ${url}`));
                    if (data) {
                        console.error(chalk.red(`   Response: ${JSON.stringify(data, null, 2)}`));
                    }
                }
                else {
                    console.error(chalk.red('❌ Unknown error:', err));
                }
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
                appType !== constants_1.AppType.AlfaAI) {
                throw new Error_1.BadRequest('App Connection configuration is broken');
            }
            await this.externalApiSvc.setup(connectConfig, appType);
            if (!this.externalApiSvc.wsClient)
                throw new Error_1.BadRequest('Websocket client is not initialized');
            (0, utils_1.useWebsocketListeners)(this.externalApiSvc.wsClient, this.wsEventHandler, this.onReconnectWs, this.externalApiSvc.restoreTries);
            const fullInfo = await this.externalApiSvc.getFullInfo();
            this.fullInfo = (0, utils_1.fullInfoToObject)(fullInfo.data);
            // Log todos los DNs disponibles para debugging
            console.log(chalk.cyan('📋 DNs disponibles:'));
            Array.from(this.fullInfo.callcontrol.values()).forEach((dnInfo) => {
                console.log(chalk.cyan(`   DN: ${dnInfo.dn}, Tipo: ${dnInfo.type}`));
            });
            // Priorizar DN apitest (donde llegan las llamadas ahora)
            // Luego buscar 8001, luego otros Wroutepoint/Extension
            let thesource = Array.from(this.fullInfo.callcontrol.values()).find((val) => val.dn === 'apitest' && val.type === 'Wroutepoint');
            // Si no encuentra apitest, buscar 8001 como alternativa
            if (!thesource) {
                thesource = Array.from(this.fullInfo.callcontrol.values()).find((val) => val.dn === '8001');
            }
            // Si no encuentra ninguno específico, buscar cualquier Wroutepoint
            if (!thesource) {
                thesource = Array.from(this.fullInfo.callcontrol.values()).find((val) => val.type === 'Wroutepoint');
            }
            // Si aún no encuentra, buscar Extension
            if (!thesource) {
                thesource = Array.from(this.fullInfo.callcontrol.values()).find((val) => val.type === 'Extension');
            }
            if (!thesource) {
                console.error(chalk.red('❌ No se encontró ningún DN válido. DNs disponibles:'));
                Array.from(this.fullInfo.callcontrol.values()).forEach((dnInfo) => {
                    console.error(chalk.red(`   - ${dnInfo.dn} (${dnInfo.type})`));
                });
                throw new Error_1.BadRequest('Application bound to the wrong dn, dn is not found or application hook is invalid. Buscando DN apitest, 8001, Wroutepoint o Extension');
            }
            this.sourceDn = (_a = thesource.dn) !== null && _a !== void 0 ? _a : null;
            if (!this.sourceDn) {
                throw new Error_1.BadRequest('Source DN is missing');
            }
            console.log(chalk.green(`✅ DN seleccionado: ${this.sourceDn} (Tipo: ${thesource.type})`));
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
        var _a, _b, _c, _d, _e;
        for (const part of (_b = (_a = this.getParticipantsOfDn(this.sourceDn)) === null || _a === void 0 ? void 0 : _a.values()) !== null && _b !== void 0 ? _b : []) {
            if (part.streamCancelationToken) {
                await this.gracefulShutdownStream(part.id, (_c = this.sourceDn) !== null && _c !== void 0 ? _c : undefined);
            }
        }
        this.externalApiSvc.disconnect();
        this.config = null;
        this.sourceDn = null;
        (_d = this.fullInfo) === null || _d === void 0 ? void 0 : _d.callcontrol.clear();
        this.failedCalls = [];
        this.callQueue.clear();
        (_e = this.externalApiSvc.wsClient) === null || _e === void 0 ? void 0 : _e.terminate();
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
        // Obtener participantes del sourceDn y también de otros DNs donde pueden llegar llamadas
        const sourceParticipants = this.getParticipantsOfDn(this.sourceDn);
        const dn8001Participants = this.getParticipantsOfDn('8001');
        const apitestParticipants = this.getParticipantsOfDn('apitest');
        // Combinar participantes de todos los DNs relevantes, evitando duplicados
        const allParticipants = new Map();
        if (sourceParticipants) {
            sourceParticipants.forEach((participant, id) => {
                if (participant.id) {
                    allParticipants.set(participant.id, participant);
                }
            });
        }
        if (dn8001Participants) {
            dn8001Participants.forEach((participant, id) => {
                if (participant.id) {
                    allParticipants.set(participant.id, participant);
                }
            });
        }
        if (apitestParticipants) {
            apitestParticipants.forEach((participant, id) => {
                if (participant.id) {
                    allParticipants.set(participant.id, participant);
                }
            });
        }
        return {
            connected: this.externalApiSvc.connected,
            sorceDn: this.sourceDn,
            keymap: (_a = this.config) === null || _a === void 0 ? void 0 : _a.keyCommands,
            callQueue,
            wavSource: (_b = this.config) === null || _b === void 0 ? void 0 : _b.wavSource,
            failedCalls: this.failedCalls,
            currentParticipants: Array.from(allParticipants.values()).map((participant) => ({
                ...participant,
                streamCancelationToken: undefined,
                flushChunksToken: undefined,
                recognizeStream: undefined,
                dtmfHandlingInProcess: undefined,
                stream: undefined,
            })),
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
        if (!this.fullInfo)
            throw Error('Full Info is missing');
        // Determinar el DN del participante desde el entity path
        let participantDn = this.sourceDn;
        if (whookEventEntity) {
            const pathParts = whookEventEntity.split('/');
            // El path es: /callcontrol/{dn}/participants/{id}
            const dnIndex = pathParts.indexOf('callcontrol');
            if (dnIndex >= 0 && dnIndex + 1 < pathParts.length) {
                participantDn = pathParts[dnIndex + 1];
            }
        }
        // Buscar el participante en el DN correspondiente (8001 o sourceDn)
        const exParticipant = this.getParticipantOfDnById(participantDn || this.sourceDn, participantId);
        if (!exParticipant) {
            // Si no existe, crear usando el entity path
            if (whookEventEntity) {
                return (0, utils_1.set)(this.fullInfo, whookEventEntity, newData);
            }
            else {
                // Fallback: usar el DN 8001 o sourceDn
                const targetDn = participantDn || this.sourceDn || '8001';
                return (0, utils_1.set)(this.fullInfo, (0, utils_1.getParticipantUpdatePath)(participantId, targetDn), newData);
            }
        }
        else {
            // Actualizar participante existente
            const targetDn = participantDn || this.sourceDn;
            return (0, utils_1.set)(this.fullInfo, (0, utils_1.getParticipantUpdatePath)(participantId, targetDn), {
                ...exParticipant,
                ...newData,
            });
        }
    }
    async processTranscription(chunk, participant) {
        var _a, _b, _c, _d, _e, _f;
        if (!this.config) {
            return;
        }
        const transcription = ((_d = (_c = (_b = (_a = chunk.results) === null || _a === void 0 ? void 0 : _a[0]) === null || _b === void 0 ? void 0 : _b.alternatives) === null || _c === void 0 ? void 0 : _c[0]) === null || _d === void 0 ? void 0 : _d.transcript) || '';
        const isFinal = ((_f = (_e = chunk.results) === null || _e === void 0 ? void 0 : _e[0]) === null || _f === void 0 ? void 0 : _f.isFinal) || false;
        if (transcription) {
            console.log(chalk.cyan(`📝 Transcripción ${isFinal ? 'FINAL' : 'parcial'}: "${transcription}"`));
        }
        if (isFinal && transcription) {
            if (this.config.aiStreamMode === types_1.StreamMode.AiChat) {
                await this.handleAiChatMode(participant, transcription);
            }
            else if (this.config.aiStreamMode === types_1.StreamMode.Echo) {
                await this.handleEchoMode(participant, transcription);
            }
        }
    }
    async streamOutgoingAudio(participantId, recognizeStream, participantDn) {
        try {
            const response = await this.externalApiSvc.getAudioStream(participantDn, participantId);
            let chunks = [];
            response.data.on('data', (chunk) => {
                chunks.push(chunk);
                if (chunks.length >= 50) {
                    recognizeStream.write(Buffer.concat(chunks));
                    chunks = [];
                }
            });
            response.data.on('close', () => {
                console.log(chalk.yellow(`🔕 Stream de audio cerrado para participante ${participantId}`));
                if (chunks.length > 0) {
                    recognizeStream.write(Buffer.concat(chunks));
                }
                this.gracefulShutdownStream(participantId, participantDn);
            });
            response.data.on('error', (error) => {
                console.error(chalk.red(`❌ Error en stream de audio para participante ${participantId}:`), (error === null || error === void 0 ? void 0 : error.message) || error);
            });
        }
        catch (err) {
            const errorMessage = (err === null || err === void 0 ? void 0 : err.message) || String(err);
            console.error(chalk.red('❌ Error al obtener stream de audio:'), errorMessage);
            if (recognizeStream && typeof recognizeStream.destroy === 'function') {
                recognizeStream.destroy();
            }
        }
    }
    async handleAiChatMode(participant, transcription) {
        try {
            const responseText = await this.aiSvc.createChatCompletion(transcription);
            if (responseText && participant.flushChunksToken) {
                participant.flushChunksToken.emit('cancel');
                await new Promise((resolve) => setTimeout(resolve, 100));
                const audioBuffer = await this.aiSvc.createSpeech(responseText);
                await this.sendAudioToStream(audioBuffer, participant);
            }
        }
        catch (err) {
            console.error(chalk.red('❌ Error en modo IA:', err));
        }
    }
    async handleEchoMode(participant, transcription) {
        try {
            const audioBuffer = await this.aiSvc.createSpeech(transcription);
            await this.sendAudioToStream(audioBuffer, participant);
        }
        catch (err) {
            console.error(chalk.red('❌ Error en modo Echo:', err));
        }
    }
    async sendAudioToStream(audioBuffer, participant) {
        if (audioBuffer && participant.flushChunksToken) {
            try {
                await (0, utils_1.writeSlicedAudioStream)(audioBuffer, participant.stream, participant.flushChunksToken);
            }
            catch (err) {
                console.warn(chalk.yellow('🤚 Stream de audio interrumpido:', err));
            }
        }
    }
    initializeStreams(participantId, participantDn) {
        const outputStream = new web_1.TransformStream();
        const outputWriter = outputStream.writable.getWriter();
        const recognizeStream = this.aiSvc.createRecognizeStream();
        const targetDn = participantDn || this.sourceDn || '8001';
        const updatedParticipant = this.updateParticipant(participantId, {
            stream: outputWriter,
            streamCancelationToken: new utils_1.CancelationToken(),
            flushChunksToken: new utils_1.CancelationToken(),
            recognizeStream,
        }, `/callcontrol/${targetDn}/participants/${participantId}`);
        if (!updatedParticipant) {
            return { updatedParticipant: undefined, outputStream: undefined, participantDn: targetDn };
        }
        recognizeStream.on('error', (error) => {
            console.error(chalk.red('❌ Deepgram Speech API Stream Error:'), error);
            recognizeStream.destroy();
        });
        recognizeStream.on('data', async (chunk) => {
            await this.processTranscription(chunk, updatedParticipant);
        });
        return { updatedParticipant, outputStream, participantDn: targetDn };
    }
    handleAIStreams(participantId, participantDn) {
        if (!this.config) {
            return;
        }
        const targetDn = participantDn || this.sourceDn || '8001';
        const participant = this.getParticipantOfDnById(targetDn, participantId);
        if (!participant || !participant.id || participant.stream !== undefined) {
            return;
        }
        if (participant.status !== constants_1.PARTICIPANT_STATUS_CONNECTED) {
            return;
        }
        try {
            const { updatedParticipant, outputStream, participantDn: streamDn } = this.initializeStreams(participantId, targetDn);
            if (!updatedParticipant || !outputStream) {
                console.error(chalk.red('❌ Cannot proceed with the stream, participant is missing'));
                return;
            }
            const finalDn = streamDn || targetDn;
            const audioStreamingTasks = [
                this.streamOutgoingAudio(participant.id, updatedParticipant.recognizeStream, finalDn),
                this.externalApiSvc.postAudioStream(finalDn, participant.id, outputStream.readable, updatedParticipant.streamCancelationToken),
            ];
            return Promise.all(audioStreamingTasks).catch((err) => {
                const errorMessage = (err === null || err === void 0 ? void 0 : err.message) || String(err);
                console.error(chalk.red('❌ Error en streams de audio:'), errorMessage);
                this.gracefulShutdownStream(participant.id, finalDn);
            });
        }
        catch (error) {
            const errorMessage = (error === null || error === void 0 ? void 0 : error.message) || String(error);
            console.error(chalk.red('❌ Error handling AI streams:'), errorMessage);
            this.gracefulShutdownStream(participantId, targetDn);
        }
    }
    async handleParticipantPromptStream(participantId, participantDn) {
        if (!this.config) {
            return;
        }
        const targetDn = participantDn || this.sourceDn;
        if (!targetDn) {
            return;
        }
        const participant = this.getParticipantOfDnById(targetDn, participantId);
        if (!participant || !participant.id || participant.stream !== undefined) {
            return;
        }
        try {
            const outputStream = new web_1.TransformStream();
            const outputWriter = outputStream.writable.getWriter();
            const updated = this.updateParticipant(participant.id, {
                stream: outputWriter,
                streamCancelationToken: new utils_1.CancelationToken(),
            }, `/callcontrol/${targetDn}/participants/${participant.id}`);
            if (!updated) {
                return;
            }
            const postAudio = this.externalApiSvc.postAudioStream(targetDn, participant.id, outputStream.readable, updated.streamCancelationToken);
            const getAudio = this.externalApiSvc
                .getAudioStream(targetDn, participant.id)
                .then((response) => {
                response.data.on('close', () => {
                    this.gracefulShutdownStream(participant.id, targetDn);
                });
            });
            this.startStreamFromFile('output.wav', participant.id, targetDn);
            return Promise.all([getAudio, postAudio]).catch(() => {
                this.gracefulShutdownStream(participant.id, targetDn);
            });
        }
        catch (_a) {
            this.gracefulShutdownStream(participant.id, targetDn);
        }
    }
    startStreamFromFile(wavPath, participantId, participantDn, needRefresh = false, isLoop = false) {
        var _a;
        const targetDn = participantDn || this.sourceDn;
        if (!targetDn) {
            return;
        }
        const participant = this.getParticipantOfDnById(targetDn, participantId);
        if (!participant)
            return;
        if (participant.stream !== undefined) {
            let participantUpd = participant;
            if (needRefresh || !participant.flushChunksToken) {
                (_a = participant.flushChunksToken) === null || _a === void 0 ? void 0 : _a.emit('cancel');
                participantUpd = this.updateParticipant(participant.id, {
                    flushChunksToken: new utils_1.CancelationToken(),
                }, `/callcontrol/${targetDn}/participants/${participant.id}`);
            }
            const readable = fs.createReadStream(path.resolve(__dirname, '../../../', 'public', wavPath));
            const chunks = [];
            readable.on('data', (chunk) => {
                chunks.push(chunk);
            });
            readable.on('end', async () => {
                try {
                    if (isLoop) {
                        while (true) {
                            await (0, utils_1.writeSlicedAudioStream)(Buffer.concat(chunks), participantUpd.stream, participantUpd.flushChunksToken);
                        }
                    }
                    else {
                        await (0, utils_1.writeSlicedAudioStream)(Buffer.concat(chunks), participantUpd.stream, participantUpd.flushChunksToken);
                    }
                }
                catch (_a) {
                    // ignore interruptions
                }
            });
        }
    }
    /**
     * Stop writing to writeable stream and Shutdown all streams for participant
     * @param participantId
     */
    gracefulShutdownStream(participantId, participantDn) {
        var _a, _b;
        const targetDn = participantDn || this.sourceDn;
        if (!targetDn) {
            console.warn(chalk.yellow('⚠️  Source DN no configurado, no se puede cerrar stream'));
            return Promise.resolve();
        }
        const participant = this.getParticipantOfDnById(targetDn, participantId);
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
                    }, `/callcontrol/${targetDn}/participants/${participant.id}`);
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
                this.startStreamFromFile('USProgresstone.wav', participant.id, this.sourceDn, true, true);
                await this.externalApiSvc.controlParticipant(this.sourceDn, participant.id, constants_1.PARTICIPANT_CONTROL_ROUTE_TO, redirectionNumber);
                // SUCCESS
                this.gracefulShutdownStream(participant.id, this.sourceDn);
                await this.externalApiSvc.controlParticipant(this.sourceDn, participant.id, constants_1.PARTICIPANT_CONTROL_DROP);
            }
            catch (_c) {
                (_b = participant.flushChunksToken) === null || _b === void 0 ? void 0 : _b.emit('cancel');
                this.startStreamFromFile('output.wav', participant.id, this.sourceDn, true);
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
exports.AlfaAIService = AlfaAIService;
exports.AlfaAIService = AlfaAIService = tslib_1.__decorate([
    (0, tsyringe_1.injectable)(),
    (0, tsyringe_1.singleton)(),
    tslib_1.__param(0, (0, tsyringe_1.inject)(ExternalApi_service_1.ExternalApiService)),
    tslib_1.__param(1, (0, tsyringe_1.inject)(AlfaAIIntegration_service_1.AlfaAIIntegrationService)),
    tslib_1.__metadata("design:paramtypes", [ExternalApi_service_1.ExternalApiService,
        AlfaAIIntegration_service_1.AlfaAIIntegrationService])
], AlfaAIService);
//# sourceMappingURL=AlfaAIService.service.js.map