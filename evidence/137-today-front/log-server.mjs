// Test tooling for web#137: takes the lines the events page sends and appends them to a file, with the time they came.
import http from "node:http";
import fs from "node:fs";
const out = process.argv[2];
http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    if (req.method === "POST") fs.appendFileSync(out, `${new Date().toISOString()}  ${body}\n`);
    res.writeHead(204, { "access-control-allow-origin": "*" });
    res.end();
  });
}).listen(8840, "127.0.0.1");
