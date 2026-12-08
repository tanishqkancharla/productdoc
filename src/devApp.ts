import http from "node:http";
import net from "node:net";
import type { Duplex } from "node:stream";

/**
 * Passes a request through to the author's running dev app, such as `http://localhost:3000`, so a URL preview
 * shows from `serve`'s own address. The reader's browser never has to reach the app's port, which is what lets
 * it work behind a portal. Headers that forbid framing are dropped: only the viewer frames these pages.
 */
export function proxyToDevApp(
  origin: string,
  req: http.IncomingMessage,
  res: http.ServerResponse,
) {
  const target = new URL(origin);
  const upstream = http.request(
    {
      hostname: target.hostname.replace(/^\[|\]$/g, ""),
      port: target.port === "" ? 80 : Number(target.port),
      method: req.method,
      path: req.url,
      headers: appHeaders(req.headers, target),
    },
    (answer) => {
      const headers = { ...answer.headers };
      delete headers["x-frame-options"];
      const policy = headers["content-security-policy"];
      if (typeof policy === "string") {
        const kept = policy
          .split(";")
          .filter((part) => !/^\s*frame-ancestors\b/i.test(part))
          .join(";");
        if (kept.trim() === "") delete headers["content-security-policy"];
        else headers["content-security-policy"] = kept;
      }
      res.writeHead(answer.statusCode ?? 502, headers);
      answer.pipe(res);
    },
  );
  upstream.on("error", () => {
    if (res.headersSent) {
      res.destroy();
      return;
    }
    res.writeHead(502, {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": "script-src 'none'",
    });
    res.end(
      `<body style="font: 14px system-ui; color: #555; padding: 16px">Nothing at ${escapeHtml(`${target.host}${req.url ?? ""}`)}. Start your dev server, then reload this page.</body>`,
    );
  });
  req.pipe(upstream);
}

/** The app's WebSockets, such as its hot reload, ride the same address. */
export function proxyDevAppUpgrade(
  origin: string,
  req: http.IncomingMessage,
  socket: Duplex,
  head: Buffer,
) {
  const target = new URL(origin);
  const upstream = net.connect(
    target.port === "" ? 80 : Number(target.port),
    target.hostname.replace(/^\[|\]$/g, ""),
    () => {
      const headers = appHeaders(req.headers, target);
      const lines = [`${req.method ?? "GET"} ${req.url ?? "/"} HTTP/1.1`];
      for (const [name, value] of Object.entries(headers))
        for (const one of Array.isArray(value) ? value : [value])
          if (one !== undefined) lines.push(`${name}: ${one}`);
      upstream.write(`${lines.join("\r\n")}\r\n\r\n`);
      if (head.length > 0) upstream.write(head);
      upstream.pipe(socket);
      socket.pipe(upstream);
    },
  );
  upstream.on("error", () => socket.destroy());
  socket.on("error", () => upstream.destroy());
}

/** The browser's headers, addressed to the app as if it were opened directly, so its host and origin checks pass. */
function appHeaders(headers: http.IncomingHttpHeaders, target: URL) {
  return {
    ...headers,
    host: target.host,
    ...(headers.origin === undefined ? {} : { origin: target.origin }),
  };
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
