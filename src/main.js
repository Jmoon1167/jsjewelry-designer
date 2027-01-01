import "./style.css";
import { designLink, readDesign, restoreView } from "./share.js";
import lib from "../public/assets/library.json";
import rigs from "../public/assets/lights/lights.json";
import poses from "../public/assets/ring-poses.json";
import { updateEstimate, loadingEstimate } from "./estimate.js";
import { JewelryStudio } from "./studio.js";
import { drawIcons, icon } from "./icons.js";

const $ = (id) => document.getElementById(id);
drawIcons();
function notice(text) {
  $("notice").textContent = text;
  $("notice").hidden = !text;
}
const panels = [
  "styles",
  "cuts",
  "library",
  "setting-picker",
  "light-panel",
  "lens-panel",
  "share-panel",
];
function panel(id, hit = null) {
  $("cut-gem").hidden = !(
    id === "cuts" && hit?.object.userData.role === "center"
  );
  if (id) $("estimate").open = false;
  if (studio) {
    const mark = $("part-mark");
    studio.selectedPart = hit
      ? {
          object: hit.object,
          anchor: hit.object.worldToLocal(hit.point.clone()),
          mark,
        }
      : null;
    mark.hidden = !hit;
    document.body.classList.toggle("part-edit", !!hit);
    if (hit) studio.scheduleFrame();
  }
  $("gem-heading").textContent = hit
    ? ({ center: "Center stone", side: "Side stone", pave: "Pavé stone" }[
        hit.object.userData.role
      ] ?? "Gem library")
    : "Gem library";
  for (const p of panels) $(p).hidden = p !== id;
  for (const [a, b] of [
    ["library-open", "library"],
    ["styles-open", "styles"],
    ["cuts-open", "cuts"],
    ["light-toggle", "light-panel"],
    ["lens-toggle", "lens-panel"],
    ["share-toggle", "share-panel"],
  ])
    $(a).setAttribute("aria-expanded", String(b === id));
  if (id === "library") {
    $("gem-search").value = "";
    gemList();
    if (!hit && matchMedia("(pointer:fine)").matches) $("gem-search").focus();
  }
}
function togglePanel(id) {
  panel($(id).hidden ? id : null);
}
function pressed(els, fn) {
  for (const el of els) el.setAttribute("aria-pressed", String(fn(el)));
}
let studio,
  request = 0;
