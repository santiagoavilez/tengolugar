import { createHash } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";

import { createCloudinaryDepositProofs } from "../cloudinary-deposit-proofs";
import { signCloudinaryParams } from "../photo-upload";

const credentials = { cloudName: "cloud", apiKey: "key", apiSecret: "secret" };
const publicId = "test/deposit-proofs/account/booking/upload-id";
const timestamp = 123;
const setup = () => {
  const fetch = vi.fn<typeof globalThis.fetch>();
  const proofs = createCloudinaryDepositProofs({
    folder: "test",
    credentials: () => credentials,
    now: () => timestamp,
    fetch,
  });
  return { fetch, proofs };
};

afterEach(() => vi.restoreAllMocks());

it("streams a signed authenticated Cloudinary image without returning its URL", async () => {
  const { fetch, proofs } = setup();
  const body = new Response("abc", {
    headers: { "Content-Type": "image/png" },
  });
  fetch.mockResolvedValue(body);
  const fetched = await proofs.read(publicId);
  expect(fetched.contentType).toBe("image/png");
  expect(await new Response(fetched.body).text()).toBe("abc");
  expect(fetch).toHaveBeenCalledWith(
    "https://res.cloudinary.com/cloud/image/authenticated/s--ufrnBPoX--/v1/" +
      publicId,
    expect.objectContaining({
      cache: "no-store",
      redirect: "error",
      signal: expect.any(AbortSignal),
    }),
  );
});

it.each([404, 200])(
  "rejects a bad upstream response (%s) without logging its URL",
  async (status) => {
    const { fetch, proofs } = setup();
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    fetch.mockResolvedValue(
      new Response("html", {
        status,
        headers: { "Content-Type": "text/html" },
      }),
    );
    await expect(proofs.read(publicId)).rejects.toMatchObject({
      code: "BAD_GATEWAY",
    });
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain(publicId);
  },
);

it("signs the precise PDF delivery suffix and keeps the authenticated image asset ID for removal", async () => {
  const { fetch, proofs } = setup();
  const id = publicId + "-pdf";
  fetch.mockResolvedValueOnce(
    new Response("%PDF-", { headers: { "Content-Type": "application/pdf" } }),
  );
  fetch.mockResolvedValueOnce(Response.json({ result: "ok" }));
  const response = await proofs.read(id);
  expect(response.contentType).toBe("application/pdf");
  const path = id + ".pdf";
  const signature = createHash("sha1")
    .update(path + credentials.apiSecret)
    .digest("base64url")
    .slice(0, 8);
  expect(fetch.mock.calls[0]?.[0]).toBe(
    `https://res.cloudinary.com/cloud/image/authenticated/s--${signature}--/v1/${path}`,
  );
  await proofs.destroy(id);
  const form = fetch.mock.calls[1]?.[1]?.body;
  expect(form instanceof FormData && form.get("public_id")).toBe(id);
});

it("times out only waiting for Cloudinary headers and leaves an accepted body un-aborted", async () => {
  vi.useFakeTimers();
  try {
    const { fetch, proofs } = setup();
    vi.spyOn(console, "error").mockReturnValue(undefined);
    fetch.mockImplementationOnce(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener(
            "abort",
            () => reject(new Error("timed out")),
            { once: true },
          );
        }),
    );
    const failure = expect(proofs.read(publicId)).rejects.toMatchObject({
      code: "BAD_GATEWAY",
    });
    await vi.advanceTimersByTimeAsync(7000);
    await failure;

    fetch.mockResolvedValueOnce(
      new Response("image bytes", { headers: { "Content-Type": "image/png" } }),
    );
    const response = await proofs.read(publicId);
    await vi.advanceTimersByTimeAsync(8000);
    expect(fetch.mock.calls[1]?.[1]?.signal?.aborted).toBe(false);
    expect(await new Response(response.body).text()).toBe("image bytes");
  } finally {
    vi.useRealTimers();
  }
});

