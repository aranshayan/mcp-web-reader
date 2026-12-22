import { createServer as createHttp, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { decodeBody, type FetchPolicy } from "../src/fetcher.js";
import { createServer } from "../src/server.js";
import { connect } from "./helpers.js";

let http: Server;
let base: string;

beforeAll(async () => {
  http = createHttp((req, res) => {
    if (req.url === "/robots.txt") return void res.writeHead(301, { location: "/moved-robots.txt" }).end();
    if (req.url === "/moved-robots.txt") return void res.writeHead(200, { "content-type": "text/plain" }).end("User-agent: *\nDisallow: /private\n");
    if (req.url === "/latin") return void res.writeHead(200, { "content-type": "text/plain; charset=windows-1252" }).end(Buffer.from([0x63, 0x61, 0x66, 0xe9]));
    res.writeHead(200, { "content-type": "text/plain" }).end("page body");
  });
  await new Promise<void>((r) => http.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(http.address() as { port: number }).port}`;
});
afterAll(() => new Promise<void>((r) => http.close(() => r())));

const policy: FetchPolicy = { allowPrivate: true, ignoreRobots: false, allowedDomains: [], blockedDomains: [], timeoutMs: 5000, maxBytes: 1_000_000, userAgent: "test-agent" };

describe("regressions", () => {
  it("obeys a redirected robots.txt and decodes declared charsets", async () => {
    const { server, fetcher } = createServer(policy);
    const h = await connect(server);
    const blocked = await h.call("fetch_page", { url: `${base}/private` });
    expect(blocked.isError).toBe(true);
    expect(blocked.text).toMatch(/robots\.txt/);
    expect((await h.call("fetch_page", { url: `${base}/latin` })).text).toContain("caf\u00e9");
    await h.close();
    await fetcher.close();
  });

  it("reads the charset from a meta tag and survives unknown labels", () => {
    const persian = Buffer.from([0xd3, 0xe1, 0xc7, 0xe3]); // "سلام" in windows-1256
    const html = Buffer.concat([Buffer.from('<meta charset="windows-1256">'), persian]);
    expect(decodeBody(html, "text/html")).toContain("\u0633\u0644\u0627\u0645");
    expect(decodeBody(Buffer.from("ok"), "text/html; charset=nope")).toBe("ok");
  });
});