let target = "center";
const currentGem = () => lib.gems.find((g) => g.id === studio.state[target]);
function paint() {
  const s = studio.state,
    gem = currentGem(),
    center = lib.gems.find((g) => g.id === s.center);
  const metal = lib.metals.find((m) => m.id === s.metal),
    cut = lib.cuts.find((c) => c.id === s.cut),
    rig = rigs.find((l) => l.id === s.rig);
  pressed(
    document.querySelectorAll("[data-profile]"),
    (b) => b.dataset.profile === s.profile,
  );
  const style = lib.settings.find((st) => st.id === s.setting);
  for (const b of document.querySelectorAll("#cut-grid [data-cut]"))
    b.hidden = !!style?.cuts && !style.cuts.includes(b.dataset.cut);
  for (const row of document.querySelectorAll(".profile-row"))
    row.hidden = !!style?.collection;
  if (!loadingDesign && studio.fit) updateEstimate(studio);
  $("stone-family").textContent = gem.family;
  $("stone-name").textContent = gem.name;
  $("chip").style.setProperty("--stone", gem.color);
  $("cut-name").textContent = cut.name;
  $("cut-preview").src = "/assets/cuts/" + cut.id + ".webp";
  $("carat").value = s.carats;
  $("carat-v").value = s.carats.toFixed(2) + " ct";
  $("carat").setAttribute("aria-valuetext", $("carat-v").value);
  pressed(
    document.querySelectorAll("[data-cut]"),
    (el) => el.dataset.cut === s.cut,
  );
  pressed(
    document.querySelectorAll("[data-target]"),
    (el) => el.dataset.target === target,
  );
  $("metal-name").textContent = metal.name;
  $("picked-metal-name").textContent = metal.name;
  pressed(
    document.querySelectorAll("[data-picked-metal]"),
    (el) => el.dataset.pickedMetal === s.metal,
  );
  $("light-title").textContent = rig.name;
  $("light-toggle").setAttribute("aria-label", "Lighting, " + rig.name);
  document.querySelector('[data-target="accent"]').disabled =
    !studio.stones.some((stone) => stone.userData.role !== "center");
  $("design-title").textContent =
    center.name +
    " " +
    (s.setting === "trilogy"
      ? "trilogy"
      : lib.settings
          .find((setting) => setting.id === s.setting)
          .name.toLowerCase());
  $("design-detail").textContent = cut.name + " cut · " + metal.name;
  $("focus-label").textContent =
    studio.focusRole === "center" ? "Center stone" : "Picked surface";
  $("style-name").textContent = lib.settings.find(
    (st) => st.id === s.setting,
  ).name;
  $("style-preview").src = "/assets/styles/" + s.setting + ".webp";
  document.body.style.setProperty(
    "--stage-ink",
    s.rig === "darkfield" ? "#f1f3e9" : "#223126",
  );
  pressed(
    document.querySelectorAll("[data-setting]"),
    (el) => el.dataset.setting === s.setting,
  );
  pressed(
    document.querySelectorAll("[data-metal]"),
    (el) => el.dataset.metal === s.metal,
  );
  pressed(
    document.querySelectorAll("[data-rig]"),
    (el) => el.dataset.rig === s.rig,
  );
  pressed(
    document.querySelectorAll("button[data-tool]"),
    (el) => el.dataset.tool === s.tool,
  );
  $("spin").setAttribute("aria-pressed", String(s.spin));
  $("spin").innerHTML = icon(s.spin ? "pause" : "play");
}
function chooseGem(g) {
  const s = studio.state;
  const pickedAccent = target === "accent" && studio.selectedPart;
  if (pickedAccent) studio.accentOverrides.set(pickedAccent.object.name, g.id);
  else if (target === "accent") studio.accentOverrides.clear();
  studio.setGems(
    target === "center" ? g.id : s.center,
    target === "accent" && !pickedAccent ? g.id : s.accent,
  );
  panel(null);
  paint();
  $("library-open").focus();
}
function gemList() {
  const q = $("gem-search").value.trim().toLowerCase();
  const list = lib.gems.filter((g) =>
    (g.name + " " + g.family).toLowerCase().includes(q),
  );
  const selectedId =
    studio.accentOverrides.get(studio.selectedPart?.object.name) ??
    studio.state[target];
  pressed(
    document.querySelectorAll("[data-quick-gem]"),
    (b) => b.dataset.quickGem === selectedId,
  );
  const buttons = list.map((g) => {
    const el = document.createElement("button");
    el.className = "gem-option";
    el.dataset.gem = g.id;
    el.setAttribute(
      "aria-pressed",
      String(
        (studio.accentOverrides.get(studio.selectedPart?.object.name) ??
          studio.state[target]) === g.id,
      ),
    );
    const sw = document.createElement("span");
    sw.className = "facet-chip";
    sw.style.setProperty("--stone", g.color);
    const family = document.createElement("small");
    family.textContent = g.family;
    el.append(sw, document.createTextNode(g.name), family);
    el.onclick = () => chooseGem(g);
    return el;
  });
  $("gem-list").replaceChildren(...buttons);
  $("gem-count").textContent =
    list.length + " of " + lib.gems.length + " stones";
}
let loadingDesign = false;
async function design(setting, cut) {
  // JS Jewelry designs are made for specific center shapes.
  const only = lib.settings.find((st) => st.id === setting)?.cuts;
  if (only && !only.includes(cut)) cut = only[0];
  loadingDesign = true;
  loadingEstimate();
  const token = ++request;
  $("share-toggle").disabled = true;
  $("try-on").disabled = true;
  notice("Loading setting…");
  try {
    if ((await studio.setDesign(setting, cut)) && token === request) {
      if (!studio.stones.some((stone) => stone.userData.role !== "center"))
        target = "center";
      loadingDesign = false;
      paint();
      notice("");
    }
  } catch (e) {
    if (token === request) {
      loadingDesign = false;
      paint();
      notice("Setting failed to load. Select it again to retry.");
    }
    console.error(e);
  } finally {
    if (token === request)
      $("try-on").disabled = $("share-toggle").disabled = !studio.model;
  }
}
let lightRequest = 0;
async function light(id) {
  const token = ++lightRequest;
  try {
    if ((await studio.setLight(id)) && token === lightRequest) {
      paint();
      notice("");
    }
  } catch (e) {
    if (token === lightRequest)
      notice("Lighting failed to load. Select it again to retry.");
    console.error(e);
  }
}
function tool(mode) {
  studio.setTool(mode);
  if (mode === "focus" && !studio.state.aperture) {
    $("dof").value = 38;
    $("dof").dispatchEvent(new Event("input"));
  }
  paint();
}
let trySession = null,
  tryOpening = false;
