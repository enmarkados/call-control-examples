"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = initMainRouting;
const Router = require("@koa/router");
const tsyringe_1 = require("tsyringe");
const Error_1 = require("./Error");
function initMainRouting() {
    const router = new Router();
    const app = tsyringe_1.container.resolve('AppService');
    /**
     * Shared endpoints
     */
    router.post('/api/connect', async (ctx, next) => {
        const queryParam = ctx.query.appId;
        try {
            const intId = parseFloat(queryParam);
            await app.connectApplication(ctx.request.body, intId);
            ctx.res.statusCode = 202;
            ctx.body = {
                message: 'Accepted',
            };
            await next();
        }
        catch (err) {
            if (err instanceof Error_1.AppError) {
                ctx.status = err.errorCode;
                ctx.body = err;
            }
            else {
                ctx.status = 500;
                ctx.body = new Error_1.InternalServerError('Unknown Server Error');
            }
        }
    });
    router.post('/api/disconnect', async (ctx, next) => {
        const queryParam = ctx.query.appId;
        try {
            const intId = parseFloat(queryParam);
            await app.disconnectApplication(intId);
            ctx.res.statusCode = 202;
            ctx.body = {
                message: 'Accepted',
            };
            await next();
        }
        catch (err) {
            if (err instanceof Error_1.AppError) {
                ctx.status = err.errorCode;
                ctx.body = err;
            }
            else {
                ctx.status = 500;
                ctx.body = new Error_1.InternalServerError('Unknown Server Error');
            }
        }
    });
    router.get('/api/status', async (ctx, next) => {
        const queryParam = ctx.query.appId;
        try {
            const intId = parseFloat(queryParam);
            const status = app.getAppStatus(intId);
            ctx.res.statusCode = 200;
            ctx.body = status;
            await next();
        }
        catch (err) {
            console.error(err);
            if (err instanceof Error_1.AppError) {
                ctx.status = err.errorCode;
                ctx.body = err;
            }
            else {
                ctx.status = 500;
                ctx.body = new Error_1.InternalServerError('Unknown Server Error');
            }
        }
    });
    router.post('/api/dialing', async (ctx, next) => {
        const queryParam = ctx.query.appId;
        try {
            const intId = parseFloat(queryParam);
            app.startDialing(ctx.request.body, intId);
            ctx.res.statusCode = 204;
            ctx.body = {
                message: 'Accepted',
            };
            await next();
        }
        catch (err) {
            if (err instanceof Error_1.AppError) {
                ctx.status = err.errorCode;
                ctx.body = err;
            }
            else {
                ctx.status = 500;
                ctx.body = new Error_1.InternalServerError('Unknown Server Error');
            }
        }
    });
    router.post('/api/controlcall', async (ctx, next) => {
        const queryParam = ctx.query.appId;
        try {
            const intId = parseFloat(queryParam);
            const resp = await app.controlParticipant(ctx.request.body, intId);
            ctx.res.statusCode = 204;
            ctx.body = {
                data: resp === null || resp === void 0 ? void 0 : resp.data,
            };
            await next();
        }
        catch (err) {
            console.error(err);
            if (err instanceof Error_1.AppError) {
                ctx.status = err.errorCode;
                ctx.body = err;
            }
            else {
                ctx.status = 500;
                ctx.body = new Error_1.InternalServerError('Unknown Server Error');
            }
        }
    });
    /**
     * Endpoints for specific application
     */
    router.post('/api/setup/ivr', async (ctx, next) => {
        try {
            await app.loadIVRconfig(ctx.req);
            ctx.res.statusCode = 202;
            ctx.body = {
                message: 'Accepted',
            };
            await next();
        }
        catch (err) {
            if (err instanceof Error_1.AppError) {
                ctx.status = err.errorCode;
                ctx.body = err;
            }
            else {
                ctx.status = 500;
                ctx.body = new Error_1.InternalServerError('Unknown Server Error');
            }
        }
    });
    router.post('/api/dialer/setdevice', async (ctx, next) => {
        try {
            const id = app.setDialerActiveDevice(ctx.request.body);
            ctx.res.statusCode = 202;
            ctx.body = {
                activeDeviceId: id,
                message: 'Accepted',
            };
            await next();
        }
        catch (err) {
            if (err instanceof Error_1.AppError) {
                ctx.status = err.errorCode;
                ctx.body = err;
            }
            else {
                ctx.status = 500;
                ctx.body = new Error_1.InternalServerError('Unknown Server Error');
            }
        }
    });
    router.post('/api/setup/alfa-ai', async (ctx, next) => {
        try {
            await app.loadAlfaAIConfig(ctx.req);
            ctx.res.statusCode = 202;
            ctx.body = {
                message: 'Accepted',
            };
            await next();
        }
        catch (err) {
            if (err instanceof Error_1.AppError) {
                ctx.status = err.errorCode;
                ctx.body = err;
            }
            else {
                ctx.status = 500;
                ctx.body = new Error_1.InternalServerError('Unknown Server Error');
            }
        }
    });
    return router;
}
//# sourceMappingURL=main.routing.js.map