import { LoadingManager } from "three";

// Redirected manifests can resolve chunks against the private Blob origin.
export const blobManager = new LoadingManager();
blobManager.setURLModifier((value) => {
  const url = new URL(value, document.baseURI);
  return url.hostname.endsWith(".private.blob.vercel-storage.com")
    ? `/api/blob${url.pathname}`
    : url.href;
});
