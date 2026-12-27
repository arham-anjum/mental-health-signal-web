const API_URL = "http://127.0.0.1:8000/predict";
const GEO_URL = "https://ipapi.co/json/";
const GAUGE_ARC_LENGTH = 314;
const LINKEDIN_ICON_URL = "https://upload.wikimedia.org/wikipedia/commons/8/81/LinkedIn_icon.svg";
const DANGER_SCORE_THRESHOLD = 4.0;
const CAUTION_SCORE_THRESHOLD = 6.0;
const MIN_API_AGE = 10;

const MEDICAL_DISCLAIMER_SHORT =
  "AI wellness estimate only — not a medical test, diagnosis, or therapy.";
const MEDICAL_DISCLAIMER_FOOTER =
  "Disclaimer: Mental Health Signal uses AI/statistical modeling for informational reflection only. It is not a professional medical test, diagnosis, or treatment, and creates no clinician–patient relationship. If you are in distress or at risk, seek licensed care or local emergency services.";

const ALLOWED_COUNTRIES = [
  "Australia", "Canada", "France", "Germany", "India",
  "Mexico", "Other", "Pakistan", "Turkey", "UK", "USA"
];

const COUNTRY_META = {
  Australia: { code: "au", label: "Australia" },
  Canada: { code: "ca", label: "Canada" },
  France: { code: "fr", label: "France" },
  Germany: { code: "de", label: "Germany" },
  India: { code: "in", label: "India" },
  Mexico: { code: "mx", label: "Mexico" },
  Pakistan: { code: "pk", label: "Pakistan" },
  Turkey: { code: "tr", label: "Turkey" },
  UK: { code: "gb", label: "UK" },
  USA: { code: "us", label: "USA" },
  Other: { code: "un", label: "Other" }
};

const COUNTRY_ALIASES = {
  pk: "Pakistan",
  pak: "Pakistan",
  "islamic republic of pakistan": "Pakistan",
  us: "USA",
  usa: "USA",
  "united states": "USA",
  "united states of america": "USA",
  gb: "UK",
  uk: "UK",
  "united kingdom": "UK",
  "great britain": "UK"
};

const DEFAULT_FORM_VALUES = {
  age: 0,
  gender: "Male",
  country: "Other",
  academic_level: "Undergraduate",
  most_used_platform: "YouTube",
  purpose_of_use: "Education",
  avg_daily_usage_hours: 0,
  daily_unlocks: 0,
  study_hours: 0,
  physical_activity_hours: 0,
  sleep_hours_per_night: 0,
  stress_level: "Low"
};

const PRESETS = {
  balanced: {
    age: 18, gender: "Male", academic_level: "Undergraduate",
    most_used_platform: "WhatsApp", purpose_of_use: "Education",
    avg_daily_usage_hours: 3.0, daily_unlocks: 55,
    study_hours: 4.5, physical_activity_hours: 0.8,
    sleep_hours_per_night: 7.5, stress_level: "Low"
  },
  exam: {
    age: 20, gender: "Male", academic_level: "Undergraduate",
    most_used_platform: "YouTube", purpose_of_use: "Education",
    avg_daily_usage_hours: 5.2, daily_unlocks: 95,
    study_hours: 7.5, physical_activity_hours: 0.3,
    sleep_hours_per_night: 5.5, stress_level: "High"
  },
  burnout: {
    age: 19, gender: "Female", academic_level: "Undergraduate",
    most_used_platform: "TikTok", purpose_of_use: "Entertainment",
    avg_daily_usage_hours: 9.5, daily_unlocks: 180,
    study_hours: 2.0, physical_activity_hours: 0.0,
    sleep_hours_per_night: 4.5, stress_level: "Very High"
  }
};

const THEME_PRESETS = {
  arham:   { cyan: "#00DDF5", pine: "#006F78", deep: "#0B1D2B" },
  rose:    { cyan: "#FB7185", pine: "#BE123C", deep: "#2B0914" },
  pink:    { cyan: "#F472B6", pine: "#DB2777", deep: "#2A0B1E" },
  emerald: { cyan: "#2DD4BF", pine: "#0F766E", deep: "#0C2424" },
  amber:   { cyan: "#FBBF24", pine: "#B45309", deep: "#261A0D" },
  slate:   { cyan: "#38BDF8", pine: "#0369A1", deep: "#0F172A" }
};

const APPEARANCE_KEY = "mhs_appearance";
const SPARKLES_KEY = "mhs_sparkles_enabled";
const SOUND_KEY = "mhs_dialog_sound_enabled";
const BEST_SCORE_KEY = "mhs_best_score";
const GLOW_KEY = "mhs_glow_intensity";
const systemThemeMq = window.matchMedia("(prefers-color-scheme: dark)");

let mhsGuardTimer = null;
let mhsGuardObserver = null;
let mhsIsApplyingGuard = false;
let sparkleRafId = null;

const DAILY_HOUR_IDS = [
  "avg_daily_usage_hours",
  "study_hours",
  "physical_activity_hours",
  "sleep_hours_per_night"
];

const layoutEl = document.querySelector(".layout");
const form = document.getElementById("predict-form");
const submitBtn = document.getElementById("submit-btn");
const formResetBtn = document.getElementById("form-reset-btn");
const countryInput = document.getElementById("country");
const countryHint = document.getElementById("country-map-hint");
const detectLocBtn = document.getElementById("detect-loc-btn");

const stressGroup = document.getElementById("stress_level_group");
const stressHidden = document.getElementById("stress_level");
const stressButtons = stressGroup ? Array.from(stressGroup.querySelectorAll(".seg-btn")) : [];

const payloadPreview = document.getElementById("payload-preview");
const copyPayloadBtn = document.querySelector("[data-copy-payload]");
const breakdownList = document.getElementById("breakdown-list");
const sourcePill = document.getElementById("source-pill");

const resetBtn = document.getElementById("reset-btn");
const errorRetryBtn = document.getElementById("error-retry-btn");
const errorIdleBtn = document.getElementById("error-idle-btn");
const errorCopy = document.getElementById("error-copy");

const modeAutoBtn = document.getElementById("mode-auto");
const modeFormulaBtn = document.getElementById("mode-heuristic");

const states = {
  idle: document.getElementById("state-idle"),
  loading: document.getElementById("state-loading"),
  result: document.getElementById("state-result"),
  error: document.getElementById("state-error")
};

function formatApiErrorReason(err) {
  const raw = String(err?.message || "API unreachable");
  if (err?.name === "AbortError") return "API timeout";

  const statusMatch = raw.match(/^API\s+(\d+):\s*(.+)$/);
  if (!statusMatch) return raw.slice(0, 80);

  const [, status, body] = statusMatch;
  if (status === "422") {
    try {
      const parsed = JSON.parse(body);
      if (Array.isArray(parsed) && parsed.length) {
        const fields = parsed
          .map((item) => item?.loc?.[item.loc.length - 1])
          .filter(Boolean);
        if (fields.length) return `invalid ${fields.join(", ")}`;
      }
    } catch { /* ignore JSON parse failure */ }
    return "invalid input";
  }

  return `API ${status}`;
}

function ensureMedicalDisclaimers() {
  const resultState = document.getElementById("state-result");
  if (resultState) {
    let note = document.getElementById("medical-disclaimer");
    if (!note) {
      note = document.createElement("p");
      note.id = "medical-disclaimer";
      note.className = "disclaimer-note";
      note.setAttribute("role", "note");
      note.textContent = MEDICAL_DISCLAIMER_SHORT;
      const anchor = document.getElementById("score-delta") || document.getElementById("score-context");
      if (anchor?.parentElement) anchor.parentElement.insertBefore(note, anchor.nextSibling);
      else resultState.appendChild(note);
    } else {
      note.textContent = MEDICAL_DISCLAIMER_SHORT;
    }
  }

  const footer = document.querySelector(".site-footer");
  if (footer && !footer.querySelector(".footer-disclaimer")) {
    const p = document.createElement("p");
    p.className = "footer-disclaimer";
    p.textContent = MEDICAL_DISCLAIMER_FOOTER;
    footer.appendChild(p);
  }
}

// --- Score Predictor Modal Dialog Controller ---
const resultPanel = document.querySelector(".result-panel");
let resultModalBackdrop = null;
let resultModalCloseBtn = null;
let resultPanelHomeParent = null;
let resultPanelHomeNext = null;

function setHasScoreDocked(active) {
  layoutEl?.classList.toggle("has-score", Boolean(active));
}

function anyOverlayOpen() {
  const stepBackdrop = document.getElementById("step-dialog-backdrop");
  const stepOpen = stepBackdrop && !stepBackdrop.hidden;
  const resultOpen = resultModalBackdrop && !resultModalBackdrop.hidden;
  return Boolean(stepOpen || resultOpen);
}

function ensureResultModal() {
  if (!resultPanel) return null;

  if (!resultModalBackdrop) {
    resultPanelHomeParent = resultPanel.parentElement;
    resultPanelHomeNext = resultPanel.nextElementSibling;

    resultModalBackdrop = document.createElement("div");
    resultModalBackdrop.id = "result-modal-backdrop";
    resultModalBackdrop.className = "result-modal-backdrop";
    resultModalBackdrop.hidden = true;
    resultModalBackdrop.setAttribute("role", "dialog");
    resultModalBackdrop.setAttribute("aria-modal", "true");
    resultModalBackdrop.setAttribute("aria-label", "Mental Health Signal Score");

    resultModalCloseBtn = document.createElement("button");
    resultModalCloseBtn.type = "button";
    resultModalCloseBtn.className = "result-modal-close";
    resultModalCloseBtn.setAttribute("aria-label", "Close score dialog");
    resultModalCloseBtn.innerHTML = `<span class="mi" aria-hidden="true">close</span>`;
    resultModalCloseBtn.addEventListener("click", () => closeResultModal(true, true));

    resultModalBackdrop.addEventListener("click", (e) => {
      if (e.target === resultModalBackdrop) closeResultModal(true, true);
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && resultModalBackdrop && !resultModalBackdrop.hidden) {
        e.preventDefault();
        closeResultModal(true, true);
      }
    });

    document.body.appendChild(resultModalBackdrop);
  }
  return resultModalBackdrop;
}

function openResultModal() {
  const backdrop = ensureResultModal();
  if (!backdrop || !resultPanel) return;
  ensureMedicalDisclaimers();
  closeAllDropdowns();
  setHasScoreDocked(true);
  if (resultPanel.parentElement !== backdrop) {
    resultPanel.prepend(resultModalCloseBtn);
    backdrop.appendChild(resultPanel);
  }
  resultPanel.classList.add("is-modal-open");
  backdrop.hidden = false;
  document.body.style.overflow = "hidden";
  if (typeof mhsScheduleContrastGuard === "function") setTimeout(mhsScheduleContrastGuard, 60);
  playChime("reveal");
}

function closeResultModal(restoreFocus = false, withSound = false) {
  const wasOpen = Boolean(resultModalBackdrop && !resultModalBackdrop.hidden);
  if (resultModalBackdrop && resultPanel) {
    resultModalBackdrop.hidden = true;
    resultPanel.classList.remove("is-modal-open");
    resultModalCloseBtn?.remove();

    if (resultPanelHomeParent && resultPanel.parentElement === resultModalBackdrop) {
      if (resultPanelHomeNext && resultPanelHomeNext.parentElement === resultPanelHomeParent) {
        resultPanelHomeParent.insertBefore(resultPanel, resultPanelHomeNext);
      } else {
        resultPanelHomeParent.appendChild(resultPanel);
      }
    }
  }

  if (!anyOverlayOpen()) {
    document.body.style.overflow = "";
  }
  if (wasOpen && withSound) {
    playResetPopSound();
  }
  if (restoreFocus) submitBtn?.focus({ preventScroll: true });
}

// --- Dopamine Layer: Web Audio Micro-Chimes ---
let soundEnabled = localStorage.getItem(SOUND_KEY) === "true";
let audioCtx = null;

function getConfiguredSoundGain() {
  const raw = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--mhs-sound-gain"));
  return Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : 0.6;
}

function playChime(type = "tick") {
  if (!soundEnabled || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === "suspended") audioCtx.resume();

    const gainScale = getConfiguredSoundGain();
    if (gainScale <= 0) return;

    const now = audioCtx.currentTime;
    const notes = {
      tick:    [{ f: 520, d: 0.045, v: 0.035 }],
      section: [{ f: 523.25, d: 0.07, v: 0.04 }, { f: 659.25, d: 0.11, v: 0.04, t: 0.06 }],
      reveal:  [{ f: 523.25, d: 0.14, v: 0.045 }, { f: 659.25, d: 0.16, v: 0.045, t: 0.07 }, { f: 783.99, d: 0.24, v: 0.05, t: 0.14 }],
      warn:    [{ f: 290, d: 0.12, v: 0.035 }]
    }[type] || [];

    notes.forEach(({ f, d, v, t = 0 }) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      const peak = Math.max(0.0002, v * gainScale);
      osc.type = "sine";
      osc.frequency.setValueAtTime(f, now + t);
      gain.gain.setValueAtTime(0.0001, now + t);
      gain.gain.exponentialRampToValueAtTime(peak, now + t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + t + d);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + t);
      osc.stop(now + t + d + 0.02);
    });
  } catch { /* ignore audio restrictions */ }
}

function playResetPopSound() {
  if (!soundEnabled || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === "suspended") audioCtx.resume();

    const gainScale = getConfiguredSoundGain();
    if (gainScale <= 0) return;

    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(540, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.16);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.07 * gainScale), now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  } catch { /* ignore audio restrictions */ }
}

// Smart Form UI nodes (auto-created if not present in HTML)
function ensureSmartUiNodes() {
  let banner = document.getElementById("smart-form-banner");
  let budget = document.getElementById("day-budget-readout");

  if (form && (!banner || !budget)) {
    const bar = document.createElement("div");
    bar.id = "smart-form-bar";
    bar.style.cssText =
      "display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin:10px 0 6px;font-size:12px;";

    if (!budget) {
      budget = document.createElement("span");
      budget.id = "day-budget-readout";
      budget.style.cssText = "opacity:0.85;font-variant-numeric:tabular-nums;";
      bar.appendChild(budget);
    }

    if (!banner) {
      banner = document.createElement("div");
      banner.id = "smart-form-banner";
      banner.hidden = true;
      banner.setAttribute("role", "status");
      banner.style.cssText =
        "flex:1 1 100%;padding:8px 10px;border-radius:8px;border:1px solid rgba(0,221,245,0.35);background:rgba(11,29,43,0.72);color:#F4F8FC;";
      bar.appendChild(banner);
    }

    const anchor = submitBtn?.closest(".form-actions") || submitBtn?.parentElement;
    if (anchor) anchor.parentElement.insertBefore(bar, anchor);
    else form.appendChild(bar);
  }

  return { banner, budget };
}

const { banner: smartBanner, budget: budgetReadout } = ensureSmartUiNodes();

// Result warning banner (auto-created inside #state-result if absent)
function ensureResultWarningNode() {
  const resultState = document.getElementById("state-result");
  if (!resultState) return null;

  let warnEl = document.getElementById("score-warning");
  if (!warnEl) {
    warnEl = document.createElement("div");
    warnEl.id = "score-warning";
    warnEl.setAttribute("role", "alert");
    warnEl.hidden = true;
    warnEl.style.cssText =
      "margin:10px 0 8px;padding:9px 12px;border-radius:10px;font-size:12px;line-height:1.4;" +
      "border:1px solid rgba(251,113,133,0.75);background:rgba(127,29,29,0.36);color:#FFE4E6;";

    const anchor = document.getElementById("score-context") || document.getElementById("breakdown-list");
    if (anchor?.parentElement) anchor.parentElement.insertBefore(warnEl, anchor.nextSibling);
    else resultState.appendChild(warnEl);
  }
  return warnEl;
}

function setResultDangerState(level = "none", message = "") {
  const panel = document.querySelector(".result-panel");
  const resultState = document.getElementById("state-result");
  const warnEl = ensureResultWarningNode();

  const isDanger = level === "danger";
  const isCaution = level === "warn";

  [panel, resultState].forEach((el) => {
    if (!el) return;
    el.classList.toggle("is-danger", isDanger);
    el.classList.toggle("is-caution", isCaution);
    el.dataset.signalState = level;

    el.style.background = "";
    el.style.borderColor = "";
    el.style.boxShadow = "";
  });

  if (warnEl) {
    if (!isDanger) {
      warnEl.hidden = true;
      warnEl.textContent = "";
    } else {
      warnEl.hidden = false;
      warnEl.style.borderColor = "rgba(251, 113, 133, 0.85)";
      warnEl.style.background = "rgba(127, 29, 29, 0.42)";
      warnEl.style.color = "#FFE4E6";
      warnEl.textContent = message;
    }
  }

  refreshDialTheme();
}

let predictionMode = "formula";
let isSubmitting = false;
let isDetectingGeo = false;
let lastPayload = null;
let activeController = null;
let activeGeoController = null;

let previousScore = null;
let lastRenderedScore = null;
let scanCount = Number(localStorage.getItem("mhs_scan_count") || "0");
let bestScore = Number(localStorage.getItem(BEST_SCORE_KEY) || "0");
let scoreRafId = null;

