"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SSEStream = exports.CancelationToken = exports.Stopwatch = exports.Queue = void 0;
exports.readChunks = readChunks;
exports.determineOperation = determineOperation;
exports.fullInfoToObject = fullInfoToObject;
exports.devicesToMap = devicesToMap;
exports.participantsToMap = participantsToMap;
exports.get = get;
exports.set = set;
exports.writeSlicedAudioStream = writeSlicedAudioStream;
exports.getParticipantUpdatePath = getParticipantUpdatePath;
exports.useWebsocketListeners = useWebsocketListeners;
/* tslint:disable:max-classes-per-file */
const stream_1 = require("stream");
const chalk = require("chalk");
function readChunks(reader) {
    return {
        async *[Symbol.asyncIterator]() {
            let readResult = await reader.read();
            while (!readResult.done) {
                yield readResult.value;
                readResult = await reader.read();
            }
        },
    };
}
function determineOperation(entity) {
    const path = entity.split('/');
    const id = path[path.length - 1];
    const entityType = path[path.length - 2];
    const dn = path[path.length - 3];
    return { type: entityType, id, dn };
}
class Queue {
    constructor() {
        this.items = new List();
    }
    enqueue(value) {
        this.items.insertEnd(value);
    }
    dequeue() {
        return this.items.removeBegin();
    }
    isEmpty() {
        return this.items.head === null;
    }
    clear() {
        this.items.clear();
    }
}
exports.Queue = Queue;
class ListNode {
    constructor(value, prev, next) {
        this.value = value;
        this.prev = prev;
        this.next = next;
    }
}
class List {
    constructor() {
        this.head = null;
        this.tail = null;
    }
    insertBegin(value) {
        if (this.head === null) {
            const node = new ListNode(value, null, null);
            this.head = node;
            this.tail = node;
        }
        else {
            const node = new ListNode(value, null, this.head);
            this.head.prev = node;
            this.head = node;
        }
    }
    insertEnd(value) {
        if (this.tail === null) {
            const node = new ListNode(value, null, null);
            this.head = node;
            this.tail = node;
        }
        else {
            const node = new ListNode(value, this.tail, null);
            this.tail.next = node;
            this.tail = node;
        }
    }
    removeBegin() {
        if (this.head === null) {
            return undefined;
        }
        const result = this.head.value;
        if (this.head === this.tail) {
            this.head = null;
            this.tail = null;
        }
        else {
            this.head = this.head.next;
            this.head.prev = null;
        }
        return result;
    }
    removeEnd() {
        if (this.tail === null) {
            return undefined;
        }
        if (this.tail === this.head) {
            this.head = null;
            this.tail = null;
        }
        else {
            this.tail = this.tail.prev;
            this.tail.next = null;
        }
    }
    clear() {
        this.head = null;
        this.tail = null;
    }
    [Symbol.iterator]() {
        let currentNode = this.head;
        return {
            next() {
                if (!currentNode)
                    return { value: undefined, done: true };
                const returnValue = {
                    value: currentNode.value,
                    done: false,
                };
                currentNode = currentNode.next;
                return returnValue;
            },
        };
    }
}
function fullInfoToObject(fullInfo) {
    const fInfo = {
        callcontrol: new Map(),
    };
    fullInfo.forEach((info) => {
        var _a, _b;
        fInfo.callcontrol.set(info.dn, {
            dn: info.dn,
            type: info.type,
            devices: devicesToMap((_a = info.devices) !== null && _a !== void 0 ? _a : []),
            participants: participantsToMap((_b = info.participants) !== null && _b !== void 0 ? _b : []),
        });
    });
    return fInfo;
}
function devicesToMap(device) {
    return new Map(device.map((dev) => [dev.device_id, dev]));
}
function participantsToMap(participants) {
    return new Map(participants.map((part) => [part.id.toString(), part]));
}
/**
 * Recursively reads FullInfo Object using URL
 * eg. when hook returns following URL: /callcontrol/999/participant/55
 * it will return fullInfo.callcontrol.get(999).participants.get(55)
 * @param objectParam
 * @param pathParam
 * @param defaultValue
 */
