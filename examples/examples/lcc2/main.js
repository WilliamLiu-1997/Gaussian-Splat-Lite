import { Lcc2StreamScheduler } from "gaussian-splat-lite";
import { mountJasStream } from "../shared/stream/jasStream.js";

mountJasStream("LCC2", Lcc2StreamScheduler, "JastrebiaGora-LCC2/meta.lcc2");