let sparklesEnabled = localStorage.getItem(SPARKLES_KEY) === "true";

function getGaugePalette(score) {
  if (score < DANGER_SCORE_THRESHOLD) {
    return { start: "#7F1D1D", mid: "#E11D48", end: "#FB7185", accent: "#FB7185", soft: "rgba(251, 113, 133, 0.55)" };
  }
  if (score >= 7.5) {
    return { start: "#006F78", mid: "#00DDF5", end: "#F4F8FC", accent: "#38BDF8", soft: "rgba(0, 221, 245, 0.55)" };
  }
  if (score >= DANGER_SCORE_THRESHOLD) {
    return { start: "#0B1D2B", mid: "#006F78", end: "#00DDF5", accent: "#00DDF5", soft: "rgba(0, 221, 245, 0.35)" };
  }
  return { start: "#050B12", mid: "#006F78", end: "#00A8B8", accent: "#48C9D8", soft: "rgba(0, 168, 184, 0.5)" };
}

function applyGaugePalette(palette) {
  const panel = document.querySelector(".result-panel");
  if (panel) {
    panel.style.setProperty("--gauge-accent", palette.accent);
    panel.style.setProperty("--gauge-accent-soft", palette.soft);
  }
  const stops = document.querySelectorAll("#gaugeGradient stop");
  if (stops.length >= 3) {
    stops[0].setAttribute("stop-color", palette.start);
    stops[1].setAttribute("stop-color", palette.mid);
    stops[2].setAttribute("stop-color", palette.end);
  }
}

function refreshDialTheme() {
  const panel = document.querySelector(".result-panel");
  if (!panel) return;
  const rootStyle = getComputedStyle(document.documentElement);
  const activeCyan = rootStyle.getPropertyValue("--cyan").trim() || "#00DDF5";
  const activePine = rootStyle.getPropertyValue("--pine").trim() || "#006F78";

  const isDanger = panel.classList.contains("is-danger");

  if (isDanger) {
    panel.style.setProperty("--dial-surface", "#240912");
    panel.style.setProperty("--dial-accent-surface", "#7F1D1D");
    applyGaugePalette(getGaugePalette(lastRenderedScore ?? DANGER_SCORE_THRESHOLD - 0.1));
    return;
  }

  panel.style.setProperty("--dial-surface", "#0B1D2B");
  panel.style.setProperty("--dial-accent-surface", "#050B12");

  const isDefaultTheme =
    activeCyan.toLowerCase() === "#00ddf5" &&
    activePine.toLowerCase() === "#006f78";

  if (lastRenderedScore === null) {
    applyGaugePalette({ start: "#0B1D2B", mid: activePine, end: activeCyan, accent: activeCyan, soft: `${activeCyan}55` });
    return;
  }
  applyGaugePalette(
    isDefaultTheme
      ? getGaugePalette(lastRenderedScore)
      : { start: "#0B1D2B", mid: activePine, end: activeCyan, accent: activeCyan, soft: `${activeCyan}66` }
  );
}

function getEffectiveAppearance(mode) {
  if (mode === "dark" || mode === "light") return mode;
  return systemThemeMq.matches ? "dark" : "light";
}

function applyAppearance(mode = "system") {
  const normalized = ["system", "light", "dark"].includes(mode) ? mode : "system";
  const effective = getEffectiveAppearance(normalized);
  document.documentElement.dataset.appearance = effective;
  document.documentElement.dataset.appearanceMode = normalized;
  document.documentElement.style.setProperty(
    "--fx-highlight",
    effective === "light" ? "var(--pine-deep, #0B1D2B)" : "#F4F8FC"
  );
  localStorage.setItem(APPEARANCE_KEY, normalized);
  document.querySelectorAll(".theme-mode-btn").forEach((btn) => {
    const isActive = btn.dataset.appearance === normalized;
    btn.classList.toggle("active", isActive);
    btn.setAttribute("aria-pressed", String(isActive));
  });
  refreshDialTheme();
  if (typeof mhsScheduleContrastGuard === "function") mhsScheduleContrastGuard();
}

function parseHexRgb(hex) {
  if (!hex || typeof hex !== "string") return { r: 11, g: 29, b: 43 };
  const clean = hex.replace("#", "").trim();
  const full = clean.length === 3
    ? clean.split("").map((c) => c + c).join("")
    : clean.padEnd(6, "0").slice(0, 6);
  return {
    r: parseInt(full.slice(0, 2), 16) || 0,
    g: parseInt(full.slice(2, 4), 16) || 0,
    b: parseInt(full.slice(4, 6), 16) || 0
  };
}

function relativeLuminance({ r, g, b }) {
  const srgb = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * srgb[0] + 0.7152 * srgb[1] + 0.0722 * srgb[2];
}

function contrastRatio(hexA, hexB) {
  const l1 = relativeLuminance(parseHexRgb(hexA));
  const l2 = relativeLuminance(parseHexRgb(hexB));
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function getContrastText(hex) {
  const darkCandidate = "#050B12";
  const lightCandidate = "#F4F8FC";
  return contrastRatio(hex, darkCandidate) >= contrastRatio(hex, lightCandidate)
    ? darkCandidate
    : lightCandidate;
}

function mixHex(hexA, hexB, weightB = 0.22) {
  const a = parseHexRgb(hexA);
  const b = parseHexRgb(hexB);
  const w = Math.max(0, Math.min(1, weightB));
  const mix = (x, y) => Math.round(x * (1 - w) + y * w);
  return "#" + [mix(a.r, b.r), mix(a.g, b.g), mix(a.b, b.b)]
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("");
}

function ensureAccessibleSurface(hex, minFloorHex, mixTargetHex) {
  if (contrastRatio(hex, minFloorHex) >= 1.55) return hex;
  for (let step = 1; step <= 8; step++) {
    const candidate = mixHex(hex, mixTargetHex, step * 0.12);
    if (contrastRatio(candidate, minFloorHex) >= 1.55) return candidate;
  }
  return mixHex(hex, mixTargetHex, 0.9);
}

function applyCustomTheme({ cyan, pine, deep }) {
  const safeCyan = /^#[0-9a-f]{3,6}$/i.test(cyan) ? cyan : THEME_PRESETS.arham.cyan;
  const safePine = /^#[0-9a-f]{3,6}$/i.test(pine) ? pine : THEME_PRESETS.arham.pine;
  const safeDeep = /^#[0-9a-f]{3,6}$/i.test(deep) ? deep : THEME_PRESETS.arham.deep;

  const isDarkAppearance = document.documentElement.getAttribute("data-appearance") === "dark";
  const floorHex = isDarkAppearance ? "#050B12" : "#FFFFFF";
  const liftTarget = isDarkAppearance ? "#F4F8FC" : "#0B1D2B";

  const effectiveCyan = ensureAccessibleSurface(safeCyan, floorHex, liftTarget);
  const effectivePine = ensureAccessibleSurface(safePine, floorHex, liftTarget);
  const effectiveDeep = ensureAccessibleSurface(safeDeep, "#050B12", "#1B3446");

  const onCyan = getContrastText(effectiveCyan);
  const onPine = getContrastText(effectivePine);
  const onDeep = getContrastText(effectiveDeep);

  const root = document.documentElement;
  root.style.setProperty("--cyan", effectiveCyan);
  root.style.setProperty("--pine", effectivePine);
  root.style.setProperty("--teal", effectivePine);
  root.style.setProperty("--pine-deep", effectiveDeep);
  root.style.setProperty("--pine-tint", `${effectiveCyan}1f`);

  root.style.setProperty("--on-cyan", onCyan);
  root.style.setProperty("--on-pine", onPine);
  root.style.setProperty("--on-deep", onDeep);

  const accentIn = document.getElementById("theme-accent");
  const pineIn = document.getElementById("theme-pine");
  const deepIn = document.getElementById("theme-deep");
  if (accentIn) accentIn.value = safeCyan;
  if (pineIn) pineIn.value = safePine;
  if (deepIn) deepIn.value = safeDeep;

  localStorage.setItem("mhs_theme", JSON.stringify({ cyan: safeCyan, pine: safePine, deep: safeDeep }));
  refreshDialTheme();
  if (typeof mhsScheduleContrastGuard === "function") mhsScheduleContrastGuard();
}

function applyGlowIntensity(value) {
  const clamped = Math.max(0.2, Math.min(1.6, Number(value) || 1));
  document.documentElement.style.setProperty("--fx-glow-intensity", clamped.toFixed(2));
  localStorage.setItem(GLOW_KEY, clamped.toFixed(2));

  const slider = document.getElementById("theme-glow-slider");
  const readout = document.getElementById("theme-glow-value");
  if (slider && String(slider.value) !== String(clamped)) slider.value = String(clamped);
  if (readout) readout.textContent = `${Math.round(clamped * 100)}%`;

  refreshDialTheme();
}

function syncThemeFabViewportClamp() {
  const btn = document.getElementById("theme-btn");
  if (!btn) return;
  btn.style.removeProperty("left");
  btn.style.removeProperty("top");
  btn.style.removeProperty("margin");
  btn.style.removeProperty("width");
}

function formatThemeBtnIconOnly(btn) {
  if (!btn) return;
  btn.setAttribute("aria-label", "Open theme studio");
  btn.setAttribute("title", "Theme studio");
  btn.innerHTML = `<span class="mi" aria-hidden="true">palette</span>`;
}

function mountThemeButtonLeftOfSlider() {
  const btn = document.getElementById("theme-btn");
  if (!btn) return;

  formatThemeBtnIconOnly(btn);
  btn.hidden = false;
  btn.style.display = "inline-flex";

  const slider =
    document.querySelector("form .range-sync, fieldset .range-sync, .form-panel input[type='range']") ||
    document.querySelector(".range-sync, input[type='range']");

  if (!slider || !slider.parentElement) {
    const fallbackHost = document.querySelector(".mode-bar") || document.body;
    btn.classList.remove("mhs-fab-theme");
    btn.classList.add("mhs-theme-fallback");
    if (btn.parentElement !== fallbackHost) fallbackHost.appendChild(btn);
    return;
  }

  btn.classList.remove("mhs-theme-fallback");
  const parent = slider.parentElement;
  let row = parent.closest(".mhs-theme-slider-row");
  if (!row) {
    row = document.createElement("div");
    row.className = "mhs-theme-slider-row";
    parent.insertBefore(row, slider);
    row.appendChild(slider);
  }

  if (btn.parentElement !== row || row.firstElementChild !== btn) {
    row.prepend(btn);
  }
  btn.classList.add("mhs-fab-theme");
}

function setThemeDrawerOpen(open, restoreFocus = false) {
  const btn = document.getElementById("theme-btn");
  const pop = document.getElementById("theme-popover");
  if (!btn || !pop) return;

  const isOpen = Boolean(open);
  pop.hidden = !isOpen;
  pop.classList.toggle("is-open", isOpen);
  btn.setAttribute("aria-expanded", String(isOpen));

  if (isOpen) {
    if (typeof closeAllDropdowns === "function") closeAllDropdowns();
    if (typeof playChime === "function") playChime("tick");
    if (typeof mhsScheduleContrastGuard === "function") mhsScheduleContrastGuard();
  } else if (restoreFocus) {
    btn.focus({ preventScroll: true });
  }
}

function initFloatingThemeDrawer() {
  const btn = document.getElementById("theme-btn");
  const pop = document.getElementById("theme-popover");
  if (!btn || !pop) return;

  if (!document.getElementById("mhs-floating-theme-styles")) {
    const style = document.createElement("style");
    style.id = "mhs-floating-theme-styles";
    style.textContent = `
      :root { --fx-glow-intensity: 1; }

      #theme-popover.mhs-theme-drawer {
        position: fixed;
        top: 0;
        right: 0;
        bottom: 0;
        z-index: 2147483000;
        width: min(340px, 92vw);
        padding: 20px;
        overflow-y: auto;
        border-left: 1px solid color-mix(in srgb, var(--cyan, #00DDF5) 35%, transparent);
        border-radius: 18px 0 0 18px;
        background:
          radial-gradient(360px 180px at 80% 0%, color-mix(in srgb, var(--cyan, #00DDF5) 18%, transparent), transparent 72%),
          linear-gradient(175deg, var(--pine-deep, #0B1D2B) 0%, #050B12 100%);
        color: var(--on-deep, #F4F8FC);
        box-shadow: -20px 0 60px rgba(0, 0, 0, 0.65);
      }
      #theme-popover.mhs-theme-drawer[hidden] {
        display: none !important;
      }

      .mhs-drawer-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin-bottom: 14px;
        padding-bottom: 10px;
        border-bottom: 1px solid color-mix(in srgb, var(--on-deep, #F4F8FC) 18%, transparent);
        color: var(--on-deep, #F4F8FC);
        font-family: var(--font-mono, monospace);
        font-size: 12px;
        font-weight: 700;
      }
      .mhs-drawer-close {
        width: 30px;
        height: 30px;
        border-radius: 999px;
        border: 1px solid color-mix(in srgb, var(--on-deep, #F4F8FC) 28%, transparent);
        background: color-mix(in srgb, var(--on-deep, #F4F8FC) 10%, transparent);
        color: var(--on-deep, #F4F8FC);
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .mhs-glow-row {
        margin: 14px 0;
        padding: 12px;
        border-radius: 12px;
        border: 1px solid rgba(244, 248, 252, 0.14);
        background: rgba(244, 248, 252, 0.04);
      }
      .mhs-glow-label {
        display: flex;
        justify-content: space-between;
        font-family: var(--font-mono, monospace);
        font-size: 11.5px;
        margin-bottom: 8px;
        color: #D7E6F0;
      }
      #theme-glow-slider {
        width: 100%;
        accent-color: var(--cyan, #00DDF5);
        cursor: pointer;
      }

      .theme-mode-btn.active,
      .seg-btn.active,
      #submit-btn,
      #detect-loc-btn {
        color: var(--on-cyan, #050B12);
      }
    `;
    document.head.appendChild(style);
  }

  if (pop.parentElement !== document.body) document.body.appendChild(pop);

  mountThemeButtonLeftOfSlider();
  pop.classList.add("mhs-theme-drawer");
  syncThemeFabViewportClamp();
  setThemeDrawerOpen(!pop.hidden, false);

  if (!pop.querySelector(".mhs-drawer-head")) {
    const head = document.createElement("div");
    head.className = "mhs-drawer-head";
    head.innerHTML = `
      <span>Theme Studio</span>
      <button type="button" class="mhs-drawer-close" id="theme-drawer-close" aria-label="Close theme drawer">
        <span class="mi" aria-hidden="true">close</span>
      </button>
    `;
    pop.prepend(head);
    head.querySelector("#theme-drawer-close")?.addEventListener("click", (e) => {
      e.stopPropagation();
      setThemeDrawerOpen(false, true);
    });
  }

  if (!document.getElementById("theme-glow-slider")) {
    const glowRow = document.createElement("div");
    glowRow.className = "mhs-glow-row";
    glowRow.innerHTML = `
      <div class="mhs-glow-label">
        <span>Accent Glow</span>
        <span id="theme-glow-value">100%</span>
      </div>
      <input id="theme-glow-slider" type="range" min="0.2" max="1.6" step="0.05" value="1" />
    `;
    const resetEl = document.getElementById("theme-reset");
    if (resetEl?.parentElement === pop) pop.insertBefore(glowRow, resetEl);
    else pop.appendChild(glowRow);

    document.getElementById("theme-glow-slider")?.addEventListener("input", (e) => {
      applyGlowIntensity(e.currentTarget.value);
    });
  }

  applyGlowIntensity(localStorage.getItem(GLOW_KEY) || "1");

  if (!document.documentElement.dataset.mhsThemeOutsideBound) {
    document.documentElement.dataset.mhsThemeOutsideBound = "1";
    document.addEventListener("click", (e) => {
      const currentPop = document.getElementById("theme-popover");
      const currentBtn = document.getElementById("theme-btn");
      if (!currentPop || currentPop.hidden) return;
      if (!currentPop.contains(e.target) && !currentBtn?.contains(e.target)) {
        setThemeDrawerOpen(false, false);
      }
    });
    document.addEventListener("keydown", (e) => {
      const currentPop = document.getElementById("theme-popover");
      if (e.key === "Escape" && currentPop && !currentPop.hidden) {
        e.preventDefault();
        setThemeDrawerOpen(false, true);
      } else if (e.altKey && e.key.toLowerCase() === "t" && currentPop) {
        e.preventDefault();
        setThemeDrawerOpen(currentPop.hidden, false);
      }
    });
    window.addEventListener("resize", () => {
      mountThemeButtonLeftOfSlider();
      syncThemeFabViewportClamp();
    }, { passive: true });
  }
}

function initThemeControls() {
  const btn = document.getElementById("theme-btn");
  const pop = document.getElementById("theme-popover");
  const reset = document.getElementById("theme-reset");
  applyAppearance(localStorage.getItem(APPEARANCE_KEY) || "system");

  if (!document.documentElement.dataset.mhsThemeModeBound) {
    document.documentElement.dataset.mhsThemeModeBound = "1";
    document.querySelectorAll(".theme-mode-btn").forEach((modeBtn) => {
      modeBtn.addEventListener("click", () => applyAppearance(modeBtn.dataset.appearance));
    });
    systemThemeMq.addEventListener("change", () => {
      if ((localStorage.getItem(APPEARANCE_KEY) || "system") === "system") applyAppearance("system");
    });
  }
  if (!btn || !pop) return;

  try {
    const saved = JSON.parse(localStorage.getItem("mhs_theme") || "null");
    if (saved?.cyan && saved?.pine && saved?.deep) applyCustomTheme(saved);
  } catch { /* ignore */ }

  if (!btn.dataset.mhsThemeBound) {
    btn.dataset.mhsThemeBound = "1";
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const currentPop = document.getElementById("theme-popover");
      if (!currentPop) return;
      setThemeDrawerOpen(currentPop.hidden, false);
    });
  }

  document.querySelectorAll(".theme-preset").forEach((el) => {
    if (el.dataset.mhsPresetBound) return;
    el.dataset.mhsPresetBound = "1";
    el.addEventListener("click", () => {
      const preset = THEME_PRESETS[el.dataset.theme];
      if (preset) applyCustomTheme(preset);
    });
  });

  const syncPickers = () => applyCustomTheme({
    cyan: document.getElementById("theme-accent").value,
    pine: document.getElementById("theme-pine").value,
    deep: document.getElementById("theme-deep").value
  });
  ["theme-accent", "theme-pine", "theme-deep"].forEach((id) => {
    const el = document.getElementById(id);
    if (!el || el.dataset.mhsPickerBound) return;
    el.dataset.mhsPickerBound = "1";
    el.addEventListener("input", syncPickers);
  });

  if (reset && !reset.dataset.mhsThemeResetBound) {
    reset.dataset.mhsThemeResetBound = "1";
    reset.addEventListener("click", () => {
      localStorage.removeItem("mhs_theme");
      localStorage.removeItem(APPEARANCE_KEY);
      localStorage.removeItem(SPARKLES_KEY);
      localStorage.removeItem(GLOW_KEY);
      setDialSparklesEnabled(true);
      applyCustomTheme(THEME_PRESETS.arham);
      applyAppearance("system");
      applyGlowIntensity(1);
      mountThemeButtonLeftOfSlider();
    });
  }

  initFloatingThemeDrawer();
}

