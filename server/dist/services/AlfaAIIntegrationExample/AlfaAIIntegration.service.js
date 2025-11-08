"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AlfaAIIntegrationService = void 0;
const tslib_1 = require("tslib");
const tsyringe_1 = require("tsyringe");
const sdk_1 = require("@deepgram/sdk");
const openai_1 = require("openai");
const chalk = require("chalk");
const stream_1 = require("stream");
let AlfaAIIntegrationService = class AlfaAIIntegrationService {
    constructor() {
        this.deepgramClient = null;
        this.openaiClient = null;
    }
    getDeepgramClient() {
        if (!this.deepgramClient) {
            const apiKey = process.env.DEEPGRAM_API_KEY;
            if (!apiKey) {
                throw new Error('DEEPGRAM_API_KEY environment variable is not set');
            }
            this.deepgramClient = (0, sdk_1.createClient)(apiKey);
        }
        return this.deepgramClient;
    }
    getOpenAIClient() {
        if (!this.openaiClient) {
            const apiKey = process.env.OPENAI_API_KEY;
            if (!apiKey) {
                throw new Error('OPENAI_API_KEY environment variable is not set');
            }
            this.openaiClient = new openai_1.default({
                apiKey: apiKey,
            });
        }
        return this.openaiClient;
    }
    async createSpeech(input) {
        try {
            const client = this.getDeepgramClient();
            const response = await client.speak.request({
                text: input,
            }, {
                model: 'nova-2',
                voice: 'nestor',
            });
            const stream = await response.getStream();
            if (!stream) {
                throw new Error('No stream returned from Deepgram TTS');
            }
            const reader = stream.getReader();
            const chunks = [];
            while (true) {
                const { done, value } = await reader.read();
                if (done)
                    break;
                if (value) {
                    chunks.push(Buffer.from(value));
                }
            }
            return Buffer.concat(chunks);
        }
        catch (e) {
            console.error(chalk.red('🚨 Deepgram Text to Speech API req error', e));
            throw new Error('Deepgram Text to Speech API req error');
        }
    }
    createRecognizeStream() {
        const client = this.getDeepgramClient();
        const connection = client.listen.live({
            model: 'nova-3',
            language: 'es',
            smart_format: true,
            interim_results: true,
            endpointing: 300,
            utterance_end_ms: 1000,
        });
        // Wrapper para compatibilidad con el código existente
        const streamWrapper = new stream_1.EventEmitter();
        connection.on(sdk_1.LiveTranscriptionEvents.Open, () => {
            console.log(chalk.green('✅ Deepgram connection opened'));
        });
        connection.on(sdk_1.LiveTranscriptionEvents.Transcript, (data) => {
            var _a, _b, _c;
            const transcript = ((_c = (_b = (_a = data.channel) === null || _a === void 0 ? void 0 : _a.alternatives) === null || _b === void 0 ? void 0 : _b[0]) === null || _c === void 0 ? void 0 : _c.transcript) || '';
            const isFinal = data.is_final || false;
            // Solo emitir si hay transcripción (para evitar eventos vacíos)
            if (transcript || isFinal) {
                streamWrapper.emit('data', {
                    results: [
                        {
                            alternatives: [{ transcript }],
                            isFinal, // Asegurar que se use isFinal, no is_final
                        },
                    ],
                });
            }
        });
        connection.on(sdk_1.LiveTranscriptionEvents.Error, (error) => {
            console.error(chalk.red('❌ Deepgram error:', error));
            streamWrapper.emit('error', error);
        });
        connection.on(sdk_1.LiveTranscriptionEvents.Close, () => {
            console.log(chalk.yellow('🔕 Deepgram connection closed'));
            streamWrapper.emit('close');
        });
        // Métodos necesarios para compatibilidad
        streamWrapper.write = (data) => {
            connection.send(data);
            return true;
        };
        streamWrapper.destroy = () => {
            connection.finish();
        };
        return streamWrapper;
    }
    async createChatCompletion(userMessage) {
        var _a, _b;
        try {
            const client = this.getOpenAIClient();
            const completion = await client.chat.completions.create({
                model: 'gpt-4.1-mini',
                messages: [
                    {
                        role: 'system',
                        content: 'Eres un asistente de voz amigable y profesional. Responde de manera concisa y natural, como si estuvieras hablando por teléfono.',
                    },
                    {
                        role: 'user',
                        content: userMessage,
                    },
                ],
                temperature: 0.7,
                max_tokens: 150,
            });
            const responseText = ((_b = (_a = completion.choices[0]) === null || _a === void 0 ? void 0 : _a.message) === null || _b === void 0 ? void 0 : _b.content) || '';
            return responseText.trim();
        }
        catch (e) {
            console.error(chalk.red('🚨 OpenAI API req error', e));
            throw new Error('OpenAI API req error');
        }
    }
};
exports.AlfaAIIntegrationService = AlfaAIIntegrationService;
exports.AlfaAIIntegrationService = AlfaAIIntegrationService = tslib_1.__decorate([
    (0, tsyringe_1.injectable)(),
    (0, tsyringe_1.singleton)()
], AlfaAIIntegrationService);
//# sourceMappingURL=AlfaAIIntegration.service.js.map