import { SogStreamScheduler } from "gaussian-splat-lite";
import { mountJasStream } from "../../shared/globe/jasStream.js";

mountJasStream(
  "Streaming SOG",
  SogStreamScheduler,
  "JastrebiaGora-SOG/lod-meta.json",
);
