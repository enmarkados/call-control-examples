"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AiIntegrationService = void 0;
const tslib_1 = require("tslib");
const tsyringe_1 = require("tsyringe");
const text_to_speech_1 = require("@google-cloud/text-to-speech");
const speech_1 = require("@google-cloud/speech");
const vertexai_1 = require("@google-cloud/vertexai");
const chalk = require("chalk");
let AiIntegrationService = class AiIntegrationService {
    constructor() {
        this.clientTTS = new text_to_speech_1.default.TextToSpeechClient();
        this.clientSTT = new speech_1.default.SpeechClient();
        this.vertexAI = new vertexai_1.VertexAI({ project: process.env.PROJECT_ID });
    }
    createSpeech(input) {
        try {
            const request = {
                input: { text: input },
                // Select the language and SSML voice gender (optional)
                voice: { languageCode: 'en-US', ssmlGender: 'FEMALE' },
                // select the type of audio encoding
                audioConfig: { audioEncoding: 'LINEAR16', sampleRateHertz: 8000 },
            };
            return this.clientTTS.synthesizeSpeech(request);
        }
        catch (e) {
            console.error(chalk.red('🚨 Google Text to Speech API req error', e));
            //throw new Error('Google Text to Speech API req error')
        }
    }
    createRecognizeStream() {
        const encoding = 'LINEAR16';
        const sampleRateHertz = 8000;
        const languageCode = 'en-US';
        const request = {
            config: {
                encoding: encoding,
                sampleRateHertz: sampleRateHertz,
                languageCode: languageCode,
                model: 'phone_call',
                useEnhanced: true,
            },
            interimResults: true,
        };
        return this.clientSTT.streamingRecognize(request, {});
    }
    createChatCompletion() {
        const generativeModel = this.vertexAI.getGenerativeModel({
            model: 'gemini-2.0-flash-001',
        });
        return generativeModel.startChat();
    }
};
exports.AiIntegrationService = AiIntegrationService;
exports.AiIntegrationService = AiIntegrationService = tslib_1.__decorate([
    (0, tsyringe_1.injectable)(),
    (0, tsyringe_1.singleton)()
], AiIntegrationService);
//# sourceMappingURL=AiIntegration.service.js.map