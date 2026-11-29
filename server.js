const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 3000;
const HOST = "0.0.0.0";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".exe": "application/octet-stream",
};

const PRIVATE_FILES = new Set(["server.js", "package.json", "package-lock.json", "railway.json"]);

const server = http.createServer((req, res) => {
  const reqPath = decodeURIComponent((req.url || "/").split("?")[0]);
  const safeRel = path.posix.normalize(reqPath.replace(/\\/g, "/")).replace(/^(\.\.\/)+|^\/+/, "");
  const candidate = path.join(__dirname, safeRel || "index.html");
  const isPrivate = PRIVATE_FILES.has(safeRel) || path.basename(safeRel).startsWith(".");

  let filePath = candidate;
  if (isPrivate || !filePath.startsWith(__dirname) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(__dirname, "index.html");
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";

  fs.stat(filePath, (err, stats) => {
    if (err) {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Internal Server Error");
      return;
    }

    const total = stats.size;
    const baseHeaders = {
      "Content-Type": contentType,
      "Accept-Ranges": "bytes",
    };
    if (ext === ".exe") {
      baseHeaders["Content-Disposition"] = `attachment; filename="${path.basename(filePath)}"`;
    }

    if (req.method === "HEAD") {
      res.writeHead(200, { ...baseHeaders, "Content-Length": total });
      res.end();
      return;
    }

    const range = req.headers.range;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!match) {
        res.writeHead(416, { "Content-Range": `bytes */${total}` });
        res.end();
        return;
      }
      const start = match[1] ? parseInt(match[1], 10) : 0;
      const end = match[2] ? Math.min(parseInt(match[2], 10), total - 1) : total - 1;
      if (start > end || start >= total) {
        res.writeHead(416, { "Content-Range": `bytes */${total}` });
        res.end();
        return;
      }

      res.writeHead(206, {
        ...baseHeaders,
        "Content-Range": `bytes ${start}-${end}/${total}`,
        "Content-Length": end - start + 1,
      });
      const stream = fs.createReadStream(filePath, { start, end });
      res.on("close", () => stream.destroy());
      stream.on("error", () => res.destroy());
      stream.pipe(res);
      return;
    }

    res.writeHead(200, { ...baseHeaders, "Content-Length": total });
    const stream = fs.createReadStream(filePath);
    res.on("close", () => stream.destroy());
    stream.on("error", () => {
      if (!res.headersSent) {
        res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Internal Server Error");
      } else {
        res.destroy();
      }
    });
    stream.pipe(res);
  });
});

server.listen(PORT, HOST, () => {
  console.log(`Server running at http://${HOST}:${PORT}`);
});
