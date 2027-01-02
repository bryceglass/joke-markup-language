import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

const host = "127.0.0.1";
const port = 8000;
const home = "/apps/annotator/";
const types = { html: "text/html", js: "text/javascript", css: "text/css", jml: "application/xml" };

// Only serve the preview's public files, never the entire checkout.
const assets = /^\/(?:apps\/annotator\/[\w-]+\.(?:html|js|css)|packages\/(?:parser|model)\/index\.js|proposals\/examples\/transcript-analysis\/[\w-]+\.jml)$/;

const server = createServer(async (request, response) => {
  const path = request.url.split("?")[0];
  if (path === "/" || path === "/apps/annotator") {
    response.writeHead(302, { Location: home }).end();
    return;
  }
  const file = path === home ? home + "index.html" : path;
  if (!assets.test(file)) {
    response.writeHead(404).end();
    return;
  }
  try {
    const data = await readFile(new URL(".." + file, import.meta.url));
    const mime = types[file.split(".").pop()];
    response.writeHead(200, { "Content-Type": mime + "; charset=utf-8", "Cache-Control": "no-store" });
    response.end(data);
  } catch (error) {
    response.writeHead(error.code === "ENOENT" ? 404 : 500).end();
  }
});

server.on("error", error => {
  console.error(error.code === "EADDRINUSE" ? "Port 8000 is busy. Stop the other server and retry." : error.message);
  process.exitCode = 1;
});
server.listen(port, host, () => console.log(`Transcript workbench at http://${host}:${port}${home}`));
