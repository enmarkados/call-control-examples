import {
  AppStatus,
  CallControl,
  CallControlParticipantAction,
  ExtendedParticipant,
  ConnectAppRequest,
  DNDevice,
  DialingSetup,
  DnInfoModel,
  EventType,
  TCustomIVRConfig,
  WSEvent,
  TFailedCall,
  StreamMode,
} from '../../types';
import { inject, injectable, singleton } from 'tsyringe';
import * as fs from 'fs';
import * as path from 'path';
import {
  CancelationToken,
  Queue,
  determineOperation,
  fullInfoToObject,
  getParticipantUpdatePath,
  set,
  useWebsocketListeners,
  writeSlicedAudioStream,
} from '../../utils';
import { TransformStream } from 'stream/web';
import {
  AppType,
  CAMPAIGN_SOURCE_BUSY,
  NO_SOURCE_OR_DISCONNECTED,
  PARTICIPANT_CONTROL_DROP,
  PARTICIPANT_CONTROL_ROUTE_TO,
  PARTICIPANT_STATUS_CONNECTED,
  PARTICIPANT_TYPE_UPDATE,
  UNKNOWN_CALL_ERROR,
  WS_CLOSE_REASON_TERMINATE,
} from '../../constants';
import axios from 'axios';
import { ExternalApiService } from '../ExternalApi.service';
import { AlfaAIIntegrationService } from '../AlfaAIIntegrationExample/AlfaAIIntegration.service';
import { BadRequest, InternalServerError } from '../../Error';
import { WebSocket } from 'ws';
import * as chalk from 'chalk';

@injectable()
@singleton()
export class AlfaAIService {
  private fullInfo?: CallControl;
  private sourceDn: string | null = null;

  private config: TCustomIVRConfig | null = null;
  public callQueue = new Queue<string>();

  public incomingCallsParticipants: Map<number, ExtendedParticipant> = new Map();
  public failedCalls: TFailedCall[] = [];

  constructor(
    @inject(ExternalApiService) private externalApiSvc: ExternalApiService,
    @inject(AlfaAIIntegrationService) private aiSvc: AlfaAIIntegrationService,
  ) { }

  /**
   *  App Connect to pbx method
   * @param connectConfig
   */
  public async connect(connectConfig: ConnectAppRequest, appType: AppType) {
    try {
      if (
        connectConfig.appId === undefined ||
        connectConfig.appSecret === undefined ||
        connectConfig.pbxBase === undefined ||
        appType !== AppType.AlfaAI
      ) {
        throw new BadRequest('App Connection configuration is broken');
      }
      await this.externalApiSvc.setup(connectConfig, appType);
      if (!this.externalApiSvc.wsClient)
        throw new BadRequest('Websocket client is not initialized');

      useWebsocketListeners(
        this.externalApiSvc.wsClient,
        this.wsEventHandler,
        this.onReconnectWs,
        this.externalApiSvc.restoreTries,
      );

      const fullInfo = await this.externalApiSvc.getFullInfo();
      this.fullInfo = fullInfoToObject(fullInfo.data);

      // Log todos los DNs disponibles para debugging
      console.log(chalk.cyan('📋 DNs disponibles:'));
      Array.from(this.fullInfo.callcontrol.values()).forEach((dnInfo) => {
        console.log(chalk.cyan(`   DN: ${dnInfo.dn}, Tipo: ${dnInfo.type}`));
      });

      // Priorizar DN apitest (donde llegan las llamadas ahora)
      // Luego buscar 8001, luego otros Wroutepoint/Extension
      let thesource: DnInfoModel | undefined = Array.from(
        this.fullInfo.callcontrol.values(),
      ).find((val) => val.dn === 'apitest' && val.type === 'Wroutepoint');

      // Si no encuentra apitest, buscar 8001 como alternativa
      if (!thesource) {
        thesource = Array.from(
          this.fullInfo.callcontrol.values(),
        ).find((val) => val.dn === '8001');
      }

      // Si no encuentra ninguno específico, buscar cualquier Wroutepoint
      if (!thesource) {
        thesource = Array.from(
          this.fullInfo.callcontrol.values(),
        ).find((val) => val.type === 'Wroutepoint');
      }

      // Si aún no encuentra, buscar Extension
      if (!thesource) {
        thesource = Array.from(
          this.fullInfo.callcontrol.values(),
        ).find((val) => val.type === 'Extension');
      }

      if (!thesource) {
        console.error(chalk.red('❌ No se encontró ningún DN válido. DNs disponibles:'));
        Array.from(this.fullInfo.callcontrol.values()).forEach((dnInfo) => {
          console.error(chalk.red(`   - ${dnInfo.dn} (${dnInfo.type})`));
        });
        throw new BadRequest(
          'Application bound to the wrong dn, dn is not found or application hook is invalid. Buscando DN apitest, 8001, Wroutepoint o Extension',
        );
      }

      this.sourceDn = thesource.dn ?? null;
      if (!this.sourceDn) {
        throw new BadRequest('Source DN is missing');
      }

      console.log(chalk.green(`✅ DN seleccionado: ${this.sourceDn} (Tipo: ${thesource.type})`));
      this.externalApiSvc.connected = true;
    } catch (e) {
      this.externalApiSvc.disconnect();
      throw e;
    }
  }

