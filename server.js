import http from "node:http";
import fs from "node:fs";

loadDotEnv();

const port = Number(process.env.PORT || 8787);
const chatCompletionsUrl =
  process.env.AGENTROUTER_CHAT_COMPLETIONS_URL ||
  process.env.AGENTROUTER_URL ||
  "https://agentrouter.org/v1/chat/completions";
const messagesUrl =
  process.env.AGENTROUTER_MESSAGES_URL ||
  "https://agentrouter.org/v1/messages";
const forcedUserAgent = process.env.AGENTROUTER_USER_AGENT || "opencode/0.1.0";
const apiKey = process.env.AGENTROUTER_API_KEY;
const debugHeaders = process.env.DEBUG_HEADERS === "true";

const hopByHopHeaders = new Set([
  "connection",
  "content-encoding",
  "content-length",
  "host",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade"
]);

function loadDotEnv() {
  if (!fs.existsSync(".env")) {
    return;
  }

  const lines = fs.readFileSync(".env", "utf8").split(/\r?\n/);

  for (const line of lines) {
    const trimmedLine = line.trim();
    if (!trimmedLine || trimmedLine.startsWith("#")) {
      continue;
    }

    const equalsIndex = trimmedLine.indexOf("=");
    if (equalsIndex === -1) {
      continue;
    }

    const name = trimmedLine.slice(0, equalsIndex).trim();
    const value = trimmedLine.slice(equalsIndex + 1).trim().replace(/^["']|["']$/g, "");

    if (name && process.env[name] === undefined) {
      process.env[name] = value;
    }
  }
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];

    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => resolve(Buffer.concat(chunks)));
    request.on("error", reject);
  });
}

function buildForwardHeaders(incomingHeaders) {
  const headers = new Headers();

  for (const [name, value] of Object.entries(incomingHeaders)) {
    const lowerName = name.toLowerCase();
    if (hopByHopHeaders.has(lowerName) || value === undefined) {
      continue;
    }

    if (Array.isArray(value)) {
      headers.set(name, value.join(", "));
    } else {
      headers.set(name, value);
    }
  }

  headers.set("authorization", `Bearer ${apiKey}`);
  headers.set("accept-encoding", "identity");
  headers.set("content-type", incomingHeaders["content-type"] || "application/json");
  headers.set("user-agent", forcedUserAgent);

  return headers;
}

function serializeHeaders(headers) {
  return Object.fromEntries(headers.entries());
}

function sanitizeHeaders(headers) {
  const sanitizedHeaders = { ...headers };

  for (const name of Object.keys(sanitizedHeaders)) {
    if (name.toLowerCase() === "authorization") {
      sanitizedHeaders[name] = "[redacted]";
    }
  }

  return sanitizedHeaders;
}

function logHeaders(label, headers) {
  if (!debugHeaders) {
    return;
  }

  console.log(label);
  console.log(JSON.stringify(sanitizeHeaders(headers), null, 2));
}

function writeJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8"
  });
  response.end(JSON.stringify(payload, null, 2));
}

function copyResponseHeaders(upstreamResponse, response) {
  for (const [name, value] of upstreamResponse.headers) {
    if (!hopByHopHeaders.has(name.toLowerCase())) {
      response.setHeader(name, value);
    }
  }
}

async function proxyRequest(request, response, upstreamUrl) {
  if (request.method !== "POST") {
    writeJson(response, 405, { error: "Only POST is supported for this endpoint." });
    return;
  }

  if (!apiKey) {
    writeJson(response, 500, {
      error: "AGENTROUTER_API_KEY is not set. Add it to your environment before starting the proxy."
    });
    return;
  }

  const requestBody = await readBody(request);
  const forwardHeaders = buildForwardHeaders(request.headers);

  logHeaders("Incoming original headers:", request.headers);
  logHeaders("Forwarded AgentRouter headers:", serializeHeaders(forwardHeaders));
  console.log(`Forwarding ${request.url} to ${upstreamUrl}`);

  const upstreamResponse = await fetch(upstreamUrl, {
    method: "POST",
    headers: forwardHeaders,
    body: requestBody
  });

  logHeaders("AgentRouter response headers:", serializeHeaders(upstreamResponse.headers));

  copyResponseHeaders(upstreamResponse, response);
  response.writeHead(upstreamResponse.status, upstreamResponse.statusText);

  if (!upstreamResponse.body) {
    response.end();
    return;
  }

  const reader = upstreamResponse.body.getReader();

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }

      response.write(Buffer.from(value));
    }
  } finally {
    response.end();
  }
}

async function handleRequest(request, response) {
  try {
    const url = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`);

    if (url.pathname === "/health") {
      writeJson(response, 200, {
        ok: true,
        chatCompletionsUrl,
        messagesUrl,
        forcedUserAgent,
        hasApiKey: Boolean(apiKey),
        debugHeaders
      });
      return;
    }

    if (url.pathname === "/v1/chat/completions" || url.pathname === "/chat/completions") {
      await proxyRequest(request, response, chatCompletionsUrl);
      return;
    }

    if (url.pathname === "/v1/messages" || url.pathname === "/messages") {
      await proxyRequest(request, response, messagesUrl);
      return;
    }

    writeJson(response, 404, {
      error: "Not found. Use POST /v1/chat/completions or POST /v1/messages."
    });
  } catch (error) {
    console.error(error);
    writeJson(response, 502, {
      error: "Proxy request failed.",
      message: error instanceof Error ? error.message : String(error)
    });
  }
}

const server = http.createServer(handleRequest);

server.listen(port, "127.0.0.1", () => {
  console.log(`AgentRouter proxy listening at http://127.0.0.1:${port}`);
  console.log(`Forwarding chat completions to ${chatCompletionsUrl}`);
  console.log(`Forwarding messages to ${messagesUrl}`);
  console.log(`Forcing User-Agent: ${forcedUserAgent}`);
  console.log(`Debug header logging: ${debugHeaders ? "on" : "off"}`);
});