it("resets the idle deadline on progress without counting time between downstream reads", async () => {
  vi.useFakeTimers();
  try {
    const { fetch, proofs } = setup();
    const upstream = new TransformStream<Uint8Array, Uint8Array>();
    const writer = upstream.writable.getWriter();
    fetch.mockResolvedValueOnce(
      new Response(upstream.readable, {
        headers: { "Content-Type": "image/png" },
      }),
    );
    const reader = (await proofs.read(publicId)).body.getReader();
    await vi.advanceTimersByTimeAsync(8000);
    for (const chunk of [new Uint8Array([1]), new Uint8Array([2])]) {
      const next = reader.read();
      await vi.advanceTimersByTimeAsync(6000);
      await writer.write(chunk);
      await expect(next).resolves.toEqual({ done: false, value: chunk });
      await vi.advanceTimersByTimeAsync(8000);
    }
    const end = reader.read();
    await writer.close();
    await expect(end).resolves.toMatchObject({ done: true });
    expect(fetch.mock.calls[0]?.[1]?.signal?.aborted).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});

it("errors a stalled PDF body and cancels upstream without leaking its signed URL", async () => {
  vi.useFakeTimers();
  try {
    const { fetch, proofs } = setup();
    const cancel = vi.fn();
    const log = vi.spyOn(console, "error").mockReturnValue(undefined);
    fetch.mockResolvedValueOnce(
      new Response(new ReadableStream<Uint8Array>({ cancel }), {
        headers: { "Content-Type": "application/pdf" },
      }),
    );
    const reader = (await proofs.read(publicId + "-pdf")).body.getReader();
    const stalled = expect(reader.read()).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(7000);
    await stalled;
    expect(cancel).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalledExactlyOnceWith(
      "Cloudinary deposit proof body failed",
    );
  } finally {
    vi.useRealTimers();
  }
});

it("cancels the upstream body when the client disconnects during a read", async () => {
  vi.useFakeTimers();
  try {
    const { fetch, proofs } = setup();
    const cancel = vi.fn();
    const log = vi.spyOn(console, "error").mockReturnValue(undefined);
    fetch.mockResolvedValueOnce(
      new Response(new ReadableStream<Uint8Array>({ cancel }), {
        headers: { "Content-Type": "image/png" },
      }),
    );
    const reader = (await proofs.read(publicId)).body.getReader();
    const pending = reader.read();
    await Promise.resolve();
    await reader.cancel();
    await expect(pending).resolves.toMatchObject({ done: true });
    await vi.advanceTimersByTimeAsync(8000);
    expect(cancel).toHaveBeenCalledOnce();
    expect(log).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});

it("deletes only exact authenticated IDs through the Admin API", async () => {
  const { fetch, proofs } = setup();
  fetch.mockResolvedValue(
    Response.json({ deleted: { [publicId]: "deleted", missing: "not_found" } }),
  );
  await expect(proofs.deleteResources([publicId, "missing"])).resolves.toEqual({
    [publicId]: "deleted",
    missing: "not_found",
  });
  const [url, init] = fetch.mock.calls[0] ?? [];
  expect(url).toBe(
    "https://api.cloudinary.com/v1_1/cloud/resources/image/authenticated",
  );
  expect(init?.method).toBe("DELETE");
  expect(new Headers(init?.headers).get("Authorization")).toBe(
    "Basic a2V5OnNlY3JldA==",
  );
  const body = init?.body;
  if (!(body instanceof URLSearchParams))
    throw new Error("Expected a form-encoded delete body");
  expect(body.getAll("public_ids[]")).toEqual([publicId, "missing"]);
});

it("limits orphan discovery to old authenticated images under the deposit prefix", async () => {
  const { fetch, proofs } = setup();
  const cutoff = new Date("2026-10-30T12:00:00Z");
  const old = "2026-10-29T12:00:00Z";
  const asset = {
    resource_type: "image",
    type: "authenticated",
    created_at: old,
  };
  fetch.mockResolvedValue(
    Response.json({
      resources: [
        { ...asset, public_id: publicId },
        { ...asset, public_id: "different/prefix" },
        {
          ...asset,
          public_id: publicId + "-new",
          created_at: cutoff.toISOString(),
        },
        { ...asset, public_id: publicId + "-public", type: "upload" },
      ],
    }),
  );
  await expect(proofs.listOldProofs(cutoff, 500)).resolves.toEqual([publicId]);
  const [url, init] = fetch.mock.calls[0] ?? [];
  expect(url).toBe("https://api.cloudinary.com/v1_1/cloud/resources/search");
  expect(init?.method).toBe("POST");
  const body = init?.body;
  if (typeof body !== "string") throw new Error("Expected a JSON search body");
  expect(JSON.parse(body)).toMatchObject({
    expression: expect.stringContaining("type:authenticated"),
    max_results: 500,
    sort_by: [{ created_at: "asc" }],
  });
});

it("continues the orphan scan with the returned cursor, within three pages", async () => {
  const { fetch, proofs } = setup();
  const cutoff = new Date("2026-10-30T12:00:00Z");
  const page = (id: string, next_cursor: string) =>
    Response.json({
      resources: [
        {
          public_id: id,
          resource_type: "image",
          type: "authenticated",
          created_at: "2026-10-29T12:00:00Z",
        },
      ],
      next_cursor,
    });
  fetch
    .mockResolvedValueOnce(page("different/prefix", "second"))
    .mockResolvedValueOnce(page(publicId, "third"))
    .mockResolvedValueOnce(page(publicId + "-older", "fourth"));

  await expect(proofs.listOldProofs(cutoff, 500)).resolves.toEqual([
    publicId,
    publicId + "-older",
  ]);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(fetch.mock.calls[1]?.[1]?.body).toEqual(
    expect.stringContaining('"next_cursor":"second"'),
  );
});

it("signs authenticated uploads without overwriting and authenticated destroys", async () => {
  const { fetch, proofs } = setup();
  fetch.mockResolvedValueOnce(Response.json({ public_id: publicId }));
  fetch.mockResolvedValueOnce(Response.json({ result: "ok" }));
  const bytes = Uint8Array.of(0xff, 0xd8, 0xff).buffer;

  expect(await proofs.upload(publicId, bytes, "image/jpeg")).toBeUndefined();
  expect(await proofs.destroy(publicId)).toBeUndefined();
  expect(fetch).toHaveBeenCalledTimes(2);
  for (const [index, action, params] of [
    [
      0,
      "upload",
      {
        type: "authenticated",
        public_id: publicId,
        timestamp,
        overwrite: "false",
        invalidate: "true",
      },
    ],
    [
      1,
      "destroy",
      {
        type: "authenticated",
        public_id: publicId,
        timestamp,
        invalidate: "true",
      },
    ],
  ] as const) {
    const [url, init] = fetch.mock.calls[index] ?? [];
    expect(url).toBe(`https://api.cloudinary.com/v1_1/cloud/image/${action}`);
    expect(init).toMatchObject({
      method: "POST",
      signal: expect.any(AbortSignal),
    });
    const form = init?.body as FormData;
    for (const [key, expected] of Object.entries(params))
      expect(form.get(key)).toBe(String(expected));
    expect(form.get("signature")).toBe(
      signCloudinaryParams(params, credentials.apiSecret),
    );
    expect(form.get("api_key")).toBe(credentials.apiKey);
    expect(form.get("api_secret")).toBeNull();
    const file = form.get("file");
    if (action === "upload") {
      expect(file).toBeInstanceOf(Blob);
      expect(file).toMatchObject({
        type: "image/jpeg",
        size: bytes.byteLength,
      });
      expect(await (file as Blob).arrayBuffer()).toEqual(bytes);
    } else {
      expect(file).toBeNull();
    }
  }
});

it("does not report an unexpected asset as a successful upload", async () => {
  const errorLog = vi.spyOn(console, "error").mockReturnValue(undefined);
  const { fetch, proofs } = setup();
  fetch.mockResolvedValueOnce(Response.json({ public_id: "unexpected" }));

  await expect(
    proofs.upload(publicId, new ArrayBuffer(5), "image/png"),
  ).rejects.toMatchObject({
    code: "SERVICE_UNAVAILABLE",
    message: "No pudimos subir el comprobante. Probá de nuevo.",
  });
  expect(fetch).toHaveBeenCalledOnce();
  expect(errorLog).toHaveBeenCalledWith(
    "Cloudinary deposit proof upload returned an unexpected public ID",
  );
});

it("logs the Cloudinary status and error message without request secrets", async () => {
  const errorLog = vi.spyOn(console, "error").mockReturnValue(undefined);
  const { fetch, proofs } = setup();
  fetch.mockImplementationOnce((_url, init) => {
    const form = init?.body as FormData;
    const signature = form.get("signature");
    if (typeof signature !== "string") throw new Error("Expected a signature");
    return Promise.resolve(
      Response.json(
        {
          error: {
            message: `Invalid signature ${signature}. Credentials: ${credentials.apiKey} ${credentials.apiSecret}. Payload: data:image/png;base64,cHJpdmF0ZQ==`,
          },
          file: "private-receipt-bytes",
        },
        { status: 401 },
      ),
    );
  });

  await expect(
    proofs.upload(publicId, new ArrayBuffer(5), "image/png"),
  ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  expect(errorLog.mock.calls).toEqual([
    [
      "Cloudinary deposit proof upload failed",
      {
        status: 401,
        message:
          "Invalid signature [redacted]. Credentials: [redacted] [redacted]. Payload: [redacted]",
      },
    ],
  ]);
});

it("logs the HTTP status even when Cloudinary returns a non-JSON error", async () => {
  const errorLog = vi.spyOn(console, "error").mockReturnValue(undefined);
  const { fetch, proofs } = setup();
  fetch.mockResolvedValueOnce(new Response("Upstream error", { status: 502 }));

  await expect(proofs.destroy(publicId)).rejects.toMatchObject({
    code: "SERVICE_UNAVAILABLE",
  });
  expect(errorLog).toHaveBeenCalledWith(
    "Cloudinary deposit proof destroy failed",
    { status: 502, kind: "invalid response" },
  );
});

it.each([
  [new DOMException("private timeout detail", "TimeoutError"), "timeout"],
  [new TypeError("private connection detail"), "network"],
])(
  "logs a safe failure kind without raw fetch errors (%s)",
  async (error, kind) => {
    const errorLog = vi.spyOn(console, "error").mockReturnValue(undefined);
    const { fetch, proofs } = setup();
    fetch.mockRejectedValueOnce(error);

    await expect(proofs.destroy(publicId)).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
    });
    expect(errorLog.mock.calls).toEqual([
      ["Cloudinary deposit proof destroy failed", { status: undefined, kind }],
    ]);
  },
);
