import afterglow from "./afterglow.js";
import arch from "./arch.js";
import banrai from "./banrai.js";
import bees from "./bees.js";
import botan from "./botan.js";
import bouquet from "./bouquet.js";
import brocade from "./brocade.js";
import bunpo from "./bunpo.js";
import chrysanthemum from "./chrysanthemum.js";
import competition from "./competition.js";
import crackle from "./crackle.js";
import crossette from "./crossette.js";
import crossfire from "./crossfire.js";
import dahlia from "./dahlia.js";
import diadem from "./diadem.js";
import falling from "./falling.js";
import fan from "./fan.js";
import farfalle from "./farfalle.js";
import fireflies from "./fireflies.js";
import fish from "./fish.js";
import fountain from "./fountain.js";
import fragments from "./fragments.js";
import frostPearls from "./frostPearls.js";
import ghost from "./ghost.js";
import goGetter from "./goGetter.js";
import goldPlume from "./goldPlume.js";
import hachi from "./hachi.js";
import happo from "./happo.js";
import harbour from "./harbour.js";
import harbourColours from "./harbourColours.js";
import henka from "./henka.js";
import horseTail from "./horseTail.js";
import jadeCanopy from "./jadeCanopy.js";
import jikansa from "./jikansa.js";
import kamuro from "./kamuro.js";
import karakusa from "./karakusa.js";
import kasumi from "./kasumi.js";
import kirameki from "./kirameki.js";
import lattice from "./lattice.js";
import mine from "./mine.js";
import nautical from "./nautical.js";
import nobori from "./nobori.js";
import palm from "./palm.js";
import parasol from "./parasol.js";
import peony from "./peony.js";
import pillar from "./pillar.js";
import pistils from "./pistils.js";
import portLights from "./portLights.js";
import relay from "./relay.js";
import roman from "./roman.js";
import rubyBrocade from "./rubyBrocade.js";
import ryusei from "./ryusei.js";
import salvo from "./salvo.js";
import senrin from "./senrin.js";
import shidare from "./shidare.js";
import silkShower from "./silkShower.js";
import silverBouquets from "./silverBouquets.js";
import silverComets from "./silverComets.js";
import skipper from "./skipper.js";
import spangle from "./spangle.js";
import spider from "./spider.js";
import strobe from "./strobe.js";
import tourbillon from "./tourbillon.js";
import tsuyu from "./tsuyu.js";
import ukimoyo from "./ukimoyo.js";
import wabi from "./wabi.js";
import waterfall from "./waterfall.js";
import wave from "./wave.js";
import wheel from "./wheel.js";
import willow from "./willow.js";
import yaeshin from "./yaeshin.js";
import zanko from "./zanko.js";
import zipper from "./zipper.js";

// Order defines the integer kind used by every shader and cue.
export const patterns = {
  chrysanthemum,
  brocade,
  willow,
  peony,
  dahlia,
  competition,
  palm,
  crossette,
  strobe,
  bees,
  fan,
  mine,
  crossfire,
  senrin,
  yaeshin,
  happo,
  botan,
  jikansa,
  silkShower,
  shidare,
  fragments,
  ghost,
  tsuyu,
  falling,
  crackle,
  waterfall,
  zipper,
  lattice,
  arch,
  wheel,
  wave,
  fountain,
  kamuro,
  horseTail,
  fish,
  hachi,
  spider,
  fireflies,
  salvo,
  bouquet,
  bunpo,
  banrai,
  ukimoyo,
  henka,
  zanko,
  wabi,
  nautical,
  farfalle,
  tourbillon,
  goGetter,
  pistils,
  nobori,
  roman,
  karakusa,
  skipper,
  pillar,
  goldPlume,
  relay,
  kirameki,
  kasumi,
  parasol,
  harbourColours,
  afterglow,
  portLights,
  spangle,
  diadem,
  harbour,
  ryusei,
  silverComets,
  rubyBrocade,
  jadeCanopy,
  silverBouquets,
  frostPearls,
};
export const kinds = Object.keys(patterns);

// Keep the shape, motion and burn hooks in score order. Each bank only
// includes its own recipes. The selector is uniform across the entire draw.
export function stages(hook, ground) {
  let source = "";
  for (const [id, name] of kinds.entries()) {
    const recipe = patterns[name];
    if (Boolean(recipe.ground) === ground && recipe[hook]) {
      source += `if (kind == ${id}) {\n${recipe[hook]}\n}\n`;
    }
  }
  return source;
}
