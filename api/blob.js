import { issueSignedToken, presignUrl } from "@vercel/blob";

const minute = 60_000;
// A trailing slash exposes a directory. Other entries expose one file.
const stores = {
  GS_TILES_READ_WRITE_TOKEN: ["JastrebiaGora/"],
  GS_DATA_READ_WRITE_TOKEN: [
    "Hotel-Old-Mill-SOG/",
    "Trogir-SOG/",
    "HIM-SOG/",
    "Reception-room-SOG/",
    "JastrebiaGora-SOG/",
    "JastrebiaGora-LCC2/",
    "JastrebiaGora-RAD.rad",
  ],
};
const delegations = new Map();

function getDelegation(token) {
  const cached = delegations.get(token);
  if (cached && Date.now() < cached.refreshAt) return cached.promise;
  const validUntil = Date.now() + 55 * minute;
  const promise = issueSignedToken({
    token,
    operations: ["get", "head"],
    validUntil,
  }).catch((error) => {
    if (delegations.get(token)?.promise === promise) delegations.delete(token);
    throw error;
  });
  delegations.set(token, { promise, refreshAt: validUntil - minute });
  return promise;
}

export async function serveBlob(req, res, path, env) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    res.writeHead(405).end();
    return;
  }
  if (
    typeof path !== "string" ||
    !path
      .split("/")
      .every((part) => /^[\p{L}\p{N}_-][\p{L}\p{N}\p{M}_. -]*$/u.test(part))
  ) {
    res.writeHead(404).end();
    return;
  }
  const store = Object.keys(stores).find((key) =>
    stores[key].some((entry) =>
      entry.endsWith("/") ? path.startsWith(entry) : path === entry,
    ),
  );
  if (!store) {
    res.writeHead(404).end();
    return;
  }
  const token = env[store];
  if (!token) {
    res.writeHead(503).end(`Missing ${store}`);
    return;
  }

  try {
    const signed = await getDelegation(token);
    const { presignedUrl } = await presignUrl(signed, {
      access: "private",
      operation: req.method === "HEAD" ? "head" : "get",
      pathname: path,
      validUntil: Math.min(Date.now() + 10 * minute, signed.validUntil),
    });
    res
      .writeHead(307, {
        Location: presignedUrl,
        "Cache-Control": "private, max-age=30",
      })
      .end();
  } catch {
    res.writeHead(502).end("Unable to sign the Blob URL");
  }
}

export default function handler(req, res) {
  return serveBlob(req, res, req.query.path, process.env);
}
