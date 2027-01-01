import "../style.css";
import "./pendant.css";
import lib from "../../public/assets/library.json";
import rigs from "../../public/assets/lights/lights.json";
import { drawIcons, icon } from "../icons.js";
import { LETTERINGS, OFFER_BAR, SIZES } from "./specs.js";
import { CHAINS, LENGTHS } from "./chain.js";
import { FONT_URLS } from "./fonts.js";
import workerUrl from "./worker.js?worker&url";
import { PendantStudio } from "./studio.js";
import {
  MAX_LETTERS,
  describe,
  designLink,
  inches,
  readDesign,
  requestLink,
  start,
} from "./design.js";

const $ = (id) => document.getElementById(id);
const asset = (path) => import.meta.env.BASE_URL + path.slice(1);
const PREVIEW = import.meta.env.MODE === "preview";
const SMALL = matchMedia("(max-width: 700px), (pointer: coarse) and (max-height: 520px)");

const design = readDesign(location.hash, lib) ?? start();
let studio,
  made,
  missing = {},
  fits = {}, // which letterings can hold this name, plain and with diamonds
  sizes = { ok: SIZES }, // the sizes this name can be made in
  wanted = design.size; // the size last picked; a long name may need more
let latinLettering = design.lettering === "lao" ? "flowing" : design.lettering;
let hangPicked = location.hash.length > 1;

function notice(text) {
  $("notice").textContent = text;
  $("notice").hidden = !text;
}
function press(group, value) {
  for (const b of group.querySelectorAll("button"))
    b.setAttribute("aria-pressed", String(b.dataset.value === String(value)));
}
const typed = () => design.name.trim();
const specOf = (id) => LETTERINGS.find((l) => l.id === id);

/* ---------- shaping, off the main thread ---------- */
let worker;
try {
  worker = new Worker(workerUrl, { type: "module" });
} catch (e) {
  if (!PREVIEW) throw e;
  // The preview's frame can refuse a worker file, so hand it over as text.
  const code = await (await fetch(workerUrl)).text();
  worker = new Worker(URL.createObjectURL(new Blob([code], { type: "text/javascript" })));
}
worker.onerror = (e) => {
  console.error(e.message);
  notice("The pendant could not be drawn. Reload the page to try again.");
};
const waiting = new Map();
const loading = new Map();
function loadFont(id) {
  if (!loading.has(id)) {
    const work = (async () => {
      const r = await fetch(FONT_URLS[id]);
      if (!r.ok) throw Error("Font " + id + " did not load");
      const data = await r.arrayBuffer();
      const face = new FontFace("js-" + id, data.slice(0));
      document.fonts.add(await face.load());
      await new Promise((done) => {
        waiting.set(id, done);
        worker.postMessage({ id, font: data }, [data]);
      });
    })();
    loading.set(id, work);
    work.catch(() => loading.delete(id));
  }
  return loading.get(id);
}
let job = 0,
  busy = false,
  again = false,
  timer;
function rebuild(delay = 0) {
  clearTimeout(timer);
  timer = setTimeout(run, delay);
}
async function run() {
  if (busy) {
    again = true;
    return;
  }
  busy = true;
  try {
    await loadFont(design.lettering);
    worker.postMessage({ job: ++job, design: { ...design, size: wanted } });
  } catch (e) {
    busy = false;
    console.error(e);
    notice("The lettering did not load. Pick it again to retry.");
  }
}
worker.onmessage = ({ data }) => {
  if (data.loaded) {
    waiting.get(data.loaded)?.();
    waiting.delete(data.loaded);
    return;
  }
  busy = false;
  ({ missing, fits } = data);
  if (again) {
    again = false;
    run();
    return;
  }
  if (data.error) console.error(data.error);
  if (switchLettering()) return;
  made = data.outline ? data : null;
  if (data.sizes) sizes = { ...data.sizes, diamonds: data.diamonds };
  if (made) {
    design.size = made.size;
    weigh();
    studio.show(made);
  }
  studio.piece.visible = !!made;
  studio.invalidate(true);
  notice("");
  paint();
};
// Lao names use the Lao lettering. A font that lacks a letter gives way to one
// that has it, and the page says so.
function switchLettering() {
  const lost = missing[design.lettering] ?? [];
  const tooLong = !lost.length && fits[design.lettering]?.[design.diamonds] === false;
  if ((!lost.length && !tooLong) || !typed()) {
    if (design.lettering !== "lao") latinLettering = design.lettering;
    return false;
  }
  const holds = (id) => fits[id]?.[design.diamonds];
  const able = LETTERINGS.find((l) => holds(l.id));
  if (!able) {
    if (loading.size < LETTERINGS.length) {
      Promise.all(LETTERINGS.map((l) => loadFont(l.id))).then(() => rebuild());
      return true;
    }
    return false;
  }
  const from = specOf(design.lettering);
  let to = able;
  if (from.lao && holds(latinLettering)) to = specOf(latinLettering);
  swapped =
    from.lao || to.lao
      ? ""
      : tooLong
        ? `This name is too long for ${from.name}${design.diamonds === "none" ? "" : " with diamonds"} at 2 inches, so this is ${to.name}.`
        : `${from.name} doesn't have ${lost.join(" ")}, so this is ${to.name}.`;
  design.lettering = to.id;
  rebuild();
  return true;
}
let swapped = "",
  ready = false; // every lettering has loaded

