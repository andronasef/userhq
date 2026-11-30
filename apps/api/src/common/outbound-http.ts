import { Inject, Injectable } from "@nestjs/common";
import { lookup } from "node:dns/promises";
import type { LookupAddress } from "node:dns";
import { BlockList, isIP } from "node:net";
import { request as httpsRequest, type RequestOptions } from "node:https";
import { request as httpRequest } from "node:http";
import type { ClientRequest, IncomingMessage } from "node:http";
import { ApiException } from "./api-error.filter.js";

export const OUTBOUND_NETWORK = Symbol("OUTBOUND_NETWORK");
export interface OutboundRequestOptions extends RequestOptions {
  autoSelectFamily: boolean;
}
export interface OutboundNetwork {
  resolve(hostname: string): Promise<LookupAddress[]>;
  request(url: URL, options: OutboundRequestOptions, response: (res: IncomingMessage) => void): ClientRequest;
  deadlineMs: number;
}
export const systemOutboundNetwork: OutboundNetwork = {
  resolve: hostname => lookup(hostname, { all: true, verbatim: true }),
  request: (url, options, response) =>
    (url.protocol === "http:" ? httpRequest : httpsRequest)(url, options, response),
  deadlineMs: 10_000,
};

export class OutboundError extends Error {}
export interface OutboundResponse {
  statusCode: number;
  body: string;
  /** Lower-cased response headers; set only for calls that pass OutboundPostOptions. */
  headers?: IncomingMessage["headers"];
}
/** Per-call overrides. Omitted = the webhook defaults (8192-byte body cap, network deadline, public https only). */
export interface OutboundPostOptions {
  maxBodyBytes?: number;
  deadlineMs?: number;
  /** Self-host flag: allow http and private/loopback targets. Link-local and cloud metadata stay blocked. */
  allowPrivate?: boolean;
}

const blockedV4 = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10],
  ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24],
  ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blockedV4.addSubnet(address, prefix, "ipv4");
const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");
const blockedV6 = new BlockList();
for (const [address, prefix] of [
  ["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20],
] as const) blockedV6.addSubnet(address, prefix, "ipv6");

function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !blockedV4.check(address, "ipv4");
  return family === 6 && globalV6.check(address, "ipv6") && !blockedV6.check(address, "ipv6");
}

// Allow-list for AI_ALLOW_PRIVATE_PROVIDER_URLS. Everything else (169.254/16, fe80::/10, 0.0.0.0/8,
// multicast, reserved, the unspecified addresses) stays blocked, and fd00:ec2::254 is carved out of fc00::/7.
const privateV4 = new BlockList();
for (const [address, prefix] of [
  ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["172.16.0.0", 12], ["192.168.0.0", 16],
] as const) privateV4.addSubnet(address, prefix, "ipv4");
const privateV6 = new BlockList();
privateV6.addAddress("::1", "ipv6");
privateV6.addSubnet("fc00::", 7, "ipv6");
const metadataV6 = new BlockList();
metadataV6.addAddress("fd00:ec2::254", "ipv6");

function isAllowedAddress(address: string, allowPrivate: boolean): boolean {
  if (isPublicAddress(address)) return true;
  if (!allowPrivate) return false;
  const family = isIP(address);
  if (family === 4) return privateV4.check(address, "ipv4");
  return family === 6 && privateV6.check(address, "ipv6") && !metadataV6.check(address, "ipv6");
}

function invalidTarget(): ApiException {
  return new ApiException("invalid_url", 400, "Use an HTTPS URL that resolves only to public internet addresses, without URL credentials.");
}

@Injectable()
export class OutboundHttp {
  constructor(@Inject(OUTBOUND_NETWORK) private readonly network: OutboundNetwork) {}

  post(
    raw: string,
    headers: Record<string, string | number>,
    body?: string | Buffer,
    options?: OutboundPostOptions,
  ): Promise<OutboundResponse> {
    const maxBody = options?.maxBodyBytes ?? 8192;
    return new Promise((resolve, reject) => {
      let settled = false;
      let req: ClientRequest | undefined;
      let res: IncomingMessage | undefined;
      const finish = (error?: OutboundError, value?: OutboundResponse) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (error) reject(error);
        else resolve(value!);
      };
      const timer = setTimeout(() => {
        finish(new OutboundError("Outbound delivery timed out"));
        res?.destroy();
        req?.destroy();
      }, options?.deadlineMs ?? this.network.deadlineMs);

      // One deadline includes DNS; a late lookup cannot start a connection.
      void this.resolveTarget(raw, options?.allowPrivate).then(target => {
        if (settled) return;
        const hostname = target.url.hostname.replace(/^\[|\]$/g, "");
        try {
          req = this.network.request(target.url, {
            method: "POST",
            headers: { ...headers, Host: target.url.host },
            agent: false,
            rejectUnauthorized: true,
            servername: isIP(hostname) ? "" : hostname,
            autoSelectFamily: false,
            family: target.address.family,
            lookup: (_host, _options, callback) => callback(null, target.address.address, target.address.family),
          }, response => {
            if (settled) { response.destroy(); return; }
            res = response;
            const chunks: Buffer[] = [];
            let size = 0;
            const result = (): OutboundResponse => ({
              statusCode: response.statusCode ?? 0,
              body: Buffer.concat(chunks, size).toString("utf8"),
              ...(options && { headers: response.headers }),
            });
            response.on("data", (chunk: Buffer) => {
              if (settled) return;
              const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
              const part = bytes.subarray(0, maxBody - size);
              // Copy only the bounded prefix, never retain a large backing buffer.
              chunks.push(Buffer.from(part));
              size += part.length;
              if (size === maxBody) {
                finish(undefined, result());
                response.destroy();
                req?.destroy();
              }
            });
            response.once("end", () => finish(undefined, result()));
            response.once("error", () => finish(new OutboundError("Outbound request failed")));
            response.once("aborted", () => finish(new OutboundError("Outbound request failed")));
          });
          req.once("error", () => finish(new OutboundError("Outbound request failed")));
          req.end(body);
        } catch {
          finish(new OutboundError("Outbound request failed"));
          req?.destroy();
        }
      }, () => finish(new OutboundError("Outbound destination rejected")));
    });
  }

  async validateTarget(raw: string, options?: Pick<OutboundPostOptions, "allowPrivate">): Promise<{ url: URL; address: LookupAddress }> {
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        this.resolveTarget(raw, options?.allowPrivate),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(invalidTarget()), this.network.deadlineMs);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  private async resolveTarget(raw: string, allowPrivate = false): Promise<{ url: URL; address: LookupAddress }> {
    try {
      const url = new URL(raw);
      if ((url.protocol !== "https:" && !(allowPrivate && url.protocol === "http:")) || !url.hostname || url.username || url.password) throw invalidTarget();
      const hostname = url.hostname.replace(/^\[|\]$/g, "");
      const family = isIP(hostname);
      const addresses = family
        ? [{ address: hostname, family }]
        : await this.network.resolve(hostname);
      if (!addresses.length || addresses.some(a => !isAllowedAddress(a.address, allowPrivate) || isIP(a.address) !== a.family)) throw invalidTarget();
      return { url, address: addresses[0] };
    } catch {
      throw invalidTarget();
    }
  }
}