function get(objectParam, pathParam, defaultValue) {
    const levels = pathParam.split('/').filter((val) => !!val);
    function recursivelyReadObject(obj, levels, currIdx) {
        const val = obj instanceof Map
            ? obj === null || obj === void 0 ? void 0 : obj.get(levels[currIdx])
            : obj === null || obj === void 0 ? void 0 : obj[levels[currIdx]];
        if (currIdx === levels.length - 1) {
            return val !== undefined ? val : defaultValue;
        }
        else {
            if (val !== undefined && val !== null) {
                return recursivelyReadObject(val, levels, currIdx + 1);
            }
            else {
                return defaultValue;
            }
        }
    }
    return recursivelyReadObject(objectParam, levels, 0);
}
/**
 * Makes incremental update of FullInfo Object using URL
 * @param objectParam
 * @param pathParam
 * @param val
 */
function set(objectParam, pathParam, val) {
    const levels = pathParam.split('/').filter((val) => !!val);
    const updatingLevel = levels.pop();
    const property = get(objectParam, levels.join('/'));
    if (property) {
        if (property instanceof Map) {
            if (val !== undefined && val !== null) {
                property.set(String(updatingLevel), val);
                return val;
            }
            else {
                const deleting = property.get(String(updatingLevel));
                if (deleting) {
                    property.delete(String(updatingLevel));
                }
                return deleting;
            }
        }
        else {
            if (val !== undefined && val !== null) {
                property[String(updatingLevel)] = val;
                return val;
            }
            else {
                const deleting = property[String(updatingLevel)];
                if (deleting) {
                    delete property[String(updatingLevel)];
                }
                return deleting;
            }
        }
    }
}
class Stopwatch {
    constructor() {
        this.elapsedStart = null;
    }
    elapsedMs() {
        if (this.elapsedStart === null) {
            this.elapsedStart = Date.now();
        }
        return Date.now() - this.elapsedStart;
    }
}
exports.Stopwatch = Stopwatch;
class CancelationToken extends stream_1.EventEmitter {
}
exports.CancelationToken = CancelationToken;
function writeSlicedAudioStream(arr, outputWriter, cancelationToken) {
    return new Promise(async (res, rej) => {
        const delay = (time) => new Promise((res) => setTimeout(res, time));
        const stopwatch = new Stopwatch();
        let elapsed = stopwatch.elapsedMs();
        const size = arr.length;
        let providedMs = 0;
        let currentPosition = 0;
        let stop = false;
        cancelationToken.once('cancel', () => {
            stop = true;
        });
        try {
            if (providedMs < elapsed) {
                providedMs = elapsed;
            }
            while (size !== currentPosition) {
                if (stop) {
                    rej();
                    break;
                }
                elapsed = stopwatch.elapsedMs(); // TODO ЗАБЫЛИ
                while (providedMs - elapsed <= 500) {
                    const toSend = Math.min(size - currentPosition, 4096);
                    if (toSend === 0) {
                        console.warn('STREAM RESOLVED');
                        res();
                        break;
                    }
                    await outputWriter.write(arr.slice(currentPosition, currentPosition + toSend));
                    currentPosition += toSend;
                    providedMs += Math.floor((toSend + 15) / 16);
                    elapsed = stopwatch.elapsedMs();
                }
                if (size === currentPosition) {
                    res();
                }
                await delay(Math.max(0, (providedMs - elapsed) / 2));
            }
        }
        catch (_a) {
            rej();
        }
        finally {
            cancelationToken.off('cancel', () => { });
        }
    });
}
class SSEStream extends stream_1.Transform {
    constructor() {
        super({
            writableObjectMode: true,
        });
    }
    _transform(data, _encoding, done) {
        this.push(`data: ${JSON.stringify(data)}\n\n`);
        done();
    }
}
exports.SSEStream = SSEStream;
function getParticipantUpdatePath(participantId, dn) {
    return `/callcontrol/${dn}/participants/${participantId}`;
}
function useWebsocketListeners(ws, handlerCb, reconnectCb, restoreReconnectTries) {
    const decoder = new TextDecoder('utf-8');
    function heartbeat() {
        if (!ws)
            return;
        if (ws.readyState !== 1)
            return;
        ws.ping();
        setTimeout(heartbeat, 5000);
    }
    if (!ws)
        throw Error('ws now initialized');
    ws.on('error', (error) => {
        console.error(chalk.red('⛔ Websocket error'), error);
        reconnectCb();
    });
    ws.on('open', () => {
        console.log(chalk.green('⚡Websocket connected'));
        restoreReconnectTries();
        heartbeat();
        ws.on('close', (res, buffer) => {
            console.warn(chalk.yellow('🔕 Websocket closed'), res, decoder.decode(buffer));
            reconnectCb();
        });
        ws.on('message', (buffer) => {
            const message = decoder.decode(buffer);
            handlerCb(message);
        });
    });
}
//# sourceMappingURL=utils.js.map