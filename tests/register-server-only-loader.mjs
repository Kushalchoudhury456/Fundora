import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const moduleApi = require("node:module");
const originalLoad = moduleApi._load;

moduleApi._load = function (request, parent, isMain) {
  if (request === "server-only") {
    return {};
  }

  return originalLoad.call(this, request, parent, isMain);
};
