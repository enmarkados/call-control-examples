"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CacheService = void 0;
const tslib_1 = require("tslib");
const NodeCache = require("node-cache");
const tsyringe_1 = require("tsyringe");
const constants_1 = require("../constants");
const Error_1 = require("../Error");
/**
 * Responsible for storing data in cache, like access_token
 */
let CacheService = class CacheService {
    constructor() {
        this.cache = new NodeCache();
        this.TTL_ACCESS_TOKEN = 1800;
    }
    /**
     * Clear cache for particular application
     * @param appType
     */
    clearCache(appType) {
        const app = this.cache.get(appType);
        if (app === null || app === void 0 ? void 0 : app.appId) {
            this.cache.del(app.appId + '_token'); // remove token
        }
        this.cache.del(appType); // remove credentials
    }
    /**
     * set credentials for particular application
     * @param config
     * @param key
     */
    setAppCredentials(config, key) {
        this.cache.set(key, config);
    }
    /**
     * get base pbx url for particular application
     * @param appType
     * @returns
     */
    getAppBaseUrl(appType) {
        const appSett = this.cache.get(appType);
        if (!(appSett === null || appSett === void 0 ? void 0 : appSett.pbxBase)) {
            const appTypeName = constants_1.AppType[appType] || appType.toString();
            throw new Error_1.BadRequest(`BASE URL OF ${appTypeName} (${appType}) is not defined. Asegúrate de conectar la aplicación primero.`);
        }
        return appSett.pbxBase;
    }
    /**
     * get PBX access_token for particular application
     * @param appType
     * @returns
     */
    getAppAccessToken(appType) {
        const app = this.cache.get(appType);
        if (app === null || app === void 0 ? void 0 : app.appId) {
            const token = this.cache.get(app.appId + '_token');
            return token;
        }
    }
    /**
     * Set PBX access_token for particular application
     * @param appType
     * @param token
     */
    setAppAccessToken(appType, token) {
        const app = this.cache.get(appType);
        if (app === null || app === void 0 ? void 0 : app.appId) {
            this.cache.set(app.appId + '_token', 'Bearer ' + token, this.TTL_ACCESS_TOKEN);
        }
    }
    /**
     * get APPID of particuar application
     * @param appType
     * @returns
     */
    getAppId(appType) {
        const appSett = this.cache.get(appType);
        if (!(appSett === null || appSett === void 0 ? void 0 : appSett.appId)) {
            const appTypeName = constants_1.AppType[appType] || appType.toString();
            throw new Error_1.BadRequest(`APP_ID OF ${appTypeName} (${appType}) is not defined. Asegúrate de conectar la aplicación primero.`);
        }
        return appSett.appId;
    }
    /**
     * get APPSECRET for particular application
     * @param appType
     * @returns
     */
    getAppSecret(appType) {
        const appSett = this.cache.get(appType);
        if (!(appSett === null || appSett === void 0 ? void 0 : appSett.appSecret)) {
            const appTypeName = constants_1.AppType[appType] || appType.toString();
            throw new Error_1.BadRequest(`APP_SECRET OF ${appTypeName} (${appType}) is not defined. Asegúrate de conectar la aplicación primero.`);
        }
        return appSett.appSecret;
    }
};
exports.CacheService = CacheService;
exports.CacheService = CacheService = tslib_1.__decorate([
    (0, tsyringe_1.injectable)(),
    (0, tsyringe_1.singleton)()
], CacheService);
//# sourceMappingURL=Cache.service.js.map