async function startTryOn() {
  if (tryOpening || trySession) return;
  tryOpening = true;
  try {
    const { TryOn } = await import("./try-on.js");
    panel(null);
    $("design").classList.remove("mobile-open");
    trySession = new TryOn(studio, () => {
      trySession = null;
      $("try-on").focus({ preventScroll: true });
    });
    tryOpening = false;
    await trySession.start();
  } catch (e) {
    console.error(e);
    notice("Try-on could not load. Tap Try on to retry.");
  } finally {
    tryOpening = false;
  }
}
function bind() {
  $("share-toggle").onclick = () => {
    $("share-feedback").textContent = "";
    $("share-url").hidden = true;
    togglePanel("share-panel");
  };
  $("copy-design").onclick = async () => {
    const url = designLink(studio);
    try {
      await navigator.clipboard.writeText(url);
      $("share-feedback").textContent = "Design link copied.";
    } catch {
      const input = $("share-url");
      input.value = url;
      input.hidden = false;
      input.select();
      $("share-feedback").textContent = "Copy the selected link.";
    }
  };
  $("save-image").onclick = async () => {
    const button = $("save-image");
    button.disabled = true;
    $("share-feedback").textContent = "Preparing image�";
    try {
      const name = studio.state.setting + "-" + studio.state.cut,
        blob = await studio.captureImage();
      const url = URL.createObjectURL(blob),
        link = document.createElement("a");
      link.href = url;
      link.download = "js-jewelry-" + name + ".png";
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      $("share-feedback").textContent = "Image ready.";
    } catch {
      $("share-feedback").textContent = "Image could not be saved. Try again.";
    } finally {
      button.disabled = false;
    }
  };
  $("try-on").onclick = startTryOn;
  $("try-close").onclick = () => trySession?.close();
  $("try-retry").onclick = () => {
    trySession?.close();
    startTryOn();
  };
  $("cut-gem").onclick = () => {
    const selected = studio.selectedPart;
    const hit = selected && {
      object: selected.object,
      point: selected.object.localToWorld(selected.anchor.clone()),
    };
    target = "center";
    panel("library", hit);
  };
  for (const b of document.querySelectorAll("[data-profile]"))
    b.onclick = () => {
      studio.setProfile(b.dataset.profile);
      paint();
    };
  $("picked-styles").onclick = () => panel("styles");
  studio.onPart = (hit, pointer) => {
    document.body.classList.add("part-used");
    const role = hit.object.userData.role;
    const metal = role === "band" || role === "head";
    if (!metal) target = role === "center" ? "center" : "accent";
    paint();
    const cutPicker =
      role === "center" &&
      (pointer === "touch" || matchMedia("(max-width:700px)").matches);
    panel(metal ? "setting-picker" : cutPicker ? "cuts" : "library", hit);
  };
  for (const [id, label] of [
    ["lab-diamond", "Lab diamond"],
    ["natural-diamond", "Natural"],
    ["moissanite", "Moissanite"],
    ["blue-sapphire", "Sapphire"],
    ["ruby", "Ruby"],
    ["emerald", "Emerald"],
  ]) {
    const gem = lib.gems.find((g) => g.id === id);
    const button = document.createElement("button");
    button.dataset.quickGem = id;
    const swatch = document.createElement("span");
    swatch.className = "facet-chip";
    swatch.style.setProperty("--stone", gem.color);
    button.append(swatch, label);
    button.title = gem.name;
    button.onclick = () => chooseGem(gem);
    $("quick-gems").append(button);
  }
  for (const st of lib.settings) {
    const b = document.createElement("button");
    b.dataset.setting = st.id;
    const im = document.createElement("img");
    im.src = "/assets/styles/" + st.id + ".webp";
    im.alt = "";
    im.loading = "lazy";
    b.append(im);
    b.append(st.name);
    b.onclick = () => {
      panel(null);
      design(st.id, studio.state.cut);
      $("styles-open").focus();
    };
    $("settings").append(b);
  }
  for (const cut of lib.cuts) {
    const b = document.createElement("button");
    const im = document.createElement("img");
    im.src = "/assets/cuts/" + cut.id + ".webp";
    im.alt = "";
    b.dataset.cut = cut.id;
    b.append(im, cut.name);
    b.onclick = () => {
      panel(null);
      design(studio.state.setting, cut.id);
      $("cuts-open").focus({ preventScroll: true });
    };
    $("cut-grid").append(b);
  }
  for (const m of lib.metals) {
    const b = document.createElement("button");
    b.dataset.metal = m.id;
    b.style.setProperty("--metal", m.color);
    b.title = m.name;
    b.setAttribute("aria-label", m.name);
    b.onclick = () => {
      studio.setMetal(m.id);
      paint();
    };
    $("metals").append(b);
    const picked = b.cloneNode(true);
    delete picked.dataset.metal;
    picked.dataset.pickedMetal = m.id;
    picked.onclick = () => {
      studio.setMetal(m.id);
      panel(null);
      paint();
    };
    $("picked-metals").append(picked);
  }
  for (const r of rigs) {
    const b = document.createElement("button");
    b.dataset.rig = r.id;
    b.innerHTML = '<span class="rig-mark ' + r.id + '"></span>';
    b.append(r.name);
    b.onclick = () => light(r.id);
    $("rigs").append(b);
  }
  $("cuts-open").onclick = () => togglePanel("cuts");
  for (const b of document.querySelectorAll("[data-target]")) {
    b.onclick = () => {
      target = b.dataset.target;
      paint();
    };
  }
  $("carat").oninput = (e) => {
    studio.setCarats(Number(e.target.value));
    if (!loadingDesign && studio.fit) updateEstimate(studio);
    $("carat-v").value = studio.state.carats.toFixed(2) + " ct";
    e.target.setAttribute("aria-valuetext", $("carat-v").value);
  };
  $("gem-search").oninput = gemList;
  $("styles-open").onclick = () => togglePanel("styles");
  $("library-open").onclick = () => togglePanel("library");
  $("light-toggle").onclick = () => togglePanel("light-panel");
  $("lens-toggle").onclick = () => togglePanel("lens-panel");
  for (const el of document.querySelectorAll("[data-close]"))
    el.onclick = () => panel(null);
  $("fold-design").onclick = () => {
    if (
      matchMedia(
        "(max-width: 700px), (pointer: coarse) and (max-height: 520px)",
      ).matches
    ) {
      $("design").classList.remove("mobile-open");
    } else {
      const hidden = ($("design-body").hidden = !$("design-body").hidden);
      $("design").classList.toggle("folded", hidden);
      $("fold-design").innerHTML = icon(hidden ? "plus" : "minus");
      $("fold-design").setAttribute("aria-expanded", String(!hidden));
    }
  };
  $("mobile-edit").onclick = () => {
    panel(null);
    $("design").classList.toggle("mobile-open");
    $("design-body").hidden = false;
  };
  for (const el of document.querySelectorAll("button[data-tool]"))
    el.onclick = () => tool(el.dataset.tool);
  $("stage").addEventListener("pointerdown", () => {
    panel(null);
    $("estimate").open = false;
    $("design").classList.remove("mobile-open");
  });
  $("pick-focus").onclick = () => {
    tool("focus");
    panel(null);
  };
  $("center-focus").onclick = () => {
    studio.focusCenter();
    paint();
  };
  $("azimuth").oninput = (e) => {
    studio.setAngle(+e.target.value);
    $("azimuth-v").value = e.target.value + "°";
  };
  $("exposure").oninput = (e) => {
    studio.setExposure(2 ** +e.target.value);
    $("exposure-v").value = (+e.target.value).toFixed(1) + " EV";
  };
  $("sparkle").oninput = (e) => {
    studio.lens.sparkle = Number(e.target.value) / 100;
    $("sparkle-v").value = e.target.value + "%";
    studio.invalidate();
  };
  $("dof").oninput = (e) => {
    studio.state.aperture = +e.target.value / 100;
    $("dof-v").value = +e.target.value ? e.target.value + "%" : "Off";
    studio.invalidate();
  };
  $("spin").onclick = () => {
    studio.state.spin = !studio.state.spin;
    tool("orbit");
  };
  $("home").onclick = () => {
    studio.reset();
    tool("orbit");
  };
  $("zoom-out").onclick = () => studio.zoom(1.16);
  $("zoom-in").onclick = () => studio.zoom(1 / 1.16);
  window.addEventListener("keydown", (e) => {
    if (trySession) {
      if (e.key === "Escape") trySession.close();
      return;
    }
    if (e.key === "Escape") {
      panel(null);
      $("design").classList.remove("mobile-open");
      tool("orbit");
      return;
    }
    if (
      /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey
    )
      return;
    if (e.code === "Space" && e.target.tagName !== "BUTTON") {
      e.preventDefault();
      $("spin").click();
    }
    if (e.code === "Home") {
      e.preventDefault();
      $("home").click();
    }
    const mode = { o: "orbit", m: "move", f: "focus" }[e.key.toLowerCase()];
    if (mode) tool(mode);
  });
}
try {
  studio = new JewelryStudio(
    $("stage"),
    lib,
    rigs,
    poses,
    (f) => ($("perf").textContent = Math.round(f) + " FPS"),
    (s) => ($("focus-label").textContent = s),
  );
  const shared = readDesign(location.hash, lib, rigs);
  if (shared) {
    for (const key of [
      "setting",
      "cut",
      "profile",
      "carats",
      "center",
      "accent",
      "metal",
      "rig",
      "rotation",
      "exposure",
      "aperture",
    ])
      if (shared[key] !== undefined) studio.state[key] = shared[key];
    studio.lens.sparkle = shared.sparkle ?? studio.lens.sparkle;
  }
  window.addEventListener("hashchange", (event) => {
    if (
      [event.oldURL, event.newURL].some(
        (url) =>
          new URLSearchParams(new URL(url).hash.slice(1)).get("v") === "1",
      )
    )
      location.reload();
  });
  bind();
  loadingEstimate();
  paint();
  const only = lib.settings.find((st) => st.id === studio.state.setting)?.cuts;
  if (only && !only.includes(studio.state.cut)) studio.state.cut = only[0];
  await Promise.all([
    studio.setLight(studio.state.rig),
    studio.setDesign(studio.state.setting, studio.state.cut),
  ]);
  paint();
  if (shared) {
    restoreView(studio, shared);
    for (const [id, value] of [
      ["azimuth", studio.state.rotation],
      ["exposure", Math.log2(studio.state.exposure)],
      ["sparkle", studio.lens.sparkle * 100],
      ["dof", studio.state.aperture * 100],
    ]) {
      $(id).value = value;
      $(id).dispatchEvent(new Event("input"));
    }
    paint();
  }
  $("share-toggle").disabled = $("try-on").disabled = false;
  notice("");
} catch (e) {
  console.error(e);
  updateEstimate(null);
  notice(
    "The studio could not start. Check WebGL 2 hardware acceleration and reload.",
  );
}