// Metal weight, less the gold the stone seats remove.
function weigh() {
  const { density } = lib.metals.find((m) => m.id === design.metal);
  const seats = (made.carats * 0.2 * 1000) / 3.52;
  made.grams = ((made.area * made.thickness - seats) * density) / 1000;
}

/* ---------- drawing the page ---------- */
// Says in plain words why some sizes can't be picked.
function sizeNote(name) {
  const stones = design.diamonds !== "none",
    lettering = specOf(design.lettering);
  if (!name || sizes.diamonds !== design.diamonds) return "";
  if (!sizes.ok.length && missing[design.lettering]?.length === 0)
    return stones && Object.values(fits).some((f) => f.none)
      ? "This name is too long to hold diamonds at 2 inches. Try it without diamonds."
      : "This name is too long for a 2 inch pendant. Try a shorter one.";
  const low = sizes.ok[0],
    high = sizes.ok.at(-1);
  if (low > SIZES[0])
    return `This name needs at least ${inches(low)} ${low > 1 ? "inches" : "inch"} in ${lettering.name}${lettering.lao ? " lettering" : ""}, so ${stones ? "every stroke can hold a stone" : "the letters stay clear"}.`;
  if (sizes.high < SIZES[0]) return "A single narrow letter comes out slimmer than 3/4 inch.";
  if (high < SIZES.at(-1))
    return `Wider than ${inches(high)} ${high > 1 ? "inches" : "inch"}, this name would hang too tall.`;
  return "";
}
function paint() {
  const t = describe(design, lib, made),
    name = typed(),
    lost = missing[design.lettering] ?? [];
  for (const b of $("letterings").children) {
    const id = b.dataset.value;
    b.setAttribute("aria-pressed", String(id === design.lettering));
    const short = fits[id]?.[design.diamonds] === false;
    b.disabled = !!name && (!!missing[id]?.length || short) && id !== design.lettering;
    b.title = b.disabled && short ? "This name is too long for this lettering" : "";
    b.hidden = !!specOf(id).lao && (missing.lao?.length ?? 1) > 0 && design.lettering !== "lao";
    const text = name || "Name";
    b.firstChild.textContent = specOf(id).upper ? text.toLocaleUpperCase("en-US") : text;
  }
  press($("base"), design.base);
  press($("size"), design.size);
  for (const b of $("size").children)
    b.disabled = !!name && !sizes.ok.includes(Number(b.dataset.value));
  $("size-note").textContent = sizeNote(name);
  for (const b of $("metals").children)
    b.setAttribute("aria-pressed", String(b.dataset.metal === design.metal));
  $("metal-name").textContent = t.metal;
  press($("diamonds"), design.diamonds);
  press($("stone"), design.stone);
  $("stone").hidden = design.diamonds === "none";
  press($("chain"), design.chain);
  press($("length"), design.length);
  $("length-row").hidden = design.chain === "none";
  press($("hang"), design.hang);
  press($("rigs"), studio.rig);
  $("light-title").textContent = rigs.find((r) => r.id === studio.rig).name;

  $("name-note").textContent = !name
    ? "Type a name to see your pendant."
    : lost.length && ready
      ? `We can't show ${lost.join(" ")} here yet. Send the request and we'll draw it for you.`
      : swapped;
  $("design-title").textContent = name || "Your name";
  $("design-detail").textContent = `${t.lettering} · ${t.metal}`;
  const rows = [
    ["Lettering", t.lettering],
    ["Size", t.size],
    ["Thickness", t.thickness],
    ["Metal", t.metal],
    ["Metal weight", t.weight],
    ["Diamonds", t.diamonds],
    ["Chain", t.chain],
  ].filter(([, v]) => v);
  $("summary").replaceChildren(
    ...rows.flatMap(([k, v]) => {
      const dt = document.createElement("dt"),
        dd = document.createElement("dd");
      dt.textContent = k;
      dd.textContent = v;
      return [dt, dd];
    }),
  );
  const link = $("quote-link");
  link.setAttribute("aria-disabled", String(!name));
  if (name) link.href = requestLink(design, lib, made, lost);
  else link.removeAttribute("href");
  document.body.style.setProperty(
    "--stage-ink",
    studio.rig === "darkfield" ? "#f1f3e9" : "#223126",
  );
}
// Keep the pendant centred in the space the panel leaves.
function room() {
  const small = SMALL.matches,
    beside = small && innerWidth > innerHeight,
    panel = $("design"),
    open = !small || panel.classList.contains("mobile-open");
  const box = panel.getBoundingClientRect();
  studio.setFree({
    left: open && (!small || beside) ? box.right + 10 : 0,
    right: 0,
    top: small ? 100 : 80,
    bottom: small ? (open && !beside ? innerHeight - box.top : 120) : 90,
  });
}
function flyout(id) {
  for (const [p, toggle] of [
    ["light-panel", "light-toggle"],
    ["share-panel", "share-toggle"],
  ]) {
    $(p).hidden = p !== id;
    $(toggle).setAttribute("aria-expanded", String(p === id));
  }
  if (id) $("estimate").open = false;
}
function group(id, key, after) {
  $(id).onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    design[key] = key === "length" || key === "size" ? Number(b.dataset.value) : b.dataset.value;
    paint();
    after?.();
  };
}
function button(value, text) {
  const b = document.createElement("button");
  b.dataset.value = value;
  b.textContent = text;
  return b;
}
function bind() {
  $("name").value = design.name;
  $("name").oninput = (e) => {
    // Count letters, not code units, so accents never cost a customer length.
    const letters = [...e.target.value.normalize("NFC")];
    if (letters.length > MAX_LETTERS && !e.isComposing) {
      e.target.value = letters.slice(0, MAX_LETTERS).join("");
    }
    design.name = letters.slice(0, MAX_LETTERS).join("");
    swapped = "";
    // One or two letters hang from a single loop unless the customer chose.
    if (!hangPicked) design.hang = [...typed()].length > 2 ? "ends" : "center";
    rebuild(140);
  };
  $("name").onkeydown = (e) => {
    if (e.key === "Enter") e.target.blur();
  };
  for (const l of LETTERINGS) {
    const b = button(l.id, ""),
      show = document.createElement("b");
    show.style.fontFamily = `"js-${l.id}", serif`;
    b.append(show, l.name);
    b.hidden = !!l.lao;
    $("letterings").append(b);
  }
  group("letterings", "lettering", () => {
    swapped = "";
    rebuild();
  });
  $("base-row").hidden = !OFFER_BAR;
  group("base", "base", rebuild);
  $("size").append(...SIZES.map((n) => button(n, inches(n))));
  group("size", "size", () => {
    wanted = design.size;
    rebuild();
  });
  for (const m of lib.metals) {
    const b = document.createElement("button");
    b.dataset.metal = m.id;
    b.style.setProperty("--metal", m.color);
    b.title = m.name;
    b.setAttribute("aria-label", m.name);
    b.onclick = () => {
      design.metal = m.id;
      if (made) weigh();
      studio.setMetal(m.id);
      paint();
    };
    $("metals").append(b);
  }
  group("diamonds", "diamonds", () => {
    swapped = "";
    rebuild();
  });
  group("stone", "stone", () => studio.setStone(design.stone));
  $("chain").append(...CHAINS.map((c) => button(c.id, c.id === "none" ? "None" : c.name)));
  group("chain", "chain", () => studio.setChain(design.chain));
  $("length").append(...LENGTHS.map((n) => button(n, n)));
  group("length", "length");
  group("hang", "hang", () => {
    hangPicked = true;
    rebuild();
  });
  for (const r of rigs) {
    const b = button(r.id, "");
    b.innerHTML = '<span class="rig-mark ' + r.id + '"></span>';
    b.append(r.name);
    b.onclick = () => light(r.id);
    $("rigs").append(b);
  }
  $("azimuth").oninput = (e) => {
    studio.setAngle(+e.target.value);
    $("azimuth-v").value = e.target.value + "°";
  };
  for (const id of ["light", "share"])
    $(id + "-toggle").onclick = () => {
      $("share-feedback").textContent = "";
      $("share-url").hidden = true;
      flyout($(id + "-panel").hidden ? id + "-panel" : null);
    };
  for (const b of document.querySelectorAll("[data-close]")) b.onclick = () => flyout(null);
  $("estimate").ontoggle = () => {
    if ($("estimate").open) flyout(null);
  };
  $("stage").addEventListener("pointerdown", () => {
    flyout(null);
    $("estimate").open = false;
  });
  const sheet = (open) => {
    $("design").classList.toggle("mobile-open", open);
    $("mobile-edit").setAttribute("aria-expanded", String(open));
    room();
  };
  $("mobile-edit").onclick = () => sheet(!$("design").classList.contains("mobile-open"));
  $("fold-design").onclick = () => {
    if (SMALL.matches) return sheet(false);
    const hidden = ($("design-body").hidden = !$("design-body").hidden);
    $("design").classList.toggle("folded", hidden);
    $("fold-design").innerHTML = icon(hidden ? "plus" : "minus");
    $("fold-design").setAttribute("aria-expanded", String(!hidden));
  };
  $("spin").onclick = () => {
    studio.spin = !studio.spin;
    $("spin").setAttribute("aria-pressed", String(studio.spin));
    $("spin").innerHTML = icon(studio.spin ? "pause" : "play");
    studio.invalidate();
  };
  $("home").onclick = () => studio.reset();
  $("zoom-out").onclick = () => studio.zoom(1.16);
  $("zoom-in").onclick = () => studio.zoom(1 / 1.16);
  $("copy-design").onclick = async () => {
    const url = designLink(design);
    try {
      await navigator.clipboard.writeText(url);
      $("share-feedback").textContent = "Design link copied.";
    } catch {
      $("share-url").value = url;
      $("share-url").hidden = false;
      $("share-url").select();
      $("share-feedback").textContent = "Copy the selected link.";
    }
  };
  // The private preview runs in a frame that blocks downloads.
  $("save-image").hidden = PREVIEW;
  $("save-image").onclick = async () => {
    $("share-feedback").textContent = "Preparing image…";
    try {
      const url = URL.createObjectURL(await studio.captureImage()),
        a = document.createElement("a");
      a.href = url;
      a.download = "js-jewelry-name-pendant.png";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      $("share-feedback").textContent = "Image ready.";
    } catch {
      $("share-feedback").textContent = "Image could not be saved. Try again.";
    }
  };
  addEventListener("keydown", (e) => e.key === "Escape" && flyout(null));
  addEventListener("resize", room);
  addEventListener("hashchange", () => readDesign(location.hash, lib) && location.reload());
}
async function light(id) {
  try {
    if (await studio.setLight(id)) paint();
  } catch (e) {
    console.error(e);
    notice("Lighting failed to load. Select it again to retry.");
  }
}

drawIcons();
try {
  studio = new PendantStudio($("stage"), lib, rigs, asset);
  studio.chainStyle = design.chain;
  studio.setMetal(design.metal);
  studio.setStone(design.stone);
  bind();
  paint();
  room();
  await studio.setLight("softbox");
  await run();
  // The other letterings load once the first pendant is on its way.
  Promise.all(LETTERINGS.map((l) => loadFont(l.id))).then(
    () => {
      ready = true;
      rebuild();
    },
    (e) => console.error(e),
  );
  if (import.meta.env.DEV) window.studio = studio;
} catch (e) {
  console.error(e);
  notice("The studio could not start. Check WebGL 2 hardware acceleration and reload.");
}
