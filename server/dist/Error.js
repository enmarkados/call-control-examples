"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.InternalServerError = exports.NotFound = exports.BadRequest = exports.AppError = void 0;
const constants_1 = require("./constants");
class AppError extends Error {
    constructor(name, msg, code) {
        super();
        this.name = name;
        this.message = msg;
        this.errorCode = code;
    }
}
exports.AppError = AppError;
class BadRequest extends AppError {
    constructor(msg) {
        super(constants_1.BAD_REQUEST, msg, 400);
    }
}
exports.BadRequest = BadRequest;
class NotFound extends AppError {
    constructor(msg) {
        super(constants_1.NOT_FOUND, msg, 404);
    }
}
exports.NotFound = NotFound;
class InternalServerError extends AppError {
    constructor(msg) {
        super(constants_1.INTERNAL_SERVER_ERROR, msg, 500);
    }
}
exports.InternalServerError = InternalServerError;
//# sourceMappingURL=Error.js.map