  private onReconnectWs = () => {
    this.externalApiSvc
      .reconnectWs()
      .then((ws) => {
        useWebsocketListeners(
          ws,
          this.wsEventHandler,
          this.onReconnectWs,
          this.externalApiSvc.restoreTries,
        );
      })
      .catch((reason) => {
        if (reason === WS_CLOSE_REASON_TERMINATE) {
          this.disconnect();
        }
      });
  };

  /**
   * Disconnect application
   */
  async disconnect() {
    for (const part of this.getParticipantsOfDn(this.sourceDn!)?.values() ?? []) {
      if (part.streamCancelationToken) {
        await this.gracefulShutdownStream(part.id!, this.sourceDn ?? undefined);
      }
    }
    this.externalApiSvc.disconnect();
    this.config = null;
    this.sourceDn = null;
    this.fullInfo?.callcontrol.clear();
    this.failedCalls = [];
    this.callQueue.clear();
    this.externalApiSvc.wsClient?.terminate();
  }
  /**
   * App status
   * @returns
   */
  public status(): AppStatus {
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
    const allParticipants = new Map<number, ExtendedParticipant>();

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
      keymap: this.config?.keyCommands,
      callQueue,
      wavSource: this.config?.wavSource,
      failedCalls: this.failedCalls,
      currentParticipants: Array.from(allParticipants.values()).map((participant) => ({
        ...participant,
        streamCancelationToken: undefined,
        flushChunksToken: undefined,
        recognizeStream: undefined,
        dtmfHandlingInProcess: undefined,
        stream: undefined,
      })),
      wsConnected: this.externalApiSvc.wsClient?.readyState !== WebSocket.CLOSED,
      aiModeOn: this.config?.aiModeOn,
      aiStreamMode: this.config?.aiStreamMode,
    };
  }
  /**
   * Ivr config update
   * prompt, dtmf values
   * @param config
   */
  public setup(config: Record<string, unknown>) {
    this.config = {
      ...config,
      aiStreamMode: Number(config.aiStreamMode),
    } as TCustomIVRConfig;
  }
  /**
   * event handler for incoming webhooks from PBX
   * @param wsEvent
   * @returns
   */
  public wsEventHandler = (json: string) => {
    try {
      const wsEvent: WSEvent = JSON.parse(json);
      if (!this.externalApiSvc.connected || !wsEvent?.event?.entity) {
        return;
      }
      const { dn, id, type } = determineOperation(wsEvent.event.entity);

      // Log para debugging de eventos - verificar si el DN coincide
      const isTargetDn = dn === this.sourceDn || dn === '8001' || dn === 'apitest';
      if (isTargetDn) {
        console.log(chalk.cyan(`📞 Evento recibido: ${wsEvent.event.event_type} para DN: ${dn}, ID: ${id}, Tipo: ${type}`));
        console.log(chalk.cyan(`   Source DN configurado: ${this.sourceDn}`));
      }

      switch (wsEvent.event.event_type) {
        case EventType.Upset:
          {
            this.externalApiSvc
              .requestUpdatedEntityFromWebhookEvent(wsEvent)
              .then((res) => {
                const data = res.data;
                this.updateParticipant(parseFloat(id), data, wsEvent.event.entity);

                // Verificar si el DN coincide (apitest, 8001 o el sourceDn configurado)
                const shouldHandle = dn === this.sourceDn || dn === '8001' || dn === 'apitest';

                if (shouldHandle) {
                  if (type === PARTICIPANT_TYPE_UPDATE) {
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

                    if (participant.status === PARTICIPANT_STATUS_CONNECTED) {
                      console.log(chalk.green(`✅ Participante conectado: ID ${participant.id}, DN: ${dn}`));
                      if (this.config?.aiModeOn) {
                        console.log(chalk.cyan('🤖 Iniciando flujos de IA...'));
                        this.handleAIStreams(participant.id!, dn);
                      } else {
                        console.log(chalk.cyan('🎵 Iniciando flujo estándar de IVR...'));
                        this.handleParticipantPromptStream(participant.id!, dn);
                      }
                    } else if (isTargetDn) {
                      console.log(chalk.yellow(`⏳ Participante en estado: ${participant.status}, esperando conexión...`));
                    }
                  }
                }
              })
              .catch((err) => {
                if (axios.isAxiosError(err)) {
                  const status = err.response?.status;
                  const statusText = err.response?.statusText;
                  const url = err.config?.url;
                  const data = err.response?.data;

                  console.error(chalk.red(`❌ AXIOS ERROR:`));
                  console.error(chalk.red(`   Status: ${status} ${statusText}`));
                  console.error(chalk.red(`   URL: ${url}`));
                  if (data) {
                    console.error(chalk.red(`   Response: ${JSON.stringify(data, null, 2)}`));
                  }
                } else {
                  console.error(chalk.red('❌ Unknown error:', err));
                }
              });
          }
          break;
        case EventType.DTMFstring:
          {
            // Manejar DTMF para 8001 o sourceDn
            const shouldHandle = dn === '8001' || dn === this.sourceDn;
            if (shouldHandle) {
              if (type === PARTICIPANT_TYPE_UPDATE) {
                /**
                 * handle here recieved DTMF strings
                 */
                const participant = this.getParticipantOfDnById(dn, parseFloat(id));
                if (
                  this.externalApiSvc.connected &&
                  participant &&
                  typeof wsEvent.event?.attached_data?.dtmf_input === 'string' &&
                  !participant.dtmfHandlingInProcess
                ) {
                  this.handleDTMFInput(
                    participant.id!,
                    wsEvent.event.attached_data.dtmf_input,
                  ).catch((e) => console.error(chalk.red('🚨', e)));
                }
              }
            }
          }
          break;
        case EventType.Remove: {
          // Manejar remoción para 8001 o sourceDn
          const shouldHandle = dn === '8001' || dn === this.sourceDn;
          if (shouldHandle) {
            if (type === PARTICIPANT_TYPE_UPDATE) {
              /**
               * handle here removed participants
               */
              const idNumeric = parseFloat(id);
              if (idNumeric) {
                this.gracefulShutdownStream(idNumeric, dn).finally(() => {
                  set(this.fullInfo!, wsEvent.event.entity, undefined);
                  // Verificar participantes en todos los DNs relevantes
                  const sourceParticipants = this.getParticipantsOfDn(this.sourceDn);
                  const dn8001Participants = this.getParticipantsOfDn('8001');
                  const apitestParticipants = this.getParticipantsOfDn('apitest');
                  const totalParticipants = (sourceParticipants?.size || 0) +
                    (dn8001Participants?.size || 0) +
                    (apitestParticipants?.size || 0);
                  if (totalParticipants < 1) {
                    this.makeCallsToDst();
                  }
                });
              }
            }
          }
        }
      }
    } catch (err: unknown) {
      if (axios.isAxiosError(err)) {
        const status = err.response?.status;
        const statusText = err.response?.statusText;
        const url = err.config?.url;
        const data = err.response?.data;

        console.error(chalk.red(`❌ AXIOS ERROR:`));
        console.error(chalk.red(`   Status: ${status} ${statusText}`));
        console.error(chalk.red(`   URL: ${url}`));
        if (data) {
          console.error(chalk.red(`   Response: ${JSON.stringify(data, null, 2)}`));
        }
      } else {
        console.error(chalk.red('❌ Unknown error:', err));
      }
    }
  };

  private getParticipantOfDnById(dn: string, id: number) {
    return this.fullInfo?.callcontrol.get(dn)?.participants.get(String(id));
  }

  private getParticipantOfTheSourceDnById(id: number) {
    if (!this.sourceDn) return undefined;
    return this.getParticipantOfDnById(this.sourceDn, id);
  }

  private getParticipantsOfDn(dn?: string | null) {
    return dn ? this.fullInfo?.callcontrol.get(dn)?.participants : undefined;
  }

  private updateParticipant(
    participantId: number,
    newData: Partial<ExtendedParticipant>,
    whookEventEntity?: string,
  ): ExtendedParticipant | undefined {
    if (!this.fullInfo) throw Error('Full Info is missing');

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
    const exParticipant = this.getParticipantOfDnById(participantDn || this.sourceDn!, participantId);

    if (!exParticipant) {
      // Si no existe, crear usando el entity path
      if (whookEventEntity) {
        return set(this.fullInfo, whookEventEntity, newData);
      } else {
        // Fallback: usar el DN 8001 o sourceDn
        const targetDn = participantDn || this.sourceDn || '8001';
        return set<ExtendedParticipant>(
          this.fullInfo,
          getParticipantUpdatePath(participantId, targetDn),
          newData as ExtendedParticipant,
        );
      }
    } else {
      // Actualizar participante existente
      const targetDn = participantDn || this.sourceDn!;
      return set<ExtendedParticipant>(
        this.fullInfo,
        getParticipantUpdatePath(participantId, targetDn),
        {
          ...exParticipant,
          ...newData,
        },
      );
    }
  }

  private async processTranscription(chunk: any, participant: ExtendedParticipant) {
    if (!this.config) {
      return;
    }
    const transcription = chunk.results?.[0]?.alternatives?.[0]?.transcript || '';
    const isFinal = chunk.results?.[0]?.isFinal || false;

    if (transcription) {
      console.log(chalk.cyan(`📝 Transcripción ${isFinal ? 'FINAL' : 'parcial'}: "${transcription}"`));
    }

    if (isFinal && transcription) {
      if (this.config.aiStreamMode === StreamMode.AiChat) {
        await this.handleAiChatMode(participant, transcription);
      } else if (this.config.aiStreamMode === StreamMode.Echo) {
        await this.handleEchoMode(participant, transcription);
      }
    }
  }

  private async streamOutgoingAudio(participantId: number, recognizeStream: any, participantDn: string) {
    try {
      const response = await this.externalApiSvc.getAudioStream(participantDn, participantId);
      let chunks: Buffer[] = [];

      response.data.on('data', (chunk: Buffer) => {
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

      response.data.on('error', (error: any) => {
        console.error(chalk.red(`❌ Error en stream de audio para participante ${participantId}:`), error?.message || error);
      });
    } catch (err: any) {
      const errorMessage = err?.message || String(err);
      console.error(chalk.red('❌ Error al obtener stream de audio:'), errorMessage);
      if (recognizeStream && typeof recognizeStream.destroy === 'function') {
        recognizeStream.destroy();
      }
    }
  }

  private async handleAiChatMode(participant: ExtendedParticipant, transcription: string) {
    try {
      const responseText = await this.aiSvc.createChatCompletion(transcription);
      if (responseText && participant.flushChunksToken) {
        participant.flushChunksToken.emit('cancel');
        await new Promise((resolve) => setTimeout(resolve, 100));

        const audioBuffer = await this.aiSvc.createSpeech(responseText);
        await this.sendAudioToStream(audioBuffer, participant);
      }
    } catch (err) {
      console.error(chalk.red('❌ Error en modo IA:', err));
    }
  }

  private async handleEchoMode(participant: ExtendedParticipant, transcription: string) {
    try {
      const audioBuffer = await this.aiSvc.createSpeech(transcription);
      await this.sendAudioToStream(audioBuffer, participant);
    } catch (err) {
      console.error(chalk.red('❌ Error en modo Echo:', err));
    }
  }

  private async sendAudioToStream(audioBuffer: Buffer, participant: ExtendedParticipant) {
    if (audioBuffer && participant.flushChunksToken) {
      try {
        await writeSlicedAudioStream(
          audioBuffer,
          participant.stream!,
          participant.flushChunksToken,
        );
      } catch (err) {
        console.warn(chalk.yellow('🤚 Stream de audio interrumpido:', err));
      }
    }
  }

  private initializeStreams(participantId: number, participantDn?: string) {
    const outputStream = new TransformStream<Uint8Array, Uint8Array>();
    const outputWriter = outputStream.writable.getWriter();
    const recognizeStream = this.aiSvc.createRecognizeStream();

    const targetDn = participantDn || this.sourceDn || '8001';
    const updatedParticipant = this.updateParticipant(
      participantId,
      {
        stream: outputWriter,
        streamCancelationToken: new CancelationToken(),
        flushChunksToken: new CancelationToken(),
        recognizeStream,
      },
      `/callcontrol/${targetDn}/participants/${participantId}`,
    );

    if (!updatedParticipant) {
      return { updatedParticipant: undefined, outputStream: undefined, participantDn: targetDn };
    }

    recognizeStream.on('error', (error: any) => {
      console.error(chalk.red('❌ Deepgram Speech API Stream Error:'), error);
      recognizeStream.destroy();
    });

    recognizeStream.on('data', async (chunk: any) => {
      await this.processTranscription(chunk, updatedParticipant);
    });

    return { updatedParticipant, outputStream, participantDn: targetDn };
  }

  public handleAIStreams(participantId: number, participantDn?: string) {
    if (!this.config) {
      return;
    }

    const targetDn = participantDn || this.sourceDn || '8001';
    const participant = this.getParticipantOfDnById(targetDn, participantId);
    if (!participant || !participant.id || participant.stream !== undefined) {
      return;
    }

    if (participant.status !== PARTICIPANT_STATUS_CONNECTED) {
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
        this.externalApiSvc.postAudioStream(
          finalDn,
          participant.id,
          outputStream.readable as unknown as ReadableStream<unknown>,
          updatedParticipant.streamCancelationToken!,
        ),
      ];

      return Promise.all(audioStreamingTasks).catch((err: any) => {
        const errorMessage = err?.message || String(err);
        console.error(chalk.red('❌ Error en streams de audio:'), errorMessage);
        this.gracefulShutdownStream(participant.id!, finalDn);
      });
    } catch (error: any) {
      const errorMessage = error?.message || String(error);
      console.error(chalk.red('❌ Error handling AI streams:'), errorMessage);
      this.gracefulShutdownStream(participantId, targetDn);
    }
  }

  private async handleParticipantPromptStream(participantId: number, participantDn?: string) {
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
      const outputStream = new TransformStream<Uint8Array, Uint8Array>();
      const outputWriter = outputStream.writable.getWriter();

      const updated = this.updateParticipant(
        participant.id,
        {
          stream: outputWriter,
          streamCancelationToken: new CancelationToken(),
        },
        `/callcontrol/${targetDn}/participants/${participant.id}`,
      );

      if (!updated) {
        return;
      }

      const postAudio = this.externalApiSvc.postAudioStream(
        targetDn,
        participant.id,
        outputStream.readable as unknown as ReadableStream<unknown>,
        updated.streamCancelationToken!,
      );
      const getAudio = this.externalApiSvc
        .getAudioStream(targetDn, participant.id)
        .then((response) => {
          response.data.on('close', () => {
            this.gracefulShutdownStream(participant.id!, targetDn);
          });
        });

      this.startStreamFromFile('output.wav', participant.id!, targetDn);
      return Promise.all([getAudio, postAudio]).catch(() => {
        this.gracefulShutdownStream(participant.id!, targetDn);
      });
    } catch {
      this.gracefulShutdownStream(participant.id!, targetDn);
    }
  }

  private startStreamFromFile(
    wavPath: string,
    participantId: number,
    participantDn?: string,
    needRefresh = false,
    isLoop = false,
  ) {
    const targetDn = participantDn || this.sourceDn;
    if (!targetDn) {
      return;
    }

    const participant = this.getParticipantOfDnById(targetDn, participantId);
    if (!participant) return;

    if (participant.stream !== undefined) {
      let participantUpd = participant;

      if (needRefresh || !participant.flushChunksToken) {
        participant.flushChunksToken?.emit('cancel');
        participantUpd = this.updateParticipant(
          participant.id!,
          {
            flushChunksToken: new CancelationToken(),
          },
          `/callcontrol/${targetDn}/participants/${participant.id}`,
        )!;
      }

      const absolutePath = path.resolve(__dirname, '../../../', 'public', wavPath);

      if (!fs.existsSync(absolutePath)) {
        console.warn(
          chalk.yellow(
            `⚠️  Archivo de audio no encontrado (${absolutePath}). Se omite la reproducción del prompt.`,
          ),
        );
        return;
      }

      const readable = fs.createReadStream(absolutePath);
      const chunks: Buffer[] = [];
      readable.on('data', (chunk: Buffer) => {
        chunks.push(chunk);
      });
      readable.on('end', async () => {
        try {
          if (isLoop) {
            while (true) {
              await writeSlicedAudioStream(
                Buffer.concat(chunks),
                participantUpd.stream!,
                participantUpd.flushChunksToken!,
              );
            }
          } else {
            await writeSlicedAudioStream(
              Buffer.concat(chunks),
              participantUpd.stream!,
              participantUpd.flushChunksToken!,
            );
          }
        } catch {
          // ignore interruptions
        }
      });

      readable.on('error', (err) => {
        console.error(chalk.red(`❌ Error leyendo ${absolutePath}:`), err);
      });
    }
  }

  /**
   * Stop writing to writeable stream and Shutdown all streams for participant
   * @param participantId
   */
  private gracefulShutdownStream(participantId: number, participantDn?: string) {
    const targetDn = participantDn || this.sourceDn;
    if (!targetDn) {
      console.warn(chalk.yellow('⚠️  Source DN no configurado, no se puede cerrar stream'));
      return Promise.resolve();
    }
    const participant = this.getParticipantOfDnById(targetDn, participantId);

    if (participant?.recognizeStream) {
      participant.recognizeStream.destroy();
    }
    if (participant?.streamCancelationToken || participant?.flushChunksToken) {
      participant.flushChunksToken?.emit('cancel'); // FLush chunk writer
      participant.streamCancelationToken?.emit('cancel'); // Cancel Request
      if (participant.stream) {
        return participant.stream
          .close()
          .catch((e) => console.error(chalk.red(e)))
          .finally(() => {
            this.updateParticipant(participant.id!, {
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
  public async handleDTMFInput(participantId: number, dtmfCode: string) {
    if (!this.config || !this.sourceDn) {
      throw new BadRequest(chalk.red('❌ Config is missing'));
    }
    const participant = this.getParticipantOfTheSourceDnById(participantId);
    if (!participant) return;

    const redirectionNumber = this.config?.keyCommands[parseFloat(dtmfCode)];
    if (redirectionNumber) {
      try {
        this.startStreamFromFile('USProgresstone.wav', participant.id!, this.sourceDn, true, true);
        await this.externalApiSvc.controlParticipant(
          this.sourceDn,
          participant.id!,
          PARTICIPANT_CONTROL_ROUTE_TO,
          redirectionNumber,
        );
        // SUCCESS
        this.gracefulShutdownStream(participant.id!, this.sourceDn);
        await this.externalApiSvc.controlParticipant(
          this.sourceDn,
          participant.id!,
          PARTICIPANT_CONTROL_DROP,
        );
      } catch {
        participant.flushChunksToken?.emit('cancel');
        this.startStreamFromFile('output.wav', participant.id!, this.sourceDn, true);
      }
    } else {
      throw new BadRequest('Redirection Number is not defined');
    }
  }
  /**
   *  start prepare queue and start makeCalls
   * @param dialingSetup
   */
  public startDialing(dialingSetup: DialingSetup) {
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
  public async makeCallsToDst() {
    if (!this.callQueue.isEmpty()) {
      if (this.callQueue.items.head !== null) {
        const destNumber = this.callQueue.dequeue();

        if (!this.sourceDn || !this.externalApiSvc.connected) {
          if (destNumber)
            this.failedCalls.push({
              callerId: destNumber,
              reason: NO_SOURCE_OR_DISCONNECTED,
            });
          return;
        }
        const participants = this.getParticipantsOfDn(this.sourceDn);
        if (participants && participants.size > 0) {
          if (destNumber)
            this.failedCalls.push({
              callerId: destNumber,
              reason: CAMPAIGN_SOURCE_BUSY,
            });
          return;
        }

        try {
          const source = this.fullInfo?.callcontrol.get(this.sourceDn);
          const device: DNDevice | undefined = source?.devices?.values().next().value;
          if (!device?.device_id) {
            throw new BadRequest('Devices not found');
          }
          const response = await this.externalApiSvc.makeCallFromDevice(
            this.sourceDn,
            encodeURIComponent(device.device_id),
            destNumber!,
          );
          if (!response.data.result?.id) {
            this.failedCalls.push({
              callerId: destNumber!,
              reason: response?.data?.reasontext || UNKNOWN_CALL_ERROR,
            });
          }
        } catch (error: unknown) {
          if (axios.isAxiosError(error)) {
            this.failedCalls.push({
              callerId: destNumber!,
              reason: error.response?.data.reasontext || UNKNOWN_CALL_ERROR,
            });
          } else {
            this.failedCalls.push({
              callerId: destNumber!,
              reason: UNKNOWN_CALL_ERROR,
            });
          }
        }
      }
    } else {
      // queue is empty
    }
  }
  /**
   * drop call
   * @param participantId
   * @returns
   */
  public controlParticipant(
    participantId: number,
    action: CallControlParticipantAction,
    destination?: string,
  ) {
    if (!this.sourceDn) {
      throw new InternalServerError('Source Dn is not defined or application is not connected');
    }
    const participant = this.getParticipantOfDnById(this.sourceDn, participantId);

    if (!participant) {
      return;
    }
    return this.externalApiSvc.controlParticipant(
      this.sourceDn,
      participant.id!,
      action,
      destination,
    );
  }
}

