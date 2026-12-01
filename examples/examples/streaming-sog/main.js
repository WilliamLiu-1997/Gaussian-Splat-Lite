import { SogStreamScheduler } from "gaussian-splat-lite";
import { mountJasStream } from "../shared/stream/jasStream.js";

mountJasStream(
  "Streaming SOG",
  SogStreamScheduler,
  "JastrebiaGora-SOG/lod-meta.json",
);
