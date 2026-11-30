import http from "node:http";
import type { AddressInfo, Socket } from "node:net";
import { SUPPORTED_LOCALES } from "@userhq/types";

export interface FakeAiRequest {
  path: string;
  headers: http.IncomingHttpHeaders;
  /** Raw request body, exactly as received. */
  body: string;
  json: any;
}

export interface FakeAiReply {
  status?: number;
  headers?: Record<string, string>;
  /** Replaces the whole JSON response body. */
  json?: unknown;
  /** Replaces only choices[0].message.content (a string, usually JSON). */
  content?: string;
  /** Wait for this promise before answering (hold the request open). */
  gate?: Promise<unknown>;
}

export type FakeAiHandler = (req: FakeAiRequest) => FakeAiReply | Promise<FakeAiReply>;

/** The text inside the user message's <content> tags, parsed as the fields object the prompt builder sent. */
export function fieldsOf(req: FakeAiRequest): Record<string, string | null> {
  const user = req.json?.messages?.find((m: any) => m.role === "user")?.content ?? "";
  const m = /<content>\s*([\s\S]*?)\s*<\/content>/.exec(user);
  try {
    return m ? JSON.parse(m[1]!) : {};
  } catch {
    return {};
  }
}

/** The target locale codes the system prompt asked for. */
export function targetsOf(req: FakeAiRequest): string[] {
  const sys = req.json?.messages?.find((m: any) => m.role === "system")?.content ?? "";
  const m = /target languages: ([^\n]*?)\./.exec(sys);
  return m ? m[1]!.split(",").map((c: string) => c.trim()) : [...SUPPORTED_LOCALES];
}

/** Default reply: detected "de", and a deterministic "[xx] text" entry for every supported locale. */
export function defaultTranslation(req: FakeAiRequest, sourceLocale = "de"): string {
  const fields = fieldsOf(req);
  const translations: Record<string, Record<string, string | null>> = {};
  for (const locale of targetsOf(req)) {
    translations[locale] = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v === null ? null : `[${locale}] ${v}`]));
  }
  return JSON.stringify({ sourceLocale, translations });
}

export function chatCompletion(content: string) {
  return {
    id: "chatcmpl-fake",
    object: "chat.completion",
    choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
    usage: { prompt_tokens: 11, completion_tokens: 22, total_tokens: 33 },
  };
}

/** A local OpenAI-compatible /chat/completions server on 127.0.0.1, reached through receiverNetwork(). */
export async function startFakeAiProvider(onRequest?: FakeAiHandler) {
  const requests: FakeAiRequest[] = [];
  const sockets = new Set<Socket>();
  let handler: FakeAiHandler = onRequest ?? (req => ({ content: defaultTranslation(req) }));

  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", chunk => (body += chunk));
    req.on("end", async () => {
      let json: any = null;
      try {
        json = JSON.parse(body);
      } catch {
        /* recorded as-is */
      }
      const received: FakeAiRequest = { path: req.url ?? "/", headers: req.headers, body, json };
      requests.push(received);
      const reply = await handler(received);
      if (reply.gate) await reply.gate;
      res.writeHead(reply.status ?? 200, { "Content-Type": "application/json", ...reply.headers });
      res.end(JSON.stringify(reply.json ?? chatCompletion(reply.content ?? defaultTranslation(received))));
    });
  });
  server.on("connection", socket => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;

  return {
    port,
    /** Provider base URL as stored in workspace_ai_providers (the code appends /chat/completions). */
    baseUrl: `https://receiver.example.test:${port}/v1`,
    requests,
    setHandler(next: FakeAiHandler) {
      handler = next;
    },
    close: () =>
      new Promise<void>(resolve => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  };
}
