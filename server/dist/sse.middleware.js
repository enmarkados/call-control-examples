"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = sseMiddleware;
const DialerApp_service_1 = require("./services/DialerAppExample/DialerApp.service");
const tsyringe_1 = require("tsyringe");
const utils_1 = require("./utils");
async function sseMiddleware(ctx, next) {
    const dialerApp = tsyringe_1.container.resolve(DialerApp_service_1.DialerAppService);
    if (ctx.path !== '/sse') {
        return await next();
    }
    ctx.request.socket.setTimeout(0);
    ctx.req.socket.setNoDelay(true);
    ctx.req.socket.setKeepAlive(true);
    ctx.set({
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
    });
    const stream = new utils_1.SSEStream();
    ctx.status = 200;
    ctx.body = stream;
    dialerApp.sseEventEmitter.on('data', (data) => {
        stream.write(data);
    });
}
//# sourceMappingURL=sse.middleware.js.map