// NOT FOR MERGE (web#464): the fake core is started by dev/zz-464/run.sh, with its clock moved, not by Playwright.
import base from "./playwright.config";
export default { ...base, use: { ...base.use, baseURL: "http://127.0.0.1:8964" }, webServer: undefined };
