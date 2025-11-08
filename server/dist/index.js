"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("./services/dependency-injection");
const koa_1 = require("koa");
const bodyparser_1 = require("@koa/bodyparser");
const cors = require("@koa/cors");
const main_routing_1 = require("./main.routing");
const sse_middleware_1 = require("./sse.middleware");
const dotenv = require("dotenv");
const chalk = require("chalk");
dotenv.config();
const app = new koa_1.default();
const port = process.env.SERVER_PORT;
const host = process.env.SERVER_HOST;
const mainRouter = (0, main_routing_1.default)();
app
    .use(cors())
    .use((0, bodyparser_1.bodyParser)())
    .use(mainRouter.allowedMethods())
    .use(mainRouter.routes())
    .use(sse_middleware_1.default);
const server = app.listen(Number(port), host, undefined, async () => {
    console.log(chalk.cyan('🐳 Server started! '), server.address());
});
//# sourceMappingURL=index.js.map