function animateScoreNumber(target, duration = 950) {
  const el = document.getElementById("score-number");
  if (!el) return;
  if (scoreRafId) cancelAnimationFrame(scoreRafId);
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    el.textContent = target.toFixed(1);
    return;
  }
  const start = performance.now();
  el.textContent = "0.0";
  function tick(now) {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = (target * eased).toFixed(1);
    if (t < 1) scoreRafId = requestAnimationFrame(tick);
    else { el.textContent = target.toFixed(1); scoreRafId = null; }
  }
  scoreRafId = requestAnimationFrame(tick);
}

function setNeedleAngle(score, animate = true) {
  const needle = document.getElementById("gauge-needle");
  if (!needle) return;
  if (!animate) needle.style.transition = "none";
  needle.style.transform = `rotate(${(-90 + (score / 10) * 180).toFixed(1)}deg)`;
  if (!animate) {
    void needle.getBoundingClientRect();
    requestAnimationFrame(() => { needle.style.transition = ""; });
  }
}

function showState(name) {
  Object.entries(states).forEach(([key, el]) => {
    if (!el) return;
    const match = key === name;
    el.hidden = !match;
    el.setAttribute("aria-hidden", String(!match));
  });

  if (name === "loading" || name === "result" || name === "error") {
    setHasScoreDocked(true);
    openResultModal();
  } else {
    closeResultModal(false, false);
  }
}

function mapCountry(raw) {
  const clean = (raw || "").trim();
  if (!clean) return "Other";
  const lower = clean.toLowerCase();
  const aliased = COUNTRY_ALIASES[lower];
  if (aliased && ALLOWED_COUNTRIES.includes(aliased)) return aliased;
  return ALLOWED_COUNTRIES.find((c) => c.toLowerCase() === lower) || "Other";
}

function updateCountryHint() {
  if (!countryInput || !countryHint) return;
  countryHint.textContent = `Used as ${mapCountry(countryInput.value)} in the model`;
}

function getDailyHoursTotal() {
  return DAILY_HOUR_IDS.reduce((sum, id) => {
    const val = Number(document.getElementById(id)?.value);
    return sum + (Number.isFinite(val) ? val : 0);
  }, 0);
}

function buildApiPayload() {
  return {
    age: Math.trunc(Number(document.getElementById("age").value)),
    gender: document.getElementById("gender").value,
    country: mapCountry(countryInput ? countryInput.value : "Other"),
    academic_level: document.getElementById("academic_level").value,
    most_used_platform: document.getElementById("most_used_platform").value,
    purpose_of_use: document.getElementById("purpose_of_use").value,
    avg_daily_usage_hours: Number(document.getElementById("avg_daily_usage_hours").value),
    daily_unlocks: Math.trunc(Number(document.getElementById("daily_unlocks").value)),
    study_hours: Number(document.getElementById("study_hours").value),
    physical_activity_hours: Number(document.getElementById("physical_activity_hours").value),
    sleep_hours_per_night: Number(document.getElementById("sleep_hours_per_night").value),
    stress_level: stressHidden ? stressHidden.value : "Medium"
  };
}

function buildModelFeaturePreview(apiPayload = buildApiPayload()) {
  return {
    Age: apiPayload.age,
    Gender: apiPayload.gender,
    Grouped_country: apiPayload.country,
    Academic_Level: apiPayload.academic_level,
    Most_Used_Platform: apiPayload.most_used_platform,
    Purpose_Of_Use: apiPayload.purpose_of_use,
    Avg_Daily_Usage_Hours: apiPayload.avg_daily_usage_hours,
    Daily_Unlocks: apiPayload.daily_unlocks,
    Study_Hours: apiPayload.study_hours,
    Physical_Activity_Hours: apiPayload.physical_activity_hours,
    Sleep_Hours_Per_Night: apiPayload.sleep_hours_per_night,
    Stress_Level: apiPayload.stress_level
  };
}

function syncQueryParams(payload) {
  if (window.location.protocol === "file:") return;
  try {
    const url = new URL(window.location.href);
    const keepAutorun = url.searchParams.get("autorun");
    Object.entries(payload).forEach(([k, v]) => url.searchParams.set(k, String(v)));
    if (keepAutorun) url.searchParams.set("autorun", keepAutorun);
    window.history.replaceState(null, "", url.toString());
  } catch { /* ignore */ }
}

function ensurePayloadCopyButton() {
  const drawer = document.querySelector(".payload-drawer");
  if (!drawer || !payloadPreview) return;
  if (copyPayloadBtn || drawer.querySelector(".payload-copy-btn")) return;

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "payload-copy-btn";
  btn.textContent = "Copy JSON";
  btn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(payloadPreview.textContent || "");
      btn.textContent = "Copied";
      setTimeout(() => { btn.textContent = "Copy JSON"; }, 1400);
    } catch {
      btn.textContent = "Copy failed";
    }
  });
  drawer.appendChild(btn);
}

function updatePayloadPreview() {
  const payload = buildApiPayload();
  if (payloadPreview) payloadPreview.textContent = JSON.stringify(buildModelFeaturePreview(payload), null, 2);
  ensurePayloadCopyButton();
  syncQueryParams(payload);
}

async function copyPayloadToClipboard() {
  if (!payloadPreview) return;
  try {
    await navigator.clipboard.writeText(payloadPreview.textContent || "");
    if (copyPayloadBtn) {
      const prev = copyPayloadBtn.textContent;
      copyPayloadBtn.textContent = "Copied";
      setTimeout(() => { copyPayloadBtn.textContent = prev; }, 1200);
    }
  } catch { /* ignore */ }
}

function clearFieldErrors() {
  form.querySelectorAll(".field.field-error").forEach((field) => {
    field.classList.remove("field-error");
    const msg = field.querySelector(".error-msg");
    if (msg) msg.textContent = "";
  });
}

function setFieldError(id, msg) {
  const input = document.getElementById(id);
  const field = input ? input.closest(".field") : null;
  const errEl = form.querySelector(`.error-msg[data-for="${id}"]`);
  if (field) field.classList.add("field-error");
  if (errEl) errEl.textContent = msg;
}

function setFieldValue(id, value) {
  const el = document.getElementById(id);
  if (el) el.value = String(value);
  const slider = document.querySelector(`.range-sync[data-sync="${id}"]`);
  if (slider) slider.value = String(value);
}

function evaluateSmartForm(payload = buildApiPayload()) {
  const issues = [];
  const totalHours = getDailyHoursTotal();

  if (payload.daily_unlocks === 0 && payload.avg_daily_usage_hours > 0.5) {
    issues.push({
      id: "daily_unlocks",
      blocking: true,
      fix: "unlocks",
      label: "Fix unlocks",
      message: `0 unlocks/day conflicts with ${payload.avg_daily_usage_hours}h screen time.`
    });
  }
  if (payload.avg_daily_usage_hours === 0 && payload.daily_unlocks > 0) {
    issues.push({
      id: "avg_daily_usage_hours",
      blocking: true,
      message: `0h screen time conflicts with ${payload.daily_unlocks} unlocks/day.`
    });
  }
  if (totalHours > 24) {
    issues.push({
      id: "avg_daily_usage_hours",
      blocking: true,
      fix: "budget24",
      label: "Trim to 24h",
      message: `Total logged hours (${totalHours.toFixed(1)}h) exceed 24h.`
    });
  }
  if (payload.avg_daily_usage_hours >= 2 && payload.daily_unlocks > 0 && payload.daily_unlocks < 10) {
    issues.push({
      id: "daily_unlocks",
      blocking: false,
      fix: "unlocks",
      label: "Suggest unlocks",
      message: `Only ${payload.daily_unlocks} unlocks for ${payload.avg_daily_usage_hours}h screen time looks low.`
    });
  }
  if (payload.sleep_hours_per_night === 0) {
    issues.push({
      id: "sleep_hours_per_night",
      blocking: false,
      fix: "sleep",
      label: "Set 7h sleep",
      message: "Sleep is 0h — model confidence is low."
    });
  } else if (payload.sleep_hours_per_night < 5 && payload.stress_level === "Low") {
    issues.push({
      id: "stress_level",
      blocking: false,
      message: "Low stress with <5h sleep is unusual."
    });
  }
  if (payload.study_hours === 0 && payload.physical_activity_hours === 0) {
    issues.push({
      id: "study_hours",
      blocking: false,
      message: "Both study and movement are 0h."
    });
  }

  return { valid: !issues.some((i) => i.blocking), issues, totalHours };
}

window.applySmartFix = function applySmartFix(type) {
  const p = buildApiPayload();
  if (type === "unlocks") {
    setFieldValue("daily_unlocks", Math.max(15, Math.round(p.avg_daily_usage_hours * 18)));
  } else if (type === "sleep") {
    setFieldValue("sleep_hours_per_night", 7.0);
  } else if (type === "budget24") {
    const excess = Math.max(0, getDailyHoursTotal() - 24);
    setFieldValue("avg_daily_usage_hours", Math.max(0, Number((p.avg_daily_usage_hours - excess).toFixed(1))));
  }
  playChime("section");
  handleFormMutation();
};

function applySmartFormRules() {
  const payload = buildApiPayload();
  const { valid, issues, totalHours } = evaluateSmartForm(payload);

  if (budgetReadout) {
    const overlapNote = Math.abs(totalHours - 24) < 0.05 ? " · hours can overlap" : "";
    budgetReadout.textContent = `${totalHours.toFixed(1)}h / 24h logged${overlapNote}`;
    budgetReadout.style.color = totalHours > 24 ? "#FB7185" : "";
  }

  issues.forEach((issue) => setFieldError(issue.id, issue.message));

  if (smartBanner) {
    if (!issues.length) {
      smartBanner.hidden = true;
      smartBanner.innerHTML = "";
    } else {
      const fixable = issues.find((i) => i.fix);
      smartBanner.hidden = false;
      smartBanner.dataset.severity = valid ? "warn" : "error";
      smartBanner.style.borderColor = valid ? "rgba(248, 113, 113, 0.65)" : "rgba(251, 113, 133, 0.75)";
      smartBanner.innerHTML = `
        <span>${issues.map((i) => i.message).join(" · ")}</span>
        ${fixable ? `<button type="button" data-smart-fix="${fixable.fix}" style="margin-left:8px;padding:2px 8px;border-radius:6px;border:1px solid currentColor;background:transparent;color:inherit;cursor:pointer;font-size:11px;">${fixable.label}</button>` : ""}
      `;
      smartBanner.querySelector("[data-smart-fix]")?.addEventListener("click", (e) => {
        window.applySmartFix(e.currentTarget.dataset.smartFix);
      });
    }
  }

  const usageInput = document.getElementById("avg_daily_usage_hours");
  if (usageInput) {
    usageInput.dataset.smartHint =
      payload.daily_unlocks === 0 && payload.avg_daily_usage_hours > 0 ? "check-unlocks" : "";
  }

  return { valid, issues, totalHours };
}

function validateForm() {
  clearFieldErrors();
  let ok = true;

  const age = Number(document.getElementById("age").value);
  if (!Number.isFinite(age) || age < MIN_API_AGE || age > 100) {
    setFieldError("age", `Age must be ${MIN_API_AGE}–100 for the model.`);
    ok = false;
  }
  if (!countryInput.value.trim()) { setFieldError("country", "Country is required."); ok = false; }

  for (const [id, max] of DAILY_HOUR_IDS.map((id) => [id, 24])) {
    const v = Number(document.getElementById(id).value);
    if (!Number.isFinite(v) || v < 0 || v > max) { setFieldError(id, `Must be 0–${max} hrs.`); ok = false; }
  }

  const unlocks = Number(document.getElementById("daily_unlocks").value);
  if (!Number.isFinite(unlocks) || unlocks < 0) { setFieldError("daily_unlocks", "Must be 0 or more."); ok = false; }
  if (!stressHidden.value) { setFieldError("stress_level", "Select stress level."); ok = false; }

  const smart = applySmartFormRules();
  return ok && smart.valid;
}

function formulaScore(p) {
  const weights = { Low: 0, Medium: 1.1, High: 2.2, "Very High": 3.2 };
  const raw =
    7.2 +
    p.sleep_hours_per_night * 0.35 +
    p.study_hours * 0.18 +
    p.physical_activity_hours * 0.45 -
    p.avg_daily_usage_hours * 0.42 -
    p.daily_unlocks * 0.008 -
    (weights[p.stress_level] ?? 1.1);
  return Math.max(0, Math.min(10, Number(raw.toFixed(1))));
}

function renderBreakdown(p) {
  if (!breakdownList) return;
  const stressScores = { Low: 9.5, Medium: 7.0, High: 4.0, "Very High": 1.8 };
  const items = [
    { icon: "bedtime", label: "Sleep", raw: `${p.sleep_hours_per_night}h`, zero: p.sleep_hours_per_night === 0, score: Math.min(10, (p.sleep_hours_per_night / 8) * 10) },
    { icon: "directions_run", label: "Movement", raw: `${p.physical_activity_hours}h`, zero: p.physical_activity_hours === 0, score: Math.min(10, (p.physical_activity_hours / 1.5) * 10) },
    { icon: "smartphone", label: "Screen balance", raw: `${p.avg_daily_usage_hours}h`, zero: false, score: Math.max(0, 10 - (p.avg_daily_usage_hours / 12) * 10) },
    { icon: "psychology", label: "Calm / stress", raw: p.stress_level, zero: false, score: stressScores[p.stress_level] ?? 6.0 }
  ];

  breakdownList.innerHTML = items.map((item) => {
    const s = item.score.toFixed(1);
    const pct = Math.round(item.score * 10);
    const tag = item.zero ? " · zero/unlogged" : "";
    return `
      <div class="breakdown-row${item.zero ? " is-zero" : ""}">
        <div class="breakdown-meta">
          <span><span class="mi" aria-hidden="true">${item.icon}</span> ${item.label} (${item.raw}${tag})</span>
          <span>${s}/10</span>
        </div>
        <div class="breakdown-track"><div class="breakdown-fill" data-target="${pct}" style="width:0%"></div></div>
      </div>
    `;
  }).join("");

  requestAnimationFrame(() => requestAnimationFrame(() => {
    breakdownList.querySelectorAll(".breakdown-fill").forEach((bar) => {
      bar.style.width = `${bar.dataset.target}%`;
    });
  }));
}

function drawTicks() {
  document.querySelectorAll(".gauge-ticks").forEach((g) => {
    g.innerHTML = "";
    for (let i = 0; i <= 10; i++) {
      const angle = Math.PI + (i / 10) * Math.PI;
      const r1 = i % 5 === 0 ? 84 : 90;
      const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
      line.setAttribute("x1", (120 + r1 * Math.cos(angle)).toFixed(1));
      line.setAttribute("y1", (140 + r1 * Math.sin(angle)).toFixed(1));
      line.setAttribute("x2", (120 + 100 * Math.cos(angle)).toFixed(1));
      line.setAttribute("y2", (140 + 100 * Math.sin(angle)).toFixed(1));
      g.appendChild(line);
    }
  });
}

