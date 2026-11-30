import {
  DEFAULT_DOWNLOAD_QUEUE,
  DEFAULT_LRU_CACHE,
  DEFAULT_NODE_QUEUE,
  DEFAULT_PARSE_QUEUE,
  DownloadPriorityQueue,
  LRUCache,
  PriorityQueue,
} from "3d-tiles-renderer/core";

// Terrain and imagery share a download queue, independently of the splat tiles.
export function setGlobeResources(globe) {
  globe.lruCache = new LRUCache();
  globe.lruCache.unloadPriorityCallback =
    DEFAULT_LRU_CACHE.unloadPriorityCallback;
  globe.lruCache.minSize = 256;
  globe.lruCache.maxSize = 1024;
  globe.lruCache.minBytesSize = 256 * 2 ** 20;
  globe.lruCache.maxBytesSize = 512 * 2 ** 20;

  globe.downloadQueue = new DownloadPriorityQueue();
  globe.downloadQueue.priorityCallback =
    DEFAULT_DOWNLOAD_QUEUE.priorityCallback;
  globe.parseQueue = new PriorityQueue();
  globe.parseQueue.priorityCallback = DEFAULT_PARSE_QUEUE.priorityCallback;
  globe.processNodeQueue = new PriorityQueue();
  globe.processNodeQueue.priorityCallback = DEFAULT_NODE_QUEUE.priorityCallback;
  globe.processNodeQueue.maxJobs = DEFAULT_NODE_QUEUE.maxJobs;
}

export function bindTileQueues(controls, layers) {
  let timer;
  function setJobs(download, parse) {
    for (const { downloadQueue, parseQueue } of layers) {
      downloadQueue.maxJobsPerOrigin = download;
      parseQueue.maxJobs = parse;
      for (const queue of downloadQueue.originQueues.values())
        queue.scheduleJobRun();
      parseQueue.scheduleJobRun();
    }
  }

  function slowDown() {
    clearTimeout(timer);
    setJobs(2, 1);
  }
  function resume() {
    clearTimeout(timer);
    timer = setTimeout(() => setJobs(8, 4), 250);
  }
  setJobs(8, 4);
  controls.addEventListener("start", slowDown);
  controls.addEventListener("finish", resume);
  return () => {
    clearTimeout(timer);
    controls.removeEventListener("start", slowDown);
    controls.removeEventListener("finish", resume);
  };
}
