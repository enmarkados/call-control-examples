import { injectable, singleton } from 'tsyringe';
import { createClient, LiveTranscriptionEvents } from '@deepgram/sdk';
import OpenAI from 'openai';
import chalk = require('chalk');
import { EventEmitter } from 'stream';

@injectable()
@singleton()
export class AlfaAIIntegrationService {
    private deepgramClient: ReturnType<typeof createClient> | null = null;
    private openaiClient: OpenAI | null = null;

    private getDeepgramClient() {
        if (!this.deepgramClient) {
            const apiKey = process.env.DEEPGRAM_API_KEY;
            if (!apiKey) {
                throw new Error('DEEPGRAM_API_KEY environment variable is not set');
            }
            this.deepgramClient = createClient(apiKey);
        }
        return this.deepgramClient;
    }

    private getOpenAIClient() {
        if (!this.openaiClient) {
            const apiKey = process.env.OPENAI_API_KEY;
            if (!apiKey) {
                throw new Error('OPENAI_API_KEY environment variable is not set');
            }
            this.openaiClient = new OpenAI({
                apiKey: apiKey,
            });
        }
        return this.openaiClient;
    }

    public async createSpeech(input: string): Promise<Buffer> {
        try {
            const client = this.getDeepgramClient();
            const response = await client.speak.request(
                {
                    text: input,
                },
                {
                    model: 'nova-2',
                    voice: 'nestor',
                }
            );

            const stream = await response.getStream();
            if (!stream) {
                throw new Error('No stream returned from Deepgram TTS');
            }

            const reader = stream.getReader();
            const chunks: Buffer[] = [];

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                if (value) {
                    chunks.push(Buffer.from(value));
                }
            }

            return Buffer.concat(chunks);
        } catch (e) {
            console.error(chalk.red('🚨 Deepgram Text to Speech API req error', e));
            throw new Error('Deepgram Text to Speech API req error');
        }
    }

    public createRecognizeStream() {
        const client = this.getDeepgramClient();
        const connection = client.listen.live({
            model: 'nova-3',
            language: 'es',
            smart_format: true,
            interim_results: true,
            endpointing: 300,
            utterance_end_ms: 1000,
            encoding: 'linear16',
            sample_rate: 8000,
            channels: 1,
        });

        // Wrapper para compatibilidad con el código existente
        const streamWrapper = new EventEmitter() as any;

        connection.on(LiveTranscriptionEvents.Open, () => {
            console.log(chalk.green('✅ Deepgram connection opened (PCM16, 8kHz, mono)'));
        });

        connection.on(LiveTranscriptionEvents.Transcript, (data: any) => {
            const transcript = data.channel?.alternatives?.[0]?.transcript || '';
            const isFinal = data.is_final || false;

            // Solo emitir si hay transcripción (para evitar eventos vacíos)
            if (transcript || isFinal) {
                console.log(
                    chalk.magenta(
                        `[Deepgram ${isFinal ? 'FINAL' : 'partial'}] "${transcript}" (confidence: ${data.channel?.alternatives?.[0]?.confidence ?? 'n/a'
                        })`,
                    ),
                );

                streamWrapper.emit('data', {
                    results: [
                        {
                            alternatives: [{ transcript }],
                            isFinal,  // Asegurar que se use isFinal, no is_final
                        },
                    ],
                });
            }
        });

        connection.on(LiveTranscriptionEvents.Error, (error: any) => {
            console.error(chalk.red('❌ Deepgram error:'), error);
            streamWrapper.emit('error', error);
        });

        connection.on(LiveTranscriptionEvents.Metadata, (metadata: any) => {
            console.log(
                chalk.blue(
                    `ℹ️ Deepgram metadata -> request_id: ${metadata?.request_id ?? 'n/a'} | model: ${metadata?.model_info?.name ?? 'unknown'
                    } (${metadata?.model_info?.arch ?? 'arch n/a'})`,
                ),
            );
        });

        connection.on(LiveTranscriptionEvents.Close, () => {
            console.log(chalk.yellow('🔕 Deepgram connection closed'));
            streamWrapper.emit('close');
        });

        // Métodos necesarios para compatibilidad
        streamWrapper.write = (data: Buffer) => {
            console.log(chalk.gray(`🎧 Deepgram chunk enviado (${data.length} bytes)`));
            connection.send(data);
            return true;
        };

        streamWrapper.destroy = () => {
            connection.finish();
        };

        return streamWrapper;
    }

    public async createChatCompletion(userMessage: string): Promise<string> {
        try {
            const client = this.getOpenAIClient();
            const completion = await client.chat.completions.create({
                model: 'gpt-4.1-mini',
                messages: [
                    {
                        role: 'system',
                        content:
                            'Eres un asistente de voz amigable y profesional. Responde de manera concisa y natural, como si estuvieras hablando por teléfono.',
                    },
                    {
                        role: 'user',
                        content: userMessage,
                    },
                ],
                temperature: 0.7,
                max_tokens: 150,
            });

            const responseText = completion.choices[0]?.message?.content || '';
            return responseText.trim();
        } catch (e) {
            console.error(chalk.red('🚨 OpenAI API req error', e));
            throw new Error('OpenAI API req error');
        }
    }
}