function resetGaugeVisual() {
  lastRenderedScore = null;
  setResultDangerState("none", "");
  ensureMedicalDisclaimers();
  if (scoreRafId) cancelAnimationFrame(scoreRafId);
  const arc = document.getElementById("gauge-fill");
  if (arc) {
    arc.style.transition = "none";
    arc.style.strokeDashoffset = String(GAUGE_ARC_LENGTH);
    void arc.getBoundingClientRect();
    requestAnimationFrame(() => { arc.style.transition = ""; });
  }
  setNeedleAngle(0, false);
  applyGaugePalette(getGaugePalette(5));
  refreshDialTheme();
  const deltaEl = document.getElementById("score-delta");
  if (deltaEl) deltaEl.textContent = "";
  document.getElementById("score-number").textContent = "0.0";
  document.getElementById("score-band").textContent = "\u2014";
  document.getElementById("score-context").textContent = "";
  if (breakdownList) breakdownList.innerHTML = "";
}

function renderResult(score, payload, sourceText) {
  ensureMedicalDisclaimers();
  const clamped = Math.max(0, Math.min(10, Number(score) || 0));
  lastRenderedScore = clamped;
  const palette = getGaugePalette(clamped);

  const arc = document.getElementById("gauge-fill");
  const needle = document.getElementById("gauge-needle");
  const scoreEl = document.getElementById("score-number");
  const panel = document.querySelector(".result-panel");

  if (arc) { arc.style.transition = "none"; arc.style.strokeDashoffset = String(GAUGE_ARC_LENGTH); }
  if (needle) { needle.style.transition = "none"; needle.style.transform = "rotate(-90deg)"; }
  if (scoreEl) scoreEl.textContent = "0.0";
  applyGaugePalette(getGaugePalette(0));
  if (arc) void arc.getBoundingClientRect();

  requestAnimationFrame(() => requestAnimationFrame(() => {
    applyGaugePalette(palette);
    refreshDialTheme();
    if (panel) {
      panel.classList.remove("is-calculating", "corner-flash");
      void panel.offsetWidth;
      panel.classList.add("corner-flash");
    }
    if (arc) { arc.style.transition = ""; arc.style.strokeDashoffset = String(GAUGE_ARC_LENGTH * (1 - clamped / 10)); }
    if (needle) { needle.style.transition = ""; needle.style.transform = `rotate(${(-90 + (clamped / 10) * 180).toFixed(1)}deg)`; }
    animateScoreNumber(clamped, 950);
  }));

  scanCount += 1;
  localStorage.setItem("mhs_scan_count", String(scanCount));

  const isNewBest = clamped > bestScore && scanCount > 1;
  if (clamped > bestScore) {
    bestScore = clamped;
    localStorage.setItem(BEST_SCORE_KEY, String(bestScore));
  }

  const deltaEl = document.getElementById("score-delta");
  if (deltaEl) {
    const bestTag = isNewBest ? " · New Personal Best" : "";
    if (previousScore === null) deltaEl.textContent = `Baseline locked · Scan #${scanCount}${bestTag}`;
    else {
      const diff = Number((clamped - previousScore).toFixed(1));
      deltaEl.textContent = `${diff > 0 ? `+${diff.toFixed(1)}` : diff.toFixed(1)} vs last check · Scan #${scanCount}${bestTag}`;
    }
  }
  previousScore = clamped;

  if (panel) {
    panel.classList.remove("pulse-celebrate");
    void panel.offsetWidth;
    panel.classList.add("pulse-celebrate");
    setTimeout(() => panel.classList.remove("pulse-celebrate"), 950);
  }

  const lowConfidence = payload.sleep_hours_per_night === 0;
  if (sourcePill) {
    sourcePill.innerHTML = `<span class="mi" aria-hidden="true">${lowConfidence ? "warning" : "verified"}</span> ${sourceText}${lowConfidence ? " · Low confidence" : ""}`;
  }

  const band = document.getElementById("score-band");
  const ctx = document.getElementById("score-context");
  if (lowConfidence) {
    band.textContent = "Low-confidence input";
    ctx.textContent = "Sleep is logged as 0h — enter actual sleep/study hours for a reliable signal.";
  } else if (clamped >= 7.5) {
    band.textContent = "In a good groove";
    ctx.textContent = "Sleep, study time, and screen habits are working in your favor.";
  } else if (clamped >= DANGER_SCORE_THRESHOLD) {
    band.textContent = "A bit uneven";
    ctx.textContent = "Trimming late unlocks or getting a little more rest could help.";
  } else {
    band.textContent = "Running hot";
    ctx.textContent = "Heavy screen time or stress is showing up — ease off tonight if you can.";
  }

  if (clamped < DANGER_SCORE_THRESHOLD) {
    setResultDangerState(
      "danger",
      `Danger alert (${clamped.toFixed(1)}/10): High strain detected — cut back on ${payload.most_used_platform} / screen time (${payload.avg_daily_usage_hours}h), lower unlocks, and prioritize sleep.`
    );
    playChime("warn");
  } else if (lowConfidence || clamped < CAUTION_SCORE_THRESHOLD) {
    setResultDangerState("warn", "");
    playChime("reveal");
  } else {
    setResultDangerState("none", "");
    playChime("reveal");
  }

  renderBreakdown(payload);
}

window.renderResult = renderResult;

function showError(msg) {
  if (errorCopy) errorCopy.textContent = msg;
  playChime("warn");
  showState("error");
}

function setSubmitting(active) {
  isSubmitting = active;
  submitBtn.disabled = active;
  submitBtn.classList.toggle("loading", active);
  if (formResetBtn) formResetBtn.disabled = active;
  if (errorRetryBtn) errorRetryBtn.disabled = active;
  if (resetBtn) resetBtn.disabled = active;
  if (!active) document.querySelector(".result-panel")?.classList.remove("is-calculating");
}

function resetFormToDefaults() {
  if (activeController) activeController.abort();
  if (activeGeoController) activeGeoController.abort();
  isDetectingGeo = false;
  if (detectLocBtn) detectLocBtn.disabled = false;
  setSubmitting(false);
  closeAllDropdowns();

  Object.entries(DEFAULT_FORM_VALUES).forEach(([key, val]) => {
    if (key === "stress_level") {
      stressHidden.value = val;
      stressButtons.forEach((b) => b.classList.toggle("active", b.dataset.value === val));
      return;
    }
    if (key === "country") return syncCountryDropdown(val);
    if (key === "most_used_platform") return syncPlatformDropdown(val);
    setFieldValue(key, val);
  });

  clearFieldErrors();
  applySmartFormRules();
  updatePayloadPreview();
  resetGaugeVisual();
  previousScore = null;
  setHasScoreDocked(false);
  showState("idle");
  closeResultModal(false, true);
}

async function runPrediction(payload) {
  if (isSubmitting) return;
  if (activeController) activeController.abort();
  setSubmitting(true);
  resetGaugeVisual();
  openResultModal();
  showState("loading");

  const panel = document.querySelector(".result-panel");
  panel?.classList.remove("corner-flash");
  panel?.classList.add("is-calculating");

  if (predictionMode === "formula") {
    await new Promise((r) => setTimeout(r, 250));
    renderResult(formulaScore(payload), payload, "Offline Run");
    showState("result");
    setSubmitting(false);
    return;
  }

  activeController = new AbortController();
  const timer = setTimeout(() => activeController.abort(), 6000);

  try {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: activeController.signal
    });
    if (!res.ok) {
      let detail = `API ${res.status}`;
      try {
        const errBody = await res.json();
        if (errBody?.detail) detail += `: ${JSON.stringify(errBody.detail)}`;
      } catch { /* ignore */ }
      throw new Error(detail);
    }
    const data = await res.json();
    const pred = typeof data.predicted_mental_health_score === "number"
      ? data.predicted_mental_health_score
      : typeof data.prediction === "number" ? data.prediction : data.score;
    if (typeof pred !== "number" || Number.isNaN(pred)) throw new Error("Invalid payload");
    renderResult(pred, payload, "Online Run");
    showState("result");
  } catch (err) {
    if (!navigator.onLine) {
      showError("Network unavailable. Switch to Offline Run or check connection.");
    } else {
      const reason = formatApiErrorReason(err);
      renderResult(formulaScore(payload), payload, `Offline Backup (${reason})`);
      showState("result");
    }
  } finally {
    clearTimeout(timer);
    activeController = null;
    setSubmitting(false);
  }
}

function syncCountryDropdown(rawValue) {
  const mapped = mapCountry(rawValue);
  const meta = COUNTRY_META[mapped] || COUNTRY_META.Other;
  if (countryInput) countryInput.value = mapped;
  if (countryTriggerFlag) {
    countryTriggerFlag.style.visibility = "";
    countryTriggerFlag.src = `https://flagcdn.com/${meta.code}.svg`;
    countryTriggerFlag.alt = mapped;
  }
  if (countryTriggerLabel) countryTriggerLabel.textContent = meta.label;
  countryMenu?.querySelectorAll("li").forEach((li) => li.setAttribute("aria-selected", String(li.dataset.value === mapped)));
  updateCountryHint();
}

async function detectLocation() {
  if (activeGeoController) activeGeoController.abort();
  isDetectingGeo = true;
  if (detectLocBtn) detectLocBtn.disabled = true;
  if (countryHint) countryHint.textContent = "Detecting location...";

  const endpoints = [
    { url: GEO_URL, pick: (d) => d?.country_name || d?.country || d?.country_code || "" },
    { url: "https://ipwho.is/", pick: (d) => (d?.success ? (d.country || d.country_code || "") : "") },
    { url: "https://api.country.is/", pick: (d) => d?.country || "" }
  ];

  try {
    for (const ep of endpoints) {
      const controller = new AbortController();
      activeGeoController = controller;
      const timer = setTimeout(() => controller.abort(), 4000);
      try {
        const res = await fetch(ep.url, { cache: "no-store", signal: controller.signal });
        clearTimeout(timer);
        if (!res.ok) continue;
        const data = await res.json();
        const raw = String(ep.pick(data) || "").trim();
        const mapped = mapCountry(raw);
        if (raw && mapped !== "Other") {
          syncCountryDropdown(mapped);
          updatePayloadPreview();
          return;
        }
      } catch (err) {
        clearTimeout(timer);
        if (err?.name === "AbortError" && !isDetectingGeo) return;
      }
    }

    const fallback = mapCountry(countryInput?.value || "Other");
    syncCountryDropdown(fallback);
    if (countryHint) {
      countryHint.textContent = `Auto-detect blocked or unavailable; using ${fallback} in the model`;
    }
    updatePayloadPreview();
  } finally {
    activeGeoController = null;
    isDetectingGeo = false;
    if (detectLocBtn) detectLocBtn.disabled = false;
  }
}

function hydrateFromQueryParams() {
  const params = new URLSearchParams(window.location.search);
  if (!params.toString()) return;

  const numericMap = [
    ["age", MIN_API_AGE, 100],
    ["avg_daily_usage_hours", 0, 24],
    ["daily_unlocks", 0, 1000],
    ["study_hours", 0, 24],
    ["physical_activity_hours", 0, 24],
    ["sleep_hours_per_night", 0, 24]
  ];
  for (const [key, min, max] of numericMap) {
    const raw = params.get(key);
    if (raw === null || raw === "") continue;
    const num = Number(raw);
    if (Number.isFinite(num)) setFieldValue(key, Math.max(min, Math.min(max, num)));
  }
  for (const id of ["gender", "academic_level", "purpose_of_use"]) {
    const val = params.get(id);
    const el = document.getElementById(id);
    if (val && el && Array.from(el.options).some((o) => o.value === val)) el.value = val;
  }
  const stress = params.get("stress_level");
  if (stress && stressHidden) {
    stressHidden.value = stress;
    stressButtons.forEach((b) => b.classList.toggle("active", b.dataset.value === stress));
  }
  if ((params.get("country") || "").trim()) syncCountryDropdown(params.get("country").trim());
  if (params.get("most_used_platform")) syncPlatformDropdown(params.get("most_used_platform"));
  applySmartFormRules();
}

function handleFormMutation() {
  clearFieldErrors();
  applySmartFormRules();
  updatePayloadPreview();
}

document.querySelectorAll(".range-sync").forEach((slider) => {
  const input = document.getElementById(slider.dataset.sync);
  if (!input) return;
  const min = Number(slider.min ?? input.min ?? 0);
  const max = Number(slider.max ?? input.max ?? 100);
  slider.addEventListener("input", () => { input.value = slider.value; handleFormMutation(); });
  input.addEventListener("input", () => {
    const val = Number(input.value);
    if (Number.isFinite(val)) { slider.value = String(Math.max(min, Math.min(max, val))); handleFormMutation(); }
  });
  input.addEventListener("blur", () => {
    const val = Number(input.value);
    const clamped = Number.isFinite(val) ? Math.max(min, Math.min(max, val)) : Number(slider.value);
    input.value = String(clamped);
    slider.value = String(clamped);
    handleFormMutation();
  });
});

stressButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    stressButtons.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    stressHidden.value = btn.dataset.value;
    playChime("tick");
    handleFormMutation();
  });
});

if (modeAutoBtn) {
  modeAutoBtn.addEventListener("click", () => {
    predictionMode = "auto";
    modeAutoBtn.classList.add("active");
    modeFormulaBtn?.classList.remove("active");
  });
}
if (modeFormulaBtn) {
  modeFormulaBtn.addEventListener("click", () => {
    predictionMode = "formula";
    modeFormulaBtn.classList.add("active");
    modeAutoBtn?.classList.remove("active");
  });
}

countryInput?.addEventListener("input", () => { updateCountryHint(); updatePayloadPreview(); });
detectLocBtn?.addEventListener("click", detectLocation);
form.addEventListener("change", handleFormMutation);
copyPayloadBtn?.addEventListener("click", copyPayloadToClipboard);
formResetBtn?.addEventListener("click", resetFormToDefaults);

form.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") { e.preventDefault(); form.requestSubmit(); }
});

function submitWithSmartCheck() {
  if (!validateForm()) {
    const smart = evaluateSmartForm();
    const blocking = smart.issues.filter((i) => i.blocking);
    showError(
      blocking.length
        ? blocking.map((i) => i.message).join(" ")
        : smart.totalHours > 24
          ? `Daily hours total ${smart.totalHours.toFixed(1)}h (max 24h).`
          : "Please fix the highlighted fields and try again."
    );
    return false;
  }
  return true;
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!submitWithSmartCheck()) return;
  lastPayload = buildApiPayload();
  updatePayloadPreview();
  openResultModal();
  await runPrediction(lastPayload);
});

resetBtn?.addEventListener("click", () => {
  if (activeController) activeController.abort();
  setSubmitting(false);
  clearFieldErrors();
  applySmartFormRules();
  resetGaugeVisual();
  showState("idle");
  closeResultModal(true, true);
});

errorRetryBtn?.addEventListener("click", async () => {
  if (!submitWithSmartCheck()) return;
  lastPayload = buildApiPayload();
  openResultModal();
  await runPrediction(lastPayload);
});

errorIdleBtn?.addEventListener("click", () => {
  clearFieldErrors();
  applySmartFormRules();
  resetGaugeVisual();
  showState("idle");
  closeResultModal(true, true);
});

const countryTrigger = document.getElementById("country-trigger");
const countryMenu = document.getElementById("country-menu");
const countryTriggerFlag = document.getElementById("country-trigger-flag");
const countryTriggerLabel = document.getElementById("country-trigger-label");

const platformInput = document.getElementById("most_used_platform");
const platformTrigger = document.getElementById("platform-trigger");
const platformMenu = document.getElementById("platform-menu");
const platformTriggerIcon = document.getElementById("platform-trigger-icon");
const platformTriggerLabel = document.getElementById("platform-trigger-label");

function closeAllDropdowns() {
  if (countryMenu && countryTrigger) { countryMenu.hidden = true; countryTrigger.setAttribute("aria-expanded", "false"); }
  if (platformMenu && platformTrigger) { platformMenu.hidden = true; platformTrigger.setAttribute("aria-expanded", "false"); }
}

function attachIconFallback(imgEl) {
  if (!imgEl) return;
  imgEl.addEventListener("error", () => { imgEl.style.visibility = "hidden"; });
  imgEl.addEventListener("load", () => { imgEl.style.visibility = ""; });
}

attachIconFallback(countryTriggerFlag);
attachIconFallback(platformTriggerIcon);
document.querySelectorAll(".flag-menu img").forEach(attachIconFallback);

function selectCountryOption(optEl) {
  if (!optEl) return;
  const { value, code, label } = optEl.dataset;
  countryInput.value = value;
  if (countryTriggerFlag) { countryTriggerFlag.style.visibility = ""; countryTriggerFlag.src = `https://flagcdn.com/${code}.svg`; countryTriggerFlag.alt = value; }
  if (countryTriggerLabel) countryTriggerLabel.textContent = label;
  countryMenu.querySelectorAll("li").forEach((li) => li.setAttribute("aria-selected", String(li === optEl)));
  closeAllDropdowns();
  updateCountryHint();
  updatePayloadPreview();
}

