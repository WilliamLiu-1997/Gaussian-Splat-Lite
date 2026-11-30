import { issueSignedToken, presignUrl } from "@vercel/blob";

const minute = 60_000;
// A trailing slash exposes a directory. Other entries expose one file.
const publicPaths = ["JastrebiaGora/"];
let delegation;
let refreshAt = 0;

// Concurrent requests can share the same read-only signing delegation.
function getDelegation(token) {
  if (Date.now() >= refreshAt) {
    const validUntil = Date.now() + 55 * minute;
    refreshAt = validUntil - minute;
    delegation = issueSignedToken({
      token,
      operations: ["get", "head"],
      validUntil,
    }).catch((error) => {
      refreshAt = 0;
      throw error;
    });
  }
  return delegation;
}

export async function serveBlob(req, res, path, token) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD");
    res.writeHead(405).end();
    return;
  }
  if (
    typeof path !== "string" ||
    !path
      .split("/")
      .every((part) => /^[\p{L}\p{N}_-][\p{L}\p{N}\p{M}_. -]*$/u.test(part)) ||
    !publicPaths.some((entry) =>
      entry.endsWith("/") ? path.startsWith(entry) : path === entry,
    )
  ) {
    res.writeHead(404).end();
    return;
  }
  if (!token) {
    res.writeHead(503).end("Missing GS_TILES_READ_WRITE_TOKEN");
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
  return serveBlob(
    req,
    res,
    req.query.path,
    process.env.GS_TILES_READ_WRITE_TOKEN,
  );
}