function selectPlatformOption(optEl) {
  if (!optEl || !platformInput) return;
  const { value, slug } = optEl.dataset;
  platformInput.value = value;
  if (platformTriggerIcon) {
    platformTriggerIcon.style.visibility = "";
    platformTriggerIcon.src = value === "LinkedIn" ? LINKEDIN_ICON_URL : `https://cdn.simpleicons.org/${slug}`;
    platformTriggerIcon.alt = value;
  }
  if (platformTriggerLabel) platformTriggerLabel.textContent = value;
  platformMenu.querySelectorAll("li").forEach((li) => li.setAttribute("aria-selected", String(li === optEl)));
  closeAllDropdowns();
  updatePayloadPreview();
}

function syncPlatformDropdown(value) {
  const match = Array.from(platformMenu?.querySelectorAll("li") || []).find((li) => li.dataset.value === value);
  if (match) selectPlatformOption(match);
}

function attachDropdownKeyboard(trigger, menu, onSelect) {
  if (!trigger || !menu) return;
  menu.addEventListener("keydown", (e) => {
    const items = Array.from(menu.querySelectorAll("li[role='option']"));
    if (!items.length) return;
    const idx = items.indexOf(document.activeElement);
    if (e.key === "ArrowDown") { e.preventDefault(); items[(idx + 1) % items.length].focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); items[(idx - 1 + items.length) % items.length].focus(); }
    else if (e.key === "Enter" && idx >= 0) { e.preventDefault(); onSelect(items[idx]); trigger.focus(); }
    else if (e.key === "Escape") { e.preventDefault(); closeAllDropdowns(); trigger.focus(); }
  });
}

if (countryTrigger && countryMenu) {
  countryMenu.querySelectorAll("li[role='option']").forEach((li) => { if (!li.hasAttribute("tabindex")) li.tabIndex = -1; });
  countryTrigger.addEventListener("click", (e) => {
    e.stopPropagation();
    const isOpen = !countryMenu.hidden;
    closeAllDropdowns();
    countryMenu.hidden = isOpen;
    countryTrigger.setAttribute("aria-expanded", String(!isOpen));
    if (!isOpen) { countryMenu.scrollTop = 0; (countryMenu.querySelector("li[aria-selected='true']") || countryMenu.querySelector("li"))?.focus(); }
  });
  countryMenu.addEventListener("click", (e) => { const li = e.target.closest("li[role='option']"); if (li) selectCountryOption(li); });
  attachDropdownKeyboard(countryTrigger, countryMenu, selectCountryOption);
}

if (platformTrigger && platformMenu) {
  platformMenu.querySelectorAll("li[role='option']").forEach((li) => { if (!li.hasAttribute("tabindex")) li.tabIndex = -1; });
  platformTrigger.addEventListener("click", (e) => {
    e.stopPropagation();
    const isOpen = !platformMenu.hidden;
    closeAllDropdowns();
    platformMenu.hidden = isOpen;
    platformTrigger.setAttribute("aria-expanded", String(!isOpen));
    if (!isOpen) { platformMenu.scrollTop = 0; (platformMenu.querySelector("li[aria-selected='true']") || platformMenu.querySelector("li"))?.focus(); }
  });
  platformMenu.addEventListener("click", (e) => { const li = e.target.closest("li[role='option']"); if (li) selectPlatformOption(li); });
  attachDropdownKeyboard(platformTrigger, platformMenu, selectPlatformOption);
}

document.addEventListener("click", (e) => {
  if (!e.target.closest("#country-dropdown") && !e.target.closest("#platform-dropdown")) closeAllDropdowns();
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeAllDropdowns(); });

document.querySelectorAll(".preset-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const p = PRESETS[btn.dataset.preset];
    if (!p) return;
    Object.entries(p).forEach(([k, v]) => {
      if (k === "stress_level") {
        stressHidden.value = v;
        stressButtons.forEach((b) => b.classList.toggle("active", b.dataset.value === v));
        return;
      }
      setFieldValue(k, v);
    });
    syncPlatformDropdown(p.most_used_platform);
    playChime("section");
    handleFormMutation();
  });
});

function setDialSparklesEnabled(enabled) {
  sparklesEnabled = Boolean(enabled);
  localStorage.setItem(SPARKLES_KEY, String(sparklesEnabled));
  const canvas = document.getElementById("dial-sparkles");
  if (canvas) {
    canvas.style.display = sparklesEnabled ? "" : "none";
    if (!sparklesEnabled) {
      canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
      if (sparkleRafId) {
        cancelAnimationFrame(sparkleRafId);
        sparkleRafId = null;
      }
    } else if (typeof window.__mhsStartSparkles === "function") {
      window.__mhsStartSparkles();
    }
  }
}

function initDialSparkles() {
  const canvas = document.getElementById("dial-sparkles");
  const panel = document.querySelector(".result-panel");
  if (!canvas || !panel || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  let width = 0, height = 0;
  const particles = Array.from({ length: 16 }, (_, i) => ({
    x: Math.random(), y: Math.random(),
    vx: (Math.random() - 0.5) * 0.00028, vy: (Math.random() - 0.5) * 0.00024,
    size: 1.1 + (i % 3) * 0.75, phase: Math.random() * Math.PI * 2,
    speed: 0.018 + Math.random() * 0.022, isWhite: i % 3 === 0
  }));

  function resize() {
    const rect = panel.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(1, rect.width); height = Math.max(1, rect.height);
    canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawStar(x, y, radius, alpha, color) {
    ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 8;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 === 0 ? radius * 1.65 : radius * 0.45;
      const angle = (i * Math.PI) / 4;
      const px = x + Math.cos(angle) * r, py = y + Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill(); ctx.restore();
  }

  resize();
  window.addEventListener("resize", resize);

  function frame() {
    if (!sparklesEnabled) {
      sparkleRafId = null;
      return;
    }
    const accent = getComputedStyle(panel).getPropertyValue("--gauge-accent").trim() || "#00DDF5";
    const boost = panel.classList.contains("is-calculating") || panel.classList.contains("pulse-celebrate") ? 1.35 : 0.85;
    ctx.clearRect(0, 0, width, height);
    for (const p of particles) {
      p.x += p.vx * boost; p.y += p.vy * boost; p.phase += p.speed * boost;
      if (p.x < -0.05) p.x = 1.05; if (p.x > 1.05) p.x = -0.05;
      if (p.y < -0.05) p.y = 1.05; if (p.y > 1.05) p.y = -0.05;
      const twinkle = (Math.sin(p.phase) + 1) * 0.5;
      drawStar(p.x * width, p.y * height, p.size, (0.14 + twinkle * 0.58) * (p.isWhite ? 0.75 : 1), p.isWhite ? "#F4F8FC" : accent);
    }
    sparkleRafId = requestAnimationFrame(frame);
  }

  window.__mhsStartSparkles = () => {
    if (!sparkleRafId && sparklesEnabled) sparkleRafId = requestAnimationFrame(frame);
  };

  setDialSparklesEnabled(sparklesEnabled);
}

// Step-by-Step Dialog Box Controller
(() => {
  if (!form) return;

  if (!document.getElementById("mhs-step-dialog-styles")) {
    const style = document.createElement("style");
    style.id = "mhs-step-dialog-styles";
    style.textContent = `
      .step-dialog-launcher {
        display: inline-flex; align-items: center; gap: 8px;
        font-family: var(--font-mono, monospace); font-size: 12px; font-weight: 700;
        padding: 8px 14px; border-radius: 999px;
        border: 1px solid color-mix(in srgb, var(--cyan, #00DDF5) 45%, var(--pine, #006F78));
        background: linear-gradient(135deg, var(--pine-deep, #0B1D2B), var(--pine, #006F78));
        color: var(--on-pine, #F4F8FC); cursor: pointer;
        box-shadow: 0 8px 20px -10px color-mix(in srgb, var(--cyan, #00DDF5) 45%, transparent);
        transition: transform 160ms ease, box-shadow 200ms ease;
      }
      .step-dialog-launcher:hover {
        transform: translateY(-1px);
        box-shadow: 0 12px 26px -10px color-mix(in srgb, var(--cyan, #00DDF5) 65%, transparent);
      }
      .step-dialog-backdrop[hidden] { display: none !important; }
      .step-dialog-backdrop {
        position: fixed; inset: 0; z-index: 4000; display: grid; place-items: center;
        padding: clamp(12px, 3vw, 24px); background: rgba(5, 11, 18, 0.74); backdrop-filter: blur(10px);
      }
      .step-dialog {
        width: min(560px, 100%); border-radius: 18px;
        border: 1px solid color-mix(in srgb, var(--cyan, #00DDF5) 45%, transparent);
        background:
          radial-gradient(420px 190px at 50% 0%, color-mix(in srgb, var(--cyan, #00DDF5) 22%, transparent), transparent 70%),
          linear-gradient(165deg, var(--pine-deep, #0B1D2B) 0%, #050B12 100%);
        color: var(--on-deep, #F4F8FC);
        box-shadow: 0 28px 70px -18px rgba(0, 0, 0, 0.8), 0 0 0 1px color-mix(in srgb, var(--cyan, #00DDF5) 20%, transparent);
        overflow: hidden; animation: mhsDialogPop 220ms cubic-bezier(0.22, 1, 0.36, 1);
      }
      @keyframes mhsDialogPop {
        from { opacity: 0; transform: translateY(10px) scale(0.98); }
        to   { opacity: 1; transform: translateY(0) scale(1); }
      }
      .step-dialog-head {
        display: flex; align-items: center; justify-content: space-between; gap: 12px;
        padding: 16px 20px; border-bottom: 1px solid color-mix(in srgb, var(--cyan, #00DDF5) 18%, rgba(244, 248, 252, 0.14));
      }
      .step-brand { display: inline-flex; align-items: center; gap: 10px; min-width: 0; }
      .step-brand-svg {
        width: 32px; height: 32px; flex-shrink: 0; border-radius: 9px;
        box-shadow: 0 0 14px color-mix(in srgb, var(--cyan, #00DDF5) 35%, transparent);
      }
      .step-brand-title { font-family: var(--font-mono, monospace); font-size: 12px; font-weight: 700; color: var(--on-deep, #F4F8FC); }
      .step-brand-sub { font-size: 11px; color: color-mix(in srgb, var(--on-deep, #F4F8FC) 72%, var(--cyan, #00DDF5)); }
      .step-dialog-close {
        width: 34px; height: 34px; border-radius: 999px;
        border: 1px solid color-mix(in srgb, var(--on-deep, #F4F8FC) 24%, transparent);
        background: color-mix(in srgb, var(--on-deep, #F4F8FC) 8%, transparent);
        color: var(--on-deep, #F4F8FC); display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
      }
      .step-dialog-close:hover { border-color: var(--cyan, #00DDF5); color: var(--cyan, #00DDF5); }
      .step-progress-wrap { height: 4px; background: rgba(244, 248, 252, 0.1); }
      .step-progress-bar {
        height: 100%; width: 0%;
        background: linear-gradient(90deg, var(--pine, #006F78), var(--cyan, #00DDF5));
        transition: width 260ms ease;
      }
      .step-dialog-body { padding: 20px; display: flex; flex-direction: column; gap: 14px; }
      .step-meta-row {
        display: flex; align-items: center; justify-content: space-between; gap: 8px;
        font-family: var(--font-mono, monospace); font-size: 11.5px; color: #B8CEDD;
      }
      .step-badge {
        display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px;
        background: color-mix(in srgb, var(--cyan, #00DDF5) 16%, transparent);
        border: 1px solid color-mix(in srgb, var(--cyan, #00DDF5) 45%, transparent);
        color: var(--cyan, #00DDF5); font-weight: 700;
      }
      .step-stage {
        padding: 16px; border-radius: 12px;
        border: 1px solid color-mix(in srgb, var(--cyan, #00DDF5) 22%, rgba(244, 248, 252, 0.16));
        background: color-mix(in srgb, var(--pine-deep, #0B1D2B) 75%, rgba(244, 248, 252, 0.04));
        display: flex; flex-direction: column; gap: 10px;
      }
      .step-stage label, .step-stage .hint { color: #D7E6F0; }
      .step-stage input[type="text"], .step-stage input[type="number"], .step-stage select, .step-stage .flag-trigger {
        background: #050B12; color: #F4F8FC; border-color: color-mix(in srgb, var(--cyan, #00DDF5) 35%, rgba(244, 248, 252, 0.22));
      }
      .step-stage .flag-menu { background: var(--pine-deep, #0B1D2B); border-color: color-mix(in srgb, var(--cyan, #00DDF5) 35%, transparent); }
      .step-stage .flag-menu li { color: #F4F8FC; }
      .step-stage .range-sync { accent-color: var(--cyan, #00DDF5); }
      .step-insight {
        padding: 9px 12px; border-radius: 10px;
        border: 1px solid color-mix(in srgb, var(--cyan, #00DDF5) 32%, transparent);
        background: color-mix(in srgb, var(--pine, #006F78) 28%, transparent);
        color: #E3F8FC; font-family: var(--font-mono, monospace); font-size: 11.5px; line-height: 1.45;
      }
      .step-dialog-error {
        padding: 9px 12px; border-radius: 8px; border: 1px solid rgba(251, 113, 133, 0.75);
        background: rgba(127, 29, 29, 0.45); color: #FFE4E6; font-family: var(--font-mono, monospace); font-size: 11.5px;
      }
      .step-dialog-foot {
        display: flex; align-items: center; justify-content: space-between; gap: 10px;
        padding: 14px 20px 18px; border-top: 1px solid color-mix(in srgb, var(--cyan, #00DDF5) 16%, rgba(244, 248, 252, 0.14));
      }
      .step-dialog-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .step-btn {
        display: inline-flex; align-items: center; gap: 5px; font-size: 13px; font-weight: 700;
        padding: 10px 14px; border-radius: 10px; border: 1px solid rgba(244, 248, 252, 0.22);
        background: rgba(244, 248, 252, 0.08); color: #F4F8FC; cursor: pointer;
      }
      .step-btn.primary {
        border-color: var(--cyan, #00DDF5); background: linear-gradient(135deg, var(--pine, #006F78), var(--cyan, #00DDF5));
        color: var(--on-cyan, #050B12);
      }
      .step-btn:disabled { opacity: 0.45; cursor: not-allowed; }
    `;
    document.head.appendChild(style);
  }

  const STEP_CONFIG = [
    { id: "age", icon: "cake", section: "01 Profile" },
    { id: "gender", icon: "wc", section: "01 Profile" },
    { id: "country", icon: "public", section: "01 Profile" },
    { id: "academic_level", icon: "school", section: "02 Habits" },
    { id: "most_used_platform", icon: "apps", section: "02 Habits" },
    { id: "purpose_of_use", icon: "target", section: "02 Habits" },
    { id: "avg_daily_usage_hours", icon: "smartphone", section: "02 Habits" },
    { id: "daily_unlocks", icon: "lock_open", section: "02 Habits" },
    { id: "study_hours", icon: "menu_book", section: "03 Lifestyle" },
    { id: "physical_activity_hours", icon: "directions_run", section: "03 Lifestyle" },
    { id: "sleep_hours_per_night", icon: "bedtime", section: "03 Lifestyle" },
    { id: "stress_level", icon: "psychology", section: "03 Lifestyle" }
  ];

  const steps = STEP_CONFIG
    .map((cfg) => {
      const field = document.getElementById(cfg.id)?.closest(".field");
      return field ? { ...cfg, field, parent: field.parentElement, nextSibling: field.nextElementSibling } : null;
    })
    .filter(Boolean);

  if (!steps.length) return;

  const SVG_BRAND_MARK = `
    <svg class="step-brand-svg" viewBox="0 0 36 36" aria-hidden="true">
      <rect width="36" height="36" rx="10" fill="rgba(5, 11, 18, 0.14)"/>
      <rect x="1" y="1" width="34" height="34" rx="9" fill="none" stroke="var(--on-pine, #050B12)" stroke-opacity="0.35" stroke-width="1.5"/>
      <path d="M7 23h5l2.5-8 4 12 3-10 2.5 6H29" fill="none" stroke="var(--on-pine, #050B12)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="29" cy="11" r="2.5" fill="var(--on-pine, #050B12)"/>
    </svg>
  `;

  const modeBar = document.querySelector(".mode-bar");
  const launchBtn = document.createElement("button");
  launchBtn.type = "button";
  launchBtn.id = "open-step-dialog-btn";
  launchBtn.className = "step-dialog-launcher";
  launchBtn.innerHTML = `${SVG_BRAND_MARK}<span>Guided Steps</span>`;
  if (modeBar) modeBar.appendChild(launchBtn);
  else form.prepend(launchBtn);

  const backdrop = document.createElement("div");
  backdrop.id = "step-dialog-backdrop";
  backdrop.className = "step-dialog-backdrop";
  backdrop.hidden = true;
  backdrop.style.display = "none";
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");
  backdrop.setAttribute("aria-labelledby", "step-dialog-title");
  backdrop.innerHTML = `
    <div class="step-dialog">
      <div class="step-dialog-head">
        <div class="step-brand">
          ${SVG_BRAND_MARK}
          <div>
            <div class="step-brand-title" id="step-dialog-title">Mental Health Signal · Guided Check-In</div>
            <div class="step-brand-sub" id="step-dialog-budget">0.0h / 24h logged</div>
          </div>
        </div>
        <button type="button" class="step-dialog-close" id="step-dialog-close" aria-label="Close dialog">
          <span class="mi" aria-hidden="true">close</span>
        </button>
      </div>
      <div class="step-progress-wrap">
        <div class="step-progress-bar" id="step-progress-bar"></div>
      </div>
      <div class="step-dialog-body">
        <div class="step-meta-row">
          <span class="step-badge" id="step-badge"><span class="mi" aria-hidden="true">tune</span> Step 1 of ${steps.length}</span>
          <span id="step-section-label">01 Profile</span>
        </div>
        <div class="step-stage" id="step-stage"></div>
        <div class="step-insight" id="step-insight" role="status"></div>
        <div class="step-dialog-error" id="step-dialog-error" hidden></div>
      </div>
      <div class="step-dialog-foot">
        <button type="button" class="step-btn" id="step-prev-btn">
          <span class="mi" aria-hidden="true">arrow_back</span> Back
        </button>
        <div class="step-dialog-actions">
          <button type="button" class="step-btn" id="step-sound-btn" aria-pressed="false" title="Toggle micro-chimes">
            <span class="mi" aria-hidden="true">volume_off</span> Sound
          </button>
          <button type="button" class="step-btn" id="step-skip-btn">View Form</button>
          <button type="button" class="step-btn primary" id="step-next-btn">
            Next <span class="mi" aria-hidden="true">arrow_forward</span>
          </button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(backdrop);

  const stage = backdrop.querySelector("#step-stage");
  const badge = backdrop.querySelector("#step-badge");
  const sectionLabel = backdrop.querySelector("#step-section-label");
  const progressBar = backdrop.querySelector("#step-progress-bar");
  const budgetEl = backdrop.querySelector("#step-dialog-budget");
  const insightEl = backdrop.querySelector("#step-insight");
  const errorBox = backdrop.querySelector("#step-dialog-error");
  const closeBtn = backdrop.querySelector("#step-dialog-close");
  const prevBtn = backdrop.querySelector("#step-prev-btn");
  const soundBtn = backdrop.querySelector("#step-sound-btn");
  const nextBtn = backdrop.querySelector("#step-next-btn");
  const skipBtn = backdrop.querySelector("#step-skip-btn");

  let stepIndex = 0;
  let activeStep = null;

  function syncSoundButton() {
    if (!soundBtn) return;
    soundBtn.setAttribute("aria-pressed", String(soundEnabled));
    soundBtn.innerHTML = `<span class="mi" aria-hidden="true">${soundEnabled ? "volume_up" : "volume_off"}</span> ${soundEnabled ? "Sound On" : "Sound"}`;
  }

  function getStepInsight(stepId, p) {
    const hints = {
      age: `Baseline calibrated for age ${p.age}.`,
      gender: `Profile tag set to ${p.gender}.`,
      country: `Region mapped to ${mapCountry(p.country)}.`,
      academic_level: `${p.academic_level} workload context active.`,
      most_used_platform: `Tracking ${p.most_used_platform} as your primary feed.`,
      purpose_of_use: p.purpose_of_use === "Education" ? "Study-first usage supports cleaner focus." : "Watch for late-night scroll creep.",
      avg_daily_usage_hours: p.avg_daily_usage_hours <= 3.5 ? "Screen time is in a manageable window." : "Heavy screen time — consider a wind-down cutoff.",
      daily_unlocks: p.daily_unlocks <= 65 ? "Low-to-moderate check-in frequency." : "Frequent unlocks can fragment attention.",
      study_hours: p.study_hours >= 4 ? "Solid study block logged." : "Small, consistent blocks beat cramming.",
      physical_activity_hours: p.physical_activity_hours >= 0.7 ? "Movement is helping offset screen strain." : "Even 15–20 min of movement lifts recovery.",
      sleep_hours_per_night: p.sleep_hours_per_night >= 7 ? "Strong sleep anchor for cognitive recovery." : "Short sleep lowers stress resilience.",
      stress_level: p.stress_level === "Low" ? "Calm baseline detected." : p.stress_level === "Very High" ? "High strain — keep tonight's expectations light." : "Moderate load — pacing matters."
    };

    return hints[stepId] || "";
  }

  function returnActiveField() {
    if (!activeStep) return;
    const { field, parent, nextSibling } = activeStep;
    if (nextSibling && nextSibling.parentElement === parent) parent.insertBefore(field, nextSibling);
    else parent.appendChild(field);
    activeStep = null;
  }

  function syncDialogMeta() {
    const total = getDailyHoursTotal();
    if (budgetEl) {
      budgetEl.textContent = `${total.toFixed(1)}h / 24h logged`;
      budgetEl.style.color = total > 24 ? "#FB7185" : "";
    }
    const current = steps[stepIndex];
    if (insightEl && current) {
      const text = getStepInsight(current.id, buildApiPayload()).trim();
      insightEl.hidden = !text;
      insightEl.textContent = text;
    }
    const errText = current?.field.querySelector(".error-msg")?.textContent?.trim();
    if (errorBox) {
      errorBox.hidden = !errText;
      errorBox.textContent = errText || "";
    }
  }

  function renderStep(idx) {
    stepIndex = Math.max(0, Math.min(steps.length - 1, idx));
    returnActiveField();

    const current = steps[stepIndex];
    activeStep = current;
    stage.innerHTML = "";
    stage.appendChild(current.field);

    badge.innerHTML = `<span class="mi" aria-hidden="true">${current.icon}</span> Step ${stepIndex + 1} of ${steps.length}`;
    sectionLabel.textContent = current.section;
    progressBar.style.width = `${((stepIndex + 1) / steps.length) * 100}%`;

    prevBtn.disabled = stepIndex === 0;
    nextBtn.innerHTML =
      stepIndex === steps.length - 1
        ? `<span class="mi" aria-hidden="true">bolt</span> Predict Score`
        : `Next <span class="mi" aria-hidden="true">arrow_forward</span>`;

    applySmartFormRules();
    syncDialogMeta();

    const focusTarget = current.field.querySelector(
      "input:not([type='hidden']):not([type='range']), select, button.flag-trigger, button.seg-btn"
    );
    focusTarget?.focus({ preventScroll: true });
  }

  function openDialog(startAt = 0) {
    closeAllDropdowns();
    syncSoundButton();
    refreshDialTheme();
    backdrop.hidden = false;
    backdrop.style.display = "grid";
    document.body.style.overflow = "hidden";
    playChime("tick");
    renderStep(startAt);
    if (typeof mhsScheduleContrastGuard === "function") mhsScheduleContrastGuard();
  }

  function closeDialog() {
    returnActiveField();
    closeAllDropdowns();
    backdrop.hidden = true;
    backdrop.style.display = "none";
    if (!anyOverlayOpen()) {
      document.body.style.overflow = "";
    }
    mountThemeButtonLeftOfSlider();
    launchBtn.focus({ preventScroll: true });
  }

  soundBtn.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    localStorage.setItem(SOUND_KEY, String(soundEnabled));
    syncSoundButton();
    const toggle = document.getElementById("mhs-sound-enabled");
    if (toggle) toggle.checked = soundEnabled;
    if (soundEnabled) playChime("section");
  });

  launchBtn.addEventListener("click", () => openDialog(0));
  closeBtn.addEventListener("click", closeDialog);
  skipBtn.addEventListener("click", closeDialog);
  backdrop.addEventListener("click", (e) => { if (e.target === backdrop) closeDialog(); });
  prevBtn.addEventListener("click", () => {
    playChime("tick");
    renderStep(stepIndex - 1);
  });

  nextBtn.addEventListener("click", () => {
    if (stepIndex < steps.length - 1) {
      const leavingSection = steps[stepIndex].section;
      const enteringSection = steps[stepIndex + 1].section;
      playChime(leavingSection !== enteringSection ? "section" : "tick");
      renderStep(stepIndex + 1);
      return;
    }
    closeDialog();
    openResultModal();
    form.requestSubmit();
  });

  stage.addEventListener("input", syncDialogMeta);
  stage.addEventListener("change", syncDialogMeta);
  stage.addEventListener("click", () => requestAnimationFrame(syncDialogMeta));

  document.addEventListener("keydown", (e) => {
    if (backdrop.hidden) return;
    if (e.key === "Escape") { e.preventDefault(); closeDialog(); }
    else if (e.key === "Enter" && e.target instanceof HTMLInputElement && e.target.type !== "submit") {
      e.preventDefault();
      nextBtn.click();
    }
  });
})();

// --- Global Click Ripple/Spark Effect + Hold Charge + Zone Audio ---
(() => {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  if (!document.getElementById("mhs-global-click-fx-styles")) {
    const style = document.createElement("style");
    style.id = "mhs-global-click-fx-styles";
    style.textContent = `
      .mhs-click-fx {
        position: fixed; left: 0; top: 0; width: 0; height: 0; pointer-events: none; z-index: 9999;
        --fx-color: var(--cyan, #00DDF5); --fx-glow: var(--pine, #006F78);
        transform: translate(var(--x, -9999px), var(--y, -9999px));
      }
      .mhs-hold-ring {
        position: absolute; left: 0; top: 0; width: 24px; height: 24px; margin: -12px 0 0 -12px;
        border-radius: 999px; border: 2px dashed var(--fx-color);
        box-shadow: 0 0 14px color-mix(in srgb, var(--fx-color) 55%, transparent);
        opacity: 0.88; transform: scale(1.6);
        transition: transform 60ms linear, border-color 120ms ease, box-shadow 120ms ease;
      }
      .mhs-click-ring {
        position: absolute; left: 0; top: 0; width: 14px; height: 14px; margin: -7px 0 0 -7px;
        border-radius: 999px; border: 2px solid var(--fx-color);
        box-shadow: 0 0 calc(10px * var(--intensity, 1)) color-mix(in srgb, var(--fx-color) 75%, transparent);
        animation: mhsClickRing var(--dur, 460ms) cubic-bezier(0.16, 1, 0.3, 1) forwards;
      }
      .mhs-click-spark {
        position: absolute; left: 0; top: 0;
        width: calc(4px + 3px * var(--intensity, 1)); height: calc(4px + 3px * var(--intensity, 1));
        margin: -3px 0 0 -3px; border-radius: 999px; background: var(--fx-color);
        box-shadow: 0 0 calc(6px * var(--intensity, 1)) var(--fx-glow);
        animation: mhsClickSpark var(--dur, 420ms) cubic-bezier(0.16, 1, 0.3, 1) forwards;
      }
      @keyframes mhsClickRing {
        0%   { opacity: 0.98; transform: scale(0.35); }
        100% { opacity: 0;    transform: scale(calc(2.4 + 2.2 * var(--intensity, 1))); }
      }
      @keyframes mhsClickSpark {
        0%   { opacity: 1; transform: translate(0, 0) scale(calc(0.8 + 0.5 * var(--intensity, 1))); }
        100% { opacity: 0; transform: translate(var(--dx), var(--dy)) scale(0.15); }
      }
    `;
    document.head.appendChild(style);
  }

  const ACTION_SELECTOR = [
    "button", "[role='button']", "input[type='submit']", "input[type='button']",
    "a.btn", ".mode-btn", ".preset-btn", ".seg-btn", ".step-btn"
  ].join(",");

  function getThemeColors() {
    const cs = getComputedStyle(document.documentElement);
    const cyan = cs.getPropertyValue("--cyan").trim() || "#00DDF5";
    const pine = cs.getPropertyValue("--pine").trim() || "#006F78";
    const deep = cs.getPropertyValue("--pine-deep").trim() || "#0B1D2B";
    const isLight = document.documentElement.dataset.appearance === "light";
    const highlight = isLight ? deep : "#F4F8FC";
    return { cyan, pine, deep, highlight, isLight };
  }

  function getZonePalette(zone, theme) {
    if (zone === "submit") return { color: theme.cyan, glow: theme.highlight };
    if (zone === "reset") return { color: "#FB7185", glow: theme.deep };
    if (zone === "preset") return { color: theme.pine, glow: theme.cyan };
    if (zone === "result") return { color: theme.cyan, glow: theme.pine };
    if (zone === "control") return { color: theme.pine, glow: theme.highlight };
    return { color: theme.cyan, glow: theme.pine };
  }

  function classifyTarget(el, x) {
    if (!el) return { zone: "canvas", freq: 360 + (x / Math.max(1, window.innerWidth)) * 420 };
    if (el.matches("#submit-btn, .step-btn.primary")) return { zone: "submit", freq: 660 };
    if (el.matches("#reset-btn, #form-reset-btn, #step-dialog-close, .result-modal-close, [data-action='reset']")) return { zone: "reset", freq: 210 };
    if (el.matches(".preset-btn, .mode-btn, #open-step-dialog-btn")) return { zone: "preset", freq: 587.33 };
    if (el.closest(".result-panel")) return { zone: "result", freq: 783.99 };
    if (el.closest("form, .step-stage, .seg-group, .flag-dropdown")) return { zone: "control", freq: 490 };
    return { zone: "canvas", freq: 360 + (x / Math.max(1, window.innerWidth)) * 420 };
  }

  function playZoneSound(zone, baseFreq, intensity, heldMs) {
    if (!soundEnabled) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === "suspended") audioCtx.resume();

      const gainScale = getConfiguredSoundGain();
      if (gainScale <= 0) return;

      const now = audioCtx.currentTime;
      const gainPeak = Math.min(0.12, (0.025 + intensity * 0.065) * gainScale);
      const holdLift = Math.min(260, (heldMs / 1000) * 190);
      const f = baseFreq + holdLift;

      const tone = (freq, dur, type = "sine", delay = 0, mult = 1) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now + delay);
        if (zone === "reset") osc.frequency.exponentialRampToValueAtTime(Math.max(90, freq * 0.62), now + delay + dur);
        gain.gain.setValueAtTime(0.0001, now + delay);
        gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainPeak * mult), now + delay + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + delay);
        osc.stop(now + delay + dur + 0.02);
      };

      if (zone === "submit") { tone(f, 0.14, "triangle", 0, 1); tone(f * 1.25, 0.22, "sine", 0.06, 0.85); }
      else if (zone === "reset") { tone(f, 0.19, "sawtooth", 0, 0.45); }
      else if (zone === "preset") { tone(f, 0.12, "sine", 0, 0.9); tone(f * 1.5, 0.16, "triangle", 0.045, 0.55); }
      else if (zone === "result") { tone(f, 0.18, "sine", 0, 0.75); }
      else if (zone === "control") { tone(f, 0.06, "triangle", 0, 0.7); }
      else { tone(f, 0.085, "sine", 0, 0.65); }
    } catch { /* ignore audio restrictions */ }
  }

  function spawnReleaseBurst(x, y, intensity, heldMs, zone) {
    const mode = document.documentElement.dataset.mhsTouchFx || (sparklesEnabled ? "burst" : "off");
    if (mode === "off") return;

    const theme = getThemeColors();
    const zonePalette = getZonePalette(zone, theme);

    const host = document.createElement("div");
    host.className = "mhs-click-fx";
    const durMs = Math.round(380 + intensity * 320);
    host.style.setProperty("--x", `${x}px`);
    host.style.setProperty("--y", `${y}px`);
    host.style.setProperty("--intensity", intensity.toFixed(2));
    host.style.setProperty("--dur", `${durMs}ms`);
    host.style.setProperty("--fx-color", zonePalette.color);
    host.style.setProperty("--fx-glow", zonePalette.glow);

    const ring = document.createElement("span");
    ring.className = "mhs-click-ring";
    host.appendChild(ring);

    if (mode === "burst") {
      const sparkCount = Math.round(5 + intensity * 11);
      for (let i = 0; i < sparkCount; i++) {
        const angle = (Math.PI * 2 * i) / sparkCount + (Math.random() - 0.5) * 0.35;
        const dist = (14 + intensity * 38) + Math.random() * (8 + intensity * 14);
        const spark = document.createElement("span");
        spark.className = "mhs-click-spark";
        spark.style.setProperty("--dx", `${(Math.cos(angle) * dist).toFixed(1)}px`);
        spark.style.setProperty("--dy", `${(Math.sin(angle) * dist).toFixed(1)}px`);
        host.appendChild(spark);
      }
    }

    document.body.appendChild(host);
    setTimeout(() => host.remove(), durMs + 120);
  }

  let activeHold = null;

  function cleanupHold() {
    if (!activeHold) return;
    cancelAnimationFrame(activeHold.raf);
    activeHold.host.remove();
    activeHold = null;
  }

  document.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button !== 0) return;
      cleanupHold();

      const mode = document.documentElement.dataset.mhsTouchFx || (sparklesEnabled ? "burst" : "off");
      const target = e.target instanceof Element ? e.target : null;
      const actionEl = target ? target.closest(ACTION_SELECTOR) : null;
      const disabled = Boolean(actionEl && actionEl.disabled);
      const meta = classifyTarget(disabled ? null : actionEl, e.clientX);

      let host = null;
      let ring = null;

      if (mode !== "off") {
        const theme = getThemeColors();
        const zonePalette = getZonePalette(meta.zone, theme);
        host = document.createElement("div");
        host.className = "mhs-click-fx";
        host.style.setProperty("--x", `${e.clientX}px`);
        host.style.setProperty("--y", `${e.clientY}px`);
        host.style.setProperty("--fx-color", zonePalette.color);
        host.style.setProperty("--fx-glow", zonePalette.glow);

        ring = document.createElement("span");
        ring.className = "mhs-hold-ring";
        host.appendChild(ring);
        document.body.appendChild(host);
      }

      const startTime = performance.now();
      const basePressure = typeof e.pressure === "number" && e.pressure > 0 ? Math.min(1, e.pressure) : 0.55;

      const tickHold = (now) => {
        if (!activeHold || !host || !ring) return;
        const liveTheme = getThemeColors();
        const livePalette = getZonePalette(activeHold.meta.zone, liveTheme);
        const heldMs = now - startTime;
        const charge = Math.min(1, heldMs / 1200);
        const scale = Math.max(0.45, 1.75 - charge * 1.25);

        host.style.setProperty("--fx-color", livePalette.color);
        host.style.setProperty("--fx-glow", livePalette.glow);
        ring.style.transform = `scale(${scale.toFixed(2)})`;
        ring.style.borderStyle = charge > 0.65 ? "solid" : "dashed";
        ring.style.borderColor = charge > 0.75 ? liveTheme.highlight : livePalette.color;
        activeHold.raf = requestAnimationFrame(tickHold);
      };

      activeHold = {
        host, startTime, x: e.clientX, y: e.clientY, basePressure, meta,
        skipSound: actionEl?.id === "step-sound-btn",
        raf: host ? requestAnimationFrame(tickHold) : 0
      };
    },
    { capture: true, passive: true }
  );

  function finishHold(e) {
    if (!activeHold) return;
    const { startTime, x, y, basePressure, meta, skipSound } = activeHold;
    cleanupHold();

    const heldMs = Math.max(0, performance.now() - startTime);
    const holdFactor = Math.min(1, heldMs / 1100);
    const releasePressure = e && typeof e.pressure === "number" && e.pressure > 0 ? Math.min(1, e.pressure) : basePressure;
    const intensity = Math.max(0.35, Math.min(1, releasePressure * 0.45 + holdFactor * 0.65 + (heldMs < 90 ? 0.1 : 0)));

    spawnReleaseBurst(e?.clientX ?? x, e?.clientY ?? y, intensity, heldMs, meta.zone);
    if (!skipSound) playZoneSound(meta.zone, meta.freq, intensity, heldMs);
  }

  window.addEventListener("pointerup", finishHold, { capture: true, passive: true });
  window.addEventListener("pointercancel", cleanupHold, { capture: true, passive: true });
})();

ensureMedicalDisclaimers();
initThemeControls();
mountThemeButtonLeftOfSlider();
initDialSparkles();
drawTicks();
hydrateFromQueryParams();
updateCountryHint();
updatePayloadPreview();
resetGaugeVisual();
setHasScoreDocked(false);
showState("idle");

const initialParams = new URLSearchParams(window.location.search);
if (!(initialParams.get("country") || "").trim()) detectLocation();
if (initialParams.get("autorun") === "1" || initialParams.get("run") === "1") form.requestSubmit();

/* Pro Typography, Density & Motion Theme Controls + Safeguards */
const TYPO_KEY = "mhs_typography_v1";

const FONT_STACKS = {
  editorial: {
    display: "'Instrument Serif', Georgia, serif",
    body: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif",
    mono: "'Geist Mono', 'SFMono-Regular', monospace",
    label: "Editorial Serif"
  },
  modern: {
    display: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif",
    body: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif",
    mono: "'Geist Mono', 'SFMono-Regular', monospace",
    label: "Modern Sans"
  },
  technical: {
    display: "'Geist Mono', 'SFMono-Regular', monospace",
    body: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif",
    mono: "'Geist Mono', 'SFMono-Regular', monospace",
    label: "Technical Mono"
  }
};

function getDefaultTypography() {
  return {
    fontPack: "editorial",
    fontScale: 100,
    lineHeight: 1.5,
    letterSpacing: 0,
    radiusScale: 1,
    density: "comfortable",
    motion: "full"
  };
}

function sanitizeTypography(raw) {
  const def = getDefaultTypography();
  const src = raw && typeof raw === "object" ? raw : {};
  const fontPack = Object.prototype.hasOwnProperty.call(FONT_STACKS, src.fontPack) ? src.fontPack : def.fontPack;
  const fontScale = Math.max(85, Math.min(125, Number(src.fontScale) || def.fontScale));
  const lineHeight = Math.max(1.35, Math.min(1.8, Number(src.lineHeight) || def.lineHeight));
  const letterSpacing = Math.max(-0.02, Math.min(0.06, Number(src.letterSpacing) || 0));
  const radiusScale = Math.max(0.5, Math.min(1.4, Number(src.radiusScale) || def.radiusScale));
  const density = ["compact", "comfortable", "spacious"].includes(src.density) ? src.density : def.density;
  const motion = ["full", "reduced", "off"].includes(src.motion) ? src.motion : def.motion;
  return { fontPack, fontScale, lineHeight, letterSpacing, radiusScale, density, motion };
}

function applyTypographySettings(rawSettings, persist = true) {
  const cfg = sanitizeTypography(rawSettings);
  const stack = FONT_STACKS[cfg.fontPack];
  const root = document.documentElement;

  root.style.setProperty("--font-display", stack.display);
  root.style.setProperty("--font-body", stack.body);
  root.style.setProperty("--font-mono", stack.mono);
  root.style.setProperty("--ui-font-scale", String(cfg.fontScale / 100));
  root.style.setProperty("--ui-line-height", String(cfg.lineHeight));
  root.style.setProperty("--ui-letter-spacing", `${cfg.letterSpacing.toFixed(3)}em`);
  root.style.setProperty("--ui-radius-scale", String(cfg.radiusScale));

  const densityPad = cfg.density === "compact" ? "0.82" : cfg.density === "spacious" ? "1.22" : "1";
  root.style.setProperty("--ui-density-scale", densityPad);
  root.setAttribute("data-ui-density", cfg.density);
  root.setAttribute("data-ui-motion", cfg.motion);

  if (persist) {
    try { localStorage.setItem(TYPO_KEY, JSON.stringify(cfg)); } catch (_) {}
  }
  syncTypographyControls(cfg);
  return cfg;
}

function syncTypographyControls(cfg) {
  const packSel = document.getElementById("mhs-font-pack");
  const scaleIn = document.getElementById("mhs-font-scale");
  const scaleVal = document.getElementById("mhs-font-scale-val");
  const lhIn = document.getElementById("mhs-line-height");
  const lhVal = document.getElementById("mhs-line-height-val");
  const lsIn = document.getElementById("mhs-letter-spacing");
  const lsVal = document.getElementById("mhs-letter-spacing-val");
  const radIn = document.getElementById("mhs-radius-scale");
  const radVal = document.getElementById("mhs-radius-scale-val");
  const densSel = document.getElementById("mhs-density");
  const motSel = document.getElementById("mhs-motion");

  if (packSel) packSel.value = cfg.fontPack;
  if (scaleIn) scaleIn.value = String(cfg.fontScale);
  if (scaleVal) scaleVal.textContent = `${cfg.fontScale}%`;
  if (lhIn) lhIn.value = String(cfg.lineHeight);
  if (lhVal) lhVal.textContent = cfg.lineHeight.toFixed(2);
  if (lsIn) lsIn.value = String(cfg.letterSpacing);
  if (lsVal) lsVal.textContent = `${cfg.letterSpacing >= 0 ? "+" : ""}${cfg.letterSpacing.toFixed(2)}em`;
  if (radIn) radIn.value = String(cfg.radiusScale);
  if (radVal) radVal.textContent = `${Math.round(cfg.radiusScale * 100)}%`;
  if (densSel) densSel.value = cfg.density;
  if (motSel) motSel.value = cfg.motion;
}

function initProThemeControls() {
  const drawer = document.getElementById("theme-popover");
  if (!drawer || document.getElementById("mhs-pro-theme-controls")) return;

  let saved = getDefaultTypography();
  try {
    const raw = localStorage.getItem(TYPO_KEY);
    if (raw) saved = sanitizeTypography(JSON.parse(raw));
  } catch (_) {}

  const wrap = document.createElement("div");
  wrap.id = "mhs-pro-theme-controls";
  wrap.className = "mhs-pro-controls";
  wrap.innerHTML = `
    <div class="mhs-pro-row">
      <label for="mhs-font-pack">Font Style</label>
      <select id="mhs-font-pack" class="mhs-pro-select">
        <option value="editorial">Editorial Serif</option>
        <option value="modern">Modern Sans</option>
        <option value="technical">Technical Mono</option>
      </select>
    </div>
    <div class="mhs-pro-row">
      <label for="mhs-font-scale">Font Size <span id="mhs-font-scale-val">100%</span></label>
      <input id="mhs-font-scale" type="range" min="85" max="125" step="1" value="100" />
    </div>
    <div class="mhs-pro-row">
      <label for="mhs-line-height">Line Height <span id="mhs-line-height-val">1.50</span></label>
      <input id="mhs-line-height" type="range" min="1.35" max="1.8" step="0.05" value="1.5" />
    </div>
    <div class="mhs-pro-row">
      <label for="mhs-letter-spacing">Tracking <span id="mhs-letter-spacing-val">+0.00em</span></label>
      <input id="mhs-letter-spacing" type="range" min="-0.02" max="0.06" step="0.01" value="0" />
    </div>
    <div class="mhs-pro-row">
      <label for="mhs-radius-scale">Corners <span id="mhs-radius-scale-val">100%</span></label>
      <input id="mhs-radius-scale" type="range" min="0.5" max="1.4" step="0.05" value="1" />
    </div>
    <div class="mhs-pro-grid-2">
      <div class="mhs-pro-row">
        <label for="mhs-density">Spacing</label>
        <select id="mhs-density" class="mhs-pro-select">
          <option value="compact">Compact</option>
          <option value="comfortable">Comfortable</option>
          <option value="spacious">Spacious</option>
        </select>
      </div>
      <div class="mhs-pro-row">
        <label for="mhs-motion">Motion</label>
        <select id="mhs-motion" class="mhs-pro-select">
          <option value="full">Full</option>
          <option value="reduced">Reduced</option>
          <option value="off">Off</option>
        </select>
      </div>
    </div>
    <button type="button" id="mhs-reset-pro-theme" class="mhs-pro-reset">Reset Typography & Layout</button>
  `;

  drawer.appendChild(wrap);
  applyTypographySettings(saved, false);

  const readCurrent = () => ({
    fontPack: document.getElementById("mhs-font-pack")?.value,
    fontScale: Number(document.getElementById("mhs-font-scale")?.value),
    lineHeight: Number(document.getElementById("mhs-line-height")?.value),
    letterSpacing: Number(document.getElementById("mhs-letter-spacing")?.value),
    radiusScale: Number(document.getElementById("mhs-radius-scale")?.value),
    density: document.getElementById("mhs-density")?.value,
    motion: document.getElementById("mhs-motion")?.value
  });

  wrap.addEventListener("input", () => applyTypographySettings(readCurrent(), true));
  wrap.addEventListener("change", () => applyTypographySettings(readCurrent(), true));

  document.getElementById("mhs-reset-pro-theme")?.addEventListener("click", () => {
    applyTypographySettings(getDefaultTypography(), true);
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initProThemeControls, { once: true });
} else {
  setTimeout(initProThemeControls, 0);
}

/* CSS-Respecting Contrast Guard (Never fights dark panels or container CSS) */
function mhsClamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function mhsParseColorToRgb(raw) {
  if (!raw || typeof raw !== "string") return null;
  const s = raw.trim().toLowerCase();
  if (s === "transparent" || s === "none") return null;

  const hexMatch = s.match(/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  if (hexMatch) {
    const h = hexMatch[1];
    if (h.length === 3 || h.length === 4) {
      return {
        r: parseInt(h[0] + h[0], 16),
        g: parseInt(h[1] + h[1], 16),
        b: parseInt(h[2] + h[2], 16),
        a: h.length === 4 ? parseInt(h[3] + h[3], 16) / 255 : 1
      };
    }
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
      a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1
    };
  }

  const rgbMatch = s.match(/^rgba?\(([^)]+)\)$/);
  if (rgbMatch) {
    const parts = rgbMatch[1].split(/[,/\s]+/).filter(Boolean);
    if (parts.length >= 3) {
      const parseChan = (p) => {
        if (p.endsWith("%")) return mhsClamp01(parseFloat(p) / 100) * 255;
        return Math.max(0, Math.min(255, parseFloat(p)));
      };
      let a = 1;
      if (parts.length >= 4) {
        const ap = parts[3];
        a = ap.endsWith("%") ? mhsClamp01(parseFloat(ap) / 100) : mhsClamp01(parseFloat(ap));
      }
      return { r: parseChan(parts[0]), g: parseChan(parts[1]), b: parseChan(parts[2]), a };
    }
  }
  return null;
}

function mhsRelLum(rgb) {
  const srgb = [rgb.r, rgb.g, rgb.b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * srgb[0] + 0.7152 * srgb[1] + 0.0722 * srgb[2];
}

function mhsContrast(fg, bg) {
  const l1 = mhsRelLum(fg);
  const l2 = mhsRelLum(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function mhsResolveEffectiveBg(el) {
  const canvasBg = mhsParseColorToRgb(getComputedStyle(document.body).backgroundColor) || { r: 11, g: 29, b: 43, a: 1 };
  let acc = { r: canvasBg.r, g: canvasBg.g, b: canvasBg.b, a: 1 };
  const chain = [];
  let cur = el;
  while (cur && cur !== document.documentElement) {
    chain.push(cur);
    cur = cur.parentElement;
  }
  chain.reverse();
  for (const node of chain) {
    const c = mhsParseColorToRgb(getComputedStyle(node).backgroundColor);
    if (!c || c.a <= 0.01) continue;
    const alpha = mhsClamp01(c.a);
    acc = {
      r: c.r * alpha + acc.r * (1 - alpha),
      g: c.g * alpha + acc.g * (1 - alpha),
      b: c.b * alpha + acc.b * (1 - alpha),
      a: 1
    };
  }
  return acc;
}

function mhsPickAccessibleInk(bgRgb, minRatio = 4.5) {
  const darkInk = { r: 5, g: 11, b: 18, a: 1 };
  const lightInk = { r: 244, g: 248, b: 252, a: 1 };
  const cDark = mhsContrast(darkInk, bgRgb);
  const cLight = mhsContrast(lightInk, bgRgb);
  if (cDark >= minRatio && cDark >= cLight) return "#050B12";
  if (cLight >= minRatio) return "#F4F8FC";
  return cDark >= cLight ? "#050B12" : "#F4F8FC";
}

function mhsIsLargeText(el, cs) {
  if (el.matches(".title, .score-number, .title-mi")) return true;
  const px = parseFloat(cs.fontSize) || 16;
  const weight = parseInt(cs.fontWeight, 10) || 400;
  return px >= 24 || (px >= 18.66 && weight >= 700);
}

const MHS_TEXT_TARGETS = [
  "label", ".hint", ".eyebrow", ".title", ".subtitle", ".presets-label",
  ".mode-btn", ".preset-btn", ".theme-mode-btn", ".seg-btn", ".mini-btn",
  ".flag-trigger", ".flag-menu li", ".payload-drawer summary",
  ".site-footer p", ".mhs-drawer-head", ".mhs-drawer-close",
  ".mhs-glow-label", ".mhs-pro-row label", ".mhs-pro-reset",
  ".step-dialog-launcher", ".step-brand-title", ".step-brand-sub",
  ".step-meta-row", ".step-badge", ".step-insight", ".step-btn"
].join(",");

function mhsIsProtectedSurface(el) {
  return Boolean(
    el.closest(
      ".result-panel, #theme-popover.mhs-theme-drawer, .step-dialog, #score-warning, #theme-btn, .submit-btn"
    )
  );
}

function mhsClearProtectedOverrides() {
  document
    .querySelectorAll(".result-panel [data-mhs-auto-ink], #theme-popover [data-mhs-auto-ink], .step-dialog [data-mhs-auto-ink], #score-warning [data-mhs-auto-ink]")
    .forEach((el) => {
      if (!(el instanceof HTMLElement)) return;
      el.style.removeProperty("color");
      delete el.dataset.mhsAutoInk;
    });
}

function mhsAuditAndFixTextContrast() {
  mhsGuardTimer = null;
  if (mhsIsApplyingGuard) return;
  mhsIsApplyingGuard = true;
  if (mhsGuardObserver) mhsGuardObserver.disconnect();

  try {
    mhsClearProtectedOverrides();

    const nodes = Array.from(document.querySelectorAll(MHS_TEXT_TARGETS));
    const reads = [];

    for (const el of nodes) {
      if (!(el instanceof HTMLElement)) continue;
      if (el.closest("[hidden]")) continue;

      if (
        mhsIsProtectedSurface(el) ||
        el.closest("button, [role='button'], .submit-btn, #theme-btn")
      ) {
        reads.push({ el, action: "clear" });
        continue;
      }

      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) === 0) continue;

      const bgImage = cs.backgroundImage;
      const bg = mhsResolveEffectiveBg(el);
      if (bgImage && bgImage !== "none" && cs.backgroundColor === "rgba(0, 0, 0, 0)") continue;

      const minRatio = mhsIsLargeText(el, cs) ? 3.0 : 4.5;
      const currentInk = el.dataset.mhsAutoInk;

      if (currentInk) {
        const fg = mhsParseColorToRgb(cs.color);
        if (fg && mhsContrast(fg, bg) >= minRatio) {
          reads.push({ el, action: "keep", ink: currentInk });
        } else {
          const bestInk = mhsPickAccessibleInk(bg, minRatio);
          reads.push({ el, action: "set", ink: bestInk });
        }
        continue;
      }

      const fg = mhsParseColorToRgb(cs.color);
      if (!fg) continue;
      if (mhsContrast(fg, bg) < minRatio) {
        const bestInk = mhsPickAccessibleInk(bg, minRatio);
        reads.push({ el, action: "set", ink: bestInk });
      }
    }

    for (const item of reads) {
      const { el, action, ink } = item;
      if (action === "clear") {
        el.style.removeProperty("color");
        delete el.dataset.mhsAutoInk;
        el.querySelectorAll("[data-mhs-auto-ink]").forEach((child) => {
          if (child instanceof HTMLElement) {
            child.style.removeProperty("color");
            delete child.dataset.mhsAutoInk;
          }
        });
      } else if (action === "set" && ink) {
        el.style.setProperty("color", ink, "important");
        el.dataset.mhsAutoInk = ink;
      }
    }
  } finally {
    if (mhsGuardObserver && document.body) {
      mhsGuardObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["style", "class", "data-appearance", "data-appearance-mode", "data-ui-density", "data-ui-motion"]
      });
      mhsGuardObserver.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["hidden", "aria-selected", "aria-pressed"]
      });
    }
    mhsIsApplyingGuard = false;
  }
}

function mhsScheduleContrastGuard() {
  if (mhsIsApplyingGuard) return;
  if (mhsGuardTimer) clearTimeout(mhsGuardTimer);
  mhsGuardTimer = setTimeout(() => {
    if (typeof mhsAuditAndFixTextContrast === "function") {
      mhsAuditAndFixTextContrast();
    }
  }, 120);
}

function initUniversalColorGuard() {
  if (mhsGuardObserver) return;
  mhsGuardObserver = new MutationObserver((mutations) => {
    if (mhsIsApplyingGuard) return;
    const relevant = mutations.some((m) => m.type === "childList" || m.attributeName !== "style");
    if (relevant) mhsScheduleContrastGuard();
  });
  mhsAuditAndFixTextContrast();
  window.addEventListener("resize", mhsScheduleContrastGuard, { passive: true });
  setTimeout(mhsAuditAndFixTextContrast, 400);
  window.dispatchEvent(new Event("resize"));
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initUniversalColorGuard, { once: true });
} else {
  setTimeout(initUniversalColorGuard, 0);
}

/* Touch Effect & Sound Customization Controls */
(() => {
  const TOUCH_MODE_KEY = "mhs_touch_fx_mode";
  const SOUND_VOL_KEY = "mhs_sound_volume";

  function getTouchMode() {
    const saved = localStorage.getItem(TOUCH_MODE_KEY);
    if (saved === "ring" || saved === "off" || saved === "burst") return saved;
    return (typeof sparklesEnabled !== "undefined" && sparklesEnabled) ? "burst" : "off";
  }

  function applyTouchMode(mode) {
    const normalized = ["burst", "ring", "off"].includes(mode) ? mode : "burst";
    localStorage.setItem(TOUCH_MODE_KEY, normalized);
    document.documentElement.dataset.mhsTouchFx = normalized;
    if (typeof setDialSparklesEnabled === "function") {
      setDialSparklesEnabled(normalized === "burst");
    }
    const sel = document.getElementById("mhs-touch-mode");
    if (sel && sel.value !== normalized) sel.value = normalized;
  }

  function applySoundPrefs(enabled, volume) {
    if (typeof soundEnabled !== "undefined") {
      soundEnabled = Boolean(enabled);
    }
    const vol = Math.max(0, Math.min(1, Number.isFinite(Number(volume)) ? Number(volume) : 0.6));
    localStorage.setItem("mhs_dialog_sound_enabled", String(Boolean(enabled)));
    localStorage.setItem(SOUND_VOL_KEY, vol.toFixed(2));
    document.documentElement.style.setProperty("--mhs-sound-gain", String(vol));

    const toggle = document.getElementById("mhs-sound-enabled");
    const slider = document.getElementById("mhs-sound-volume");
    const label = document.getElementById("mhs-sound-vol-val");
    const stepSoundBtn = document.getElementById("step-sound-btn");
    if (toggle) toggle.checked = Boolean(enabled);
    if (slider) slider.value = String(Math.round(vol * 100));
    if (label) label.textContent = `${Math.round(vol * 100)}%`;
    if (stepSoundBtn) {
      stepSoundBtn.setAttribute("aria-pressed", String(Boolean(enabled)));
      stepSoundBtn.innerHTML = `<span class="mi" aria-hidden="true">${enabled ? "volume_up" : "volume_off"}</span> ${enabled ? "Sound On" : "Sound"}`;
    }
  }

  function mountTouchAndSoundControls() {
    const drawer = document.getElementById("theme-popover");
    if (!drawer || document.getElementById("mhs-touch-sound-controls")) return;

    const savedVol = Number(localStorage.getItem(SOUND_VOL_KEY) ?? "0.6");
    const currentSound = localStorage.getItem("mhs_dialog_sound_enabled") === "true";

    const box = document.createElement("div");
    box.id = "mhs-touch-sound-controls";
    box.className = "mhs-pro-controls";
    box.innerHTML = `
      <div class="mhs-pro-row">
        <label for="mhs-touch-mode">Touch Effect</label>
        <select id="mhs-touch-mode" class="mhs-pro-select">
          <option value="burst">Ripples &amp; Sparks</option>
          <option value="ring">Ring Only</option>
          <option value="off">Off</option>
        </select>
      </div>
      <div class="mhs-pro-row">
        <label for="mhs-sound-enabled">
          <span>Sound Chimes</span>
          <input id="mhs-sound-enabled" type="checkbox" />
        </label>
      </div>
      <div class="mhs-pro-row">
        <label for="mhs-sound-volume">Chime Volume <span id="mhs-sound-vol-val">60%</span></label>
        <input id="mhs-sound-volume" type="range" min="0" max="100" step="5" value="60" />
      </div>
    `;

    const resetEl = document.getElementById("mhs-reset-pro-theme");
    if (resetEl?.parentElement === drawer) drawer.insertBefore(box, resetEl);
    else drawer.appendChild(box);

    applyTouchMode(getTouchMode());
    applySoundPrefs(currentSound, savedVol);

    box.addEventListener("change", () => {
      applyTouchMode(document.getElementById("mhs-touch-mode")?.value);
      applySoundPrefs(
        document.getElementById("mhs-sound-enabled")?.checked,
        Number(document.getElementById("mhs-sound-volume")?.value || 0) / 100
      );
      if (localStorage.getItem("mhs_dialog_sound_enabled") === "true" && typeof playChime === "function") {
        playChime("tick");
      }
    });

    document.getElementById("mhs-sound-volume")?.addEventListener("input", (e) => {
      applySoundPrefs(
        document.getElementById("mhs-sound-enabled")?.checked,
        Number(e.currentTarget.value) / 100
      );
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountTouchAndSoundControls, { once: true });
  } else {
    mountTouchAndSoundControls();
  }
})();

/* Master Reset Button for Theme Studio */
(() => {
  function showResetToast(msg) {
    let toast = document.getElementById("mhs-theme-reset-toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "mhs-theme-reset-toast";
      toast.setAttribute("role", "status");
      toast.setAttribute("aria-live", "polite");
      toast.style.cssText =
        "margin-top:8px;padding:6px 10px;border-radius:8px;font-size:12px;text-align:center;" +
        "background:rgba(0,221,245,0.14);border:1px solid rgba(0,221,245,0.4);color:#F4F8FC;" +
        "transition:opacity 220ms ease;opacity:0;";
      const drawer = document.getElementById("theme-popover");
      if (drawer) drawer.appendChild(toast);
    }
    toast.textContent = msg;
    toast.style.opacity = "1";
    clearTimeout(toast._hideTimer);
    toast._hideTimer = setTimeout(() => {
      toast.style.opacity = "0";
    }, 1800);
  }

  function syncResetUiState() {
    [
      "mhs_touch_fx_mode",
      "mhs_dialog_sound_enabled",
      "mhs_sound_volume",
      "mhs_sparkles_enabled"
    ].forEach((k) => localStorage.removeItem(k));

    document.documentElement.dataset.mhsTouchFx = "burst";
    document.documentElement.style.setProperty("--mhs-sound-gain", "0.6");
    if (typeof soundEnabled !== "undefined") soundEnabled = false;
    if (typeof setDialSparklesEnabled === "function") setDialSparklesEnabled(true);

    const touchSel = document.getElementById("mhs-touch-mode");
    const soundToggle = document.getElementById("mhs-sound-enabled");
    const volSlider = document.getElementById("mhs-sound-volume");
    const volLabel = document.getElementById("mhs-sound-vol-val");
    const stepSoundBtn = document.getElementById("step-sound-btn");

    if (touchSel) touchSel.value = "burst";
    if (soundToggle) soundToggle.checked = false;
    if (volSlider) volSlider.value = "60";
    if (volLabel) volLabel.textContent = "60%";
    if (stepSoundBtn) {
      stepSoundBtn.setAttribute("aria-pressed", "false");
      stepSoundBtn.innerHTML = `<span class="mi" aria-hidden="true">volume_off</span> Sound`;
    }
  }

  function runMasterThemeReset() {
    const colorReset = document.getElementById("theme-reset");
    if (colorReset && !colorReset.dataset.mhsResetting) {
      colorReset.dataset.mhsResetting = "true";
      colorReset.click();
      delete colorReset.dataset.mhsResetting;
    }

    const typoReset = document.getElementById("mhs-reset-pro-theme");
    if (typoReset) typoReset.click();

    syncResetUiState();
    mountThemeButtonLeftOfSlider();
    showResetToast("All theme, layout, touch & sound settings reset.");
  }

  function mountMasterResetButton() {
    const drawer = document.getElementById("theme-popover");
    if (!drawer || document.getElementById("mhs-master-reset-btn")) return;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "mhs-master-reset-btn";
    btn.className = "ghost-form-btn";
    btn.textContent = "Reset All Theme Settings";
    btn.style.cssText =
      "width:100%;margin-top:12px;justify-content:center;font-weight:600;" +
      "border:1px solid rgba(0,221,245,0.45);background:rgba(5,11,18,0.65);color:#F4F8FC;";
    btn.addEventListener("click", runMasterThemeReset);

    drawer.appendChild(btn);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountMasterResetButton, { once: true });
  } else {
    mountMasterResetButton();
  }
})();

/* Confetti Cannon Guard */
(() => {
  const STORE_KEY = "mhs_confetti_guard_v1";
  const COOLDOWN_MS = 2000;
  const MAX_PER_SESSION = 30;
  const MAX_PER_DAY = 100;
  let sessionBursts = 0;
  let lastUsedPresetAt = 0;

  function loadGuard() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
      if (parsed && typeof parsed === "object") {
        return {
          day: String(parsed.day || getTodayKey()),
          dayCount: Number(parsed.dayCount || 0),
          lastAt: Number(parsed.lastAt || 0),
          unlockedTiers: [],
          lastHash: ""
        };
      }
    } catch { /* ignore */ }
    return { day: getTodayKey(), dayCount: 0, lastAt: 0, unlockedTiers: [], lastHash: "" };
  }

  function saveGuard(state) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        day: state.day,
        dayCount: state.dayCount,
        lastAt: state.lastAt,
        unlockedTiers: [],
        lastHash: ""
      }));
    } catch { /* ignore */ }
  }

  function getTodayKey() {
    return new Date().toISOString().slice(0, 10);
  }
  function hashPayload(payload) {
    if (!payload || typeof payload !== "object") return "";
    const keys = [
      "age", "gender", "country", "academic_level",
      "most_used_platform", "purpose_of_use", "avg_daily_usage_hours",
      "daily_unlocks", "study_hours", "physical_activity_hours",
      "sleep_hours_per_night", "stress_level"
    ];
    return keys.map((k) => `${k}:${payload[k]}`).join("|");
  }

  document.querySelectorAll(".preset-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      lastUsedPresetAt = Date.now();
    }, { capture: true });
  });

  function fireBrandConfetti({ count = 30, colors = ["#00DDF5", "#006F78", "#F4F8FC"] } = {}) {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const panel = document.querySelector(".result-panel.is-modal-open") || document.querySelector(".result-panel");
    const rect = panel ? panel.getBoundingClientRect() : null;

    const canvas = document.createElement("canvas");
    canvas.className = "mhs-confetti-canvas";
    canvas.style.cssText =
      "position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:9998;";
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    document.body.appendChild(canvas);

    const originLeftX = rect ? Math.max(24, rect.left + 12) : window.innerWidth * 0.25;
    const originRightX = rect ? Math.min(window.innerWidth - 24, rect.right - 12) : window.innerWidth * 0.75;
    const originY = rect ? Math.min(window.innerHeight - 40, rect.top + rect.height * 0.55) : window.innerHeight * 0.6;

    const pieces = Array.from({ length: count }, (_, i) => {
      const fromLeft = i % 2 === 0;
      const angle = fromLeft
        ? (-Math.PI * 0.42 - Math.random() * 0.35)
        : (-Math.PI * 0.58 + Math.random() * 0.35);
      const speed = 5.2 + Math.random() * 5.8;
      return {
        x: fromLeft ? originLeftX : originRightX,
        y: originY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        w: 5 + Math.random() * 5,
        h: 3 + Math.random() * 3.5,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.22,
        color: colors[i % colors.length],
        alpha: 1
      };
    });

    const start = performance.now();
    const duration = 1250;

    function tick(now) {
      const elapsed = now - start;
      const progress = Math.min(1, elapsed / duration);
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

      for (const p of pieces) {
        p.vy += 0.24;
        p.vx *= 0.988;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;
        p.alpha = 1 - Math.pow(progress, 1.4);

        ctx.save();
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }

      if (progress < 1) {
        requestAnimationFrame(tick);
      } else {
        canvas.remove();
      }
    }

    requestAnimationFrame(tick);
  }

  window.mhsFireBrandConfetti = fireBrandConfetti;

  window.mhsMaybeCelebrate = function ({
    score,
    isNewPB,
    delta = 0,
    scanCount: countArg = 0,
    usedPreset = false,
    totalHours = 0,
    sleepHours = 7,
    inputHash = ""
  } = {}) {
    const touchMode = document.documentElement.dataset.mhsTouchFx || (sparklesEnabled ? "burst" : "off");
    if (touchMode !== "burst") return false;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;

    const isPerfectScore = score >= 10;
    const recentPreset = usedPreset || (Date.now() - lastUsedPresetAt < 1500);
    if (recentPreset || (!isPerfectScore && (countArg < 2 || score < 8.0 || delta < 0.5))) return false;
    if (totalHours > 24 || sleepHours < 4 || sleepHours > 12) return false;

    const now = Date.now();
    const today = getTodayKey();
    const g = loadGuard();

    if (g.day !== today) {
      g.day = today;
      g.dayCount = 0;
    }

    if (sessionBursts >= MAX_PER_SESSION) return false;
    if (g.dayCount >= MAX_PER_DAY) return false;
    if (!isPerfectScore && now - g.lastAt < COOLDOWN_MS) return false;
    if (!isPerfectScore && inputHash && g.lastHash === inputHash) return false;

    const tier = score >= 9.0 ? "tier_9" : "tier_8";
    const isNewTier = !g.unlockedTiers.includes(tier);
    if (!isPerfectScore && !isNewPB && !isNewTier) return false;

    if (isNewTier) g.unlockedTiers.push(tier);
    g.dayCount += 1;
    g.lastAt = now;
    g.lastHash = inputHash;
    saveGuard(g);
    sessionBursts += 1;

    fireBrandConfetti({
      count: isPerfectScore ? 45 : 30,
      colors: ["#00DDF5", "#006F78", "#F4F8FC"]
    });
    return true;
  };

  if (typeof renderResult === "function" && !window.__mhsConfettiHooked) {
    window.__mhsConfettiHooked = true;
    const prevRender = renderResult;
    window.renderResult = function (score, payload, sourceText) {
      const prevBest = bestScore;
      const prevScore = previousScore;
      const prevCount = scanCount;
      const res = prevRender.apply(this, arguments);
      const clamped = Math.max(0, Math.min(10, Number(score) || 0));
      const diff = prevScore === null ? 0 : Number((clamped - prevScore).toFixed(1));
      const isPB = clamped > prevBest && prevCount > 1;
      const totalH =
        Number(payload?.avg_daily_usage_hours || 0) +
        Number(payload?.study_hours || 0) +
        Number(payload?.physical_activity_hours || 0) +
        Number(payload?.sleep_hours_per_night || 0);

      window.mhsMaybeCelebrate({
        score: clamped,
        isNewPB: isPB,
        delta: diff,
        scanCount: scanCount,
        usedPreset: false,
        totalHours: totalH,
        sleepHours: Number(payload?.sleep_hours_per_night ?? 7),
        inputHash: hashPayload(payload)
      });
      return res;
    };
  }
})();
