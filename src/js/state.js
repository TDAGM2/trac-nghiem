// Persistent state management backed by per-profile localStorage cache + Firestore cloud patches
import { DELETE_FIELD_SENTINEL, getProfileDefinition, PROFILE_DEFINITIONS } from "./firebaseSync.js";

const KEYS = {
  theme: "medQuiz.theme",
  uiStyle: "medQuiz.uiStyle",
  fontSize: "medQuiz.fontSize",
  chapterMode: "medQuiz.chapterMode",
  examMode: "medQuiz.examMode",
  examFeedback: "medQuiz.examFeedback",
  sidebarCollapsed: "medQuiz.sidebarCollapsed",
  customSubjects: "medQuiz.customSubjects",
  answersPrefix: "medQuiz.answers.",
  bookmarksPrefix: "medQuiz.bookmarks.",
  presetsPrefix: "medQuiz.presets.",
  yearExamsPrefix: "medQuiz.yearExams.",
  lastChapterPrefix: "medQuiz.lastChapter.",
  profilePrefix: "medQuiz.profile.",
  profileMetaPrefix: "medQuiz.profileMeta."
};

let activeProfileId = "person_1";
let activeProfileData = createEmptyProfileData("person_1");
let mutationHandler = null;

function createEmptyProfileData(profileId) {
  const def = getProfileDefinition(profileId);
  return {
    id: def.id,
    name: def.defaultName,
    answers: {},
    bookmarks: {},
    presets: {},
    yearExams: {},
    lastChapters: {},
    customSubjects: [],
    preferences: {}
  };
}

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function normalizeBookmarkSubjectMap(rawVal) {
  const map = {};
  if (Array.isArray(rawVal)) {
    for (const id of rawVal) {
      if (id !== null && id !== undefined && String(id) !== "") {
        map[String(id)] = true;
      }
    }
  } else if (rawVal && typeof rawVal === "object") {
    for (const [k, v] of Object.entries(rawVal)) {
      if (v) map[String(k)] = true;
    }
  }
  return map;
}

function normalizeProfileData(profileId, raw) {
  const def = getProfileDefinition(profileId);
  const base = createEmptyProfileData(profileId);
  if (!raw || typeof raw !== "object") return base;

  const normalizedBookmarks = {};
  if (raw.bookmarks && typeof raw.bookmarks === "object") {
    for (const [subjId, val] of Object.entries(raw.bookmarks)) {
      normalizedBookmarks[subjId] = normalizeBookmarkSubjectMap(val);
    }
  }

  return {
    id: def.id,
    name: String(raw.name || "").trim() || def.defaultName,
    answers: raw.answers && typeof raw.answers === "object" ? raw.answers : {},
    bookmarks: normalizedBookmarks,
    presets: raw.presets && typeof raw.presets === "object" ? raw.presets : {},
    yearExams: raw.yearExams && typeof raw.yearExams === "object" ? raw.yearExams : {},
    lastChapters: raw.lastChapters && typeof raw.lastChapters === "object" ? raw.lastChapters : {},
    customSubjects: Array.isArray(raw.customSubjects) ? raw.customSubjects : [],
    preferences: raw.preferences && typeof raw.preferences === "object" ? raw.preferences : {}
  };
}

function countAnsweredInProfile(profileData) {
  let total = 0;
  const answers = profileData?.answers || {};
  for (const subjMap of Object.values(answers)) {
    if (subjMap && typeof subjMap === "object") {
      total += Object.keys(subjMap).length;
    }
  }
  return total;
}

function saveActiveProfileLocalCache() {
  writeJSON(KEYS.profilePrefix + activeProfileId, activeProfileData);
  writeJSON(KEYS.profileMetaPrefix + activeProfileId, {
    id: activeProfileId,
    name: activeProfileData.name,
    answeredCount: countAnsweredInProfile(activeProfileData),
    updatedAt: Date.now()
  });
}

function notifyMutation(patch) {
  saveActiveProfileLocalCache();
  if (typeof mutationHandler === "function") {
    mutationHandler(activeProfileId, patch);
  }
}

export function setStateMutationHandler(fn) {
  mutationHandler = fn;
}

export function getActiveProfileId() {
  return activeProfileId;
}

export function setActiveProfile(profileId) {
  const def = getProfileDefinition(profileId);
  activeProfileId = def.id;
  const cached = readJSON(KEYS.profilePrefix + activeProfileId, null);
  const meta = readJSON(KEYS.profileMetaPrefix + activeProfileId, null);
  activeProfileData = normalizeProfileData(activeProfileId, cached);
  if (meta?.name && (!cached || !cached.name)) {
    activeProfileData.name = String(meta.name).trim() || def.defaultName;
  }
  saveActiveProfileLocalCache();
  return activeProfileData;
}

export function hydrateActiveProfileFromCloud(profileId, cloudDoc) {
  if (profileId !== activeProfileId || !cloudDoc) return activeProfileData;
  activeProfileData = normalizeProfileData(profileId, cloudDoc);
  saveActiveProfileLocalCache();
  return activeProfileData;
}

// Merge localStorage progress into Cloud data (keeping all Cloud data and adding any local-only items)
export function mergeCloudAndBuildLocalBackfillPatch(profileId, cloudDoc, cloudExists) {
  const def = getProfileDefinition(profileId);
  const local = normalizeProfileData(profileId, activeProfileData);

  if (!cloudExists || !cloudDoc) {
    // Cloud document does not exist yet: upload full local profile (or empty skeleton)
    const initialDoc = {
      id: def.id,
      name: local.name || def.defaultName,
      answers: local.answers || {},
      bookmarks: local.bookmarks || {},
      presets: local.presets || {},
      yearExams: local.yearExams || {},
      lastChapters: local.lastChapters || {},
      customSubjects:
        JSON.stringify(local.customSubjects || []).length <= 750000 ? local.customSubjects || [] : [],
      preferences: local.preferences || {},
      createdAt: Date.now()
    };
    activeProfileData = normalizeProfileData(profileId, initialDoc);
    saveActiveProfileLocalCache();
    return initialDoc;
  }

  const cloud = normalizeProfileData(profileId, cloudDoc);
  const merged = normalizeProfileData(profileId, cloudDoc);
  const patch = {};
  let hasPatch = false;

  if ((!cloudDoc.name || cloudDoc.name === def.defaultName) && local.name && local.name !== def.defaultName) {
    merged.name = local.name;
    patch.name = local.name;
    hasPatch = true;
  }

  // Merge answers missing on Cloud
  for (const [subjId, localSubjMap] of Object.entries(local.answers || {})) {
    if (!localSubjMap || typeof localSubjMap !== "object") continue;
    for (const [qId, rec] of Object.entries(localSubjMap)) {
      if (!cloud.answers?.[subjId]?.[qId]) {
        merged.answers[subjId] = merged.answers[subjId] || {};
        merged.answers[subjId][qId] = rec;
        patch.answers = patch.answers || {};
        patch.answers[subjId] = patch.answers[subjId] || {};
        patch.answers[subjId][qId] = rec;
        hasPatch = true;
      }
    }
  }

  // Merge bookmarks missing on Cloud
  for (const [subjId, localBMap] of Object.entries(local.bookmarks || {})) {
    if (!localBMap || typeof localBMap !== "object") continue;
    for (const [qId, val] of Object.entries(localBMap)) {
      if (val && !cloud.bookmarks?.[subjId]?.[qId]) {
        merged.bookmarks[subjId] = merged.bookmarks[subjId] || {};
        merged.bookmarks[subjId][qId] = true;
        patch.bookmarks = patch.bookmarks || {};
        patch.bookmarks[subjId] = patch.bookmarks[subjId] || {};
        patch.bookmarks[subjId][qId] = true;
        hasPatch = true;
      }
    }
  }

  // Merge preset exams missing or newer locally
  for (const [subjId, localPMap] of Object.entries(local.presets || {})) {
    if (!localPMap || typeof localPMap !== "object") continue;
    for (const [pId, pState] of Object.entries(localPMap)) {
      const cloudP = cloud.presets?.[subjId]?.[pId];
      if (!cloudP || (pState?.updatedAt || 0) > (cloudP?.updatedAt || 0)) {
        merged.presets[subjId] = merged.presets[subjId] || {};
        merged.presets[subjId][pId] = pState;
        patch.presets = patch.presets || {};
        patch.presets[subjId] = patch.presets[subjId] || {};
        patch.presets[subjId][pId] = pState;
        hasPatch = true;
      }
    }
  }

  // Merge year exams missing or newer locally
  for (const [subjId, localYMap] of Object.entries(local.yearExams || {})) {
    if (!localYMap || typeof localYMap !== "object") continue;
    for (const [eId, eState] of Object.entries(localYMap)) {
      const cloudY = cloud.yearExams?.[subjId]?.[eId];
      if (!cloudY || (eState?.updatedAt || 0) > (cloudY?.updatedAt || 0)) {
        merged.yearExams[subjId] = merged.yearExams[subjId] || {};
        merged.yearExams[subjId][eId] = eState;
        patch.yearExams = patch.yearExams || {};
        patch.yearExams[subjId] = patch.yearExams[subjId] || {};
        patch.yearExams[subjId][eId] = eState;
        hasPatch = true;
      }
    }
  }

  // Merge lastChapters missing on Cloud
  for (const [subjId, chId] of Object.entries(local.lastChapters || {})) {
    if (chId && !cloud.lastChapters?.[subjId]) {
      merged.lastChapters[subjId] = chId;
      patch.lastChapters = patch.lastChapters || {};
      patch.lastChapters[subjId] = chId;
      hasPatch = true;
    }
  }

  // Merge customSubjects if Cloud has none
  if (
    local.customSubjects?.length &&
    (!cloud.customSubjects || cloud.customSubjects.length === 0) &&
    JSON.stringify(local.customSubjects).length <= 750000
  ) {
    merged.customSubjects = local.customSubjects;
    patch.customSubjects = local.customSubjects;
    hasPatch = true;
  }

  activeProfileData = merged;
  saveActiveProfileLocalCache();
  return hasPatch ? patch : null;
}

export function updateProfileSummariesFromCloud(cloudMap) {
  if (!cloudMap || typeof cloudMap !== "object") return;
  for (const def of PROFILE_DEFINITIONS) {
    const doc = cloudMap[def.id];
    if (!doc) continue;
    const cloudNorm = normalizeProfileData(def.id, doc);
    const localCached = readJSON(KEYS.profilePrefix + def.id, null);
    const localNorm = localCached ? normalizeProfileData(def.id, localCached) : null;
    const mergedCount = Math.max(
      countAnsweredInProfile(cloudNorm),
      localNorm ? countAnsweredInProfile(localNorm) : 0
    );
    const displayName =
      cloudNorm.name && cloudNorm.name !== def.defaultName
        ? cloudNorm.name
        : localNorm?.name || cloudNorm.name;
    writeJSON(KEYS.profileMetaPrefix + def.id, {
      id: def.id,
      name: displayName,
      answeredCount: mergedCount,
      updatedAt: Date.now()
    });
  }
}

export function getCachedProfileSummary(profileId) {
  const def = getProfileDefinition(profileId);
  const meta = readJSON(KEYS.profileMetaPrefix + def.id, null);
  const cached = readJSON(KEYS.profilePrefix + def.id, null);
  const name =
    String(meta?.name || cached?.name || "").trim() || def.defaultName;
  const answeredCount =
    typeof meta?.answeredCount === "number"
      ? meta.answeredCount
      : cached
        ? countAnsweredInProfile(normalizeProfileData(def.id, cached))
        : 0;
  return {
    id: def.id,
    name,
    answeredCount
  };
}

export function setCachedProfileName(profileId, newName) {
  const def = getProfileDefinition(profileId);
  const cleanName = String(newName || "").trim().slice(0, 32) || def.defaultName;
  const cached = normalizeProfileData(def.id, readJSON(KEYS.profilePrefix + def.id, null));
  cached.name = cleanName;
  writeJSON(KEYS.profilePrefix + def.id, cached);

  const meta = readJSON(KEYS.profileMetaPrefix + def.id, { id: def.id, answeredCount: 0 });
  meta.name = cleanName;
  meta.updatedAt = Date.now();
  writeJSON(KEYS.profileMetaPrefix + def.id, meta);

  if (def.id === activeProfileId) {
    activeProfileData.name = cleanName;
  }
  return cleanName;
}

export function getProfileName(profileId = activeProfileId) {
  if (profileId === activeProfileId && activeProfileData?.name) {
    return activeProfileData.name;
  }
  return getCachedProfileSummary(profileId).name;
}

// ============ PREFERENCES & THEME ============

export function getTheme() {
  try {
    return localStorage.getItem(KEYS.theme) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function setTheme(theme) {
  const next = theme === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem(KEYS.theme, next);
  } catch {}
  return next;
}

export function getUiStyle() {
  try {
    const val = localStorage.getItem(KEYS.uiStyle);
    return val === "focus" || val === "gamified" ? val : "paper";
  } catch {
    return "paper";
  }
}

export function setUiStyle(style) {
  const next = style === "focus" || style === "gamified" ? style : "paper";
  document.documentElement.dataset.uiStyle = next;
  try {
    localStorage.setItem(KEYS.uiStyle, next);
  } catch {}
  return next;
}

export function getFontSize() {
  try {
    const val = localStorage.getItem(KEYS.fontSize);
    return val === "sm" || val === "lg" ? val : "md";
  } catch {
    return "md";
  }
}

export function setFontSize(size) {
  const next = size === "sm" || size === "lg" ? size : "md";
  document.documentElement.dataset.fontSize = next;
  try {
    localStorage.setItem(KEYS.fontSize, next);
  } catch {}
  return next;
}

export function getPreference(name, fallback) {
  const pref = activeProfileData?.preferences?.[name];
  if (pref !== undefined && pref !== null && pref !== "") {
    return String(pref);
  }
  try {
    return localStorage.getItem(KEYS[name] || name) || fallback;
  } catch {
    return fallback;
  }
}

export function setPreference(name, value) {
  const strVal = String(value);
  try {
    localStorage.setItem(KEYS[name] || name, strVal);
  } catch {}
  if (activeProfileData) {
    activeProfileData.preferences = activeProfileData.preferences || {};
    activeProfileData.preferences[name] = strVal;
    notifyMutation({ preferences: { [name]: strVal } });
  }
}

// ============ SUBJECT ANSWERS ============

export function getSubjectAnswers(subjectId) {
  const map = activeProfileData?.answers?.[subjectId];
  return map && typeof map === "object" ? map : {};
}

export function saveSubjectAnswers(subjectId, answersMap) {
  activeProfileData.answers = activeProfileData.answers || {};
  activeProfileData.answers[subjectId] = answersMap && typeof answersMap === "object" ? answersMap : {};
  notifyMutation({
    answers: {
      [subjectId]: activeProfileData.answers[subjectId]
    }
  });
}

export function setQuestionAnswer(subjectId, questionId, record) {
  activeProfileData.answers = activeProfileData.answers || {};
  if (!activeProfileData.answers[subjectId] || typeof activeProfileData.answers[subjectId] !== "object") {
    activeProfileData.answers[subjectId] = {};
  }
  const qKey = String(questionId);
  const entry = {
    selected: record.selected,
    correct: Boolean(record.correct),
    unscored: Boolean(record.unscored),
    answeredAt: Date.now()
  };
  activeProfileData.answers[subjectId][qKey] = entry;
  notifyMutation({
    answers: {
      [subjectId]: {
        [qKey]: entry
      }
    }
  });
  return activeProfileData.answers[subjectId];
}

export function clearChapterAnswers(subjectId, questionIds) {
  const map = getSubjectAnswers(subjectId);
  const deletePatch = {};
  for (const id of questionIds) {
    const qKey = String(id);
    if (qKey in map) {
      delete map[qKey];
    }
    deletePatch[qKey] = DELETE_FIELD_SENTINEL;
  }
  activeProfileData.answers[subjectId] = map;
  notifyMutation({
    answers: {
      [subjectId]: deletePatch
    }
  });
  return map;
}

export function clearSubjectProgress(subjectId) {
  if (activeProfileData.answers) delete activeProfileData.answers[subjectId];
  if (activeProfileData.bookmarks) delete activeProfileData.bookmarks[subjectId];
  if (activeProfileData.presets) delete activeProfileData.presets[subjectId];
  if (activeProfileData.yearExams) delete activeProfileData.yearExams[subjectId];
  notifyMutation({
    answers: { [subjectId]: DELETE_FIELD_SENTINEL },
    bookmarks: { [subjectId]: DELETE_FIELD_SENTINEL },
    presets: { [subjectId]: DELETE_FIELD_SENTINEL },
    yearExams: { [subjectId]: DELETE_FIELD_SENTINEL }
  });
}

// ============ BOOKMARKS ============

export function getBookmarks(subjectId) {
  const map = normalizeBookmarkSubjectMap(activeProfileData?.bookmarks?.[subjectId]);
  return new Set(Object.keys(map));
}

export function toggleBookmark(subjectId, questionId) {
  activeProfileData.bookmarks = activeProfileData.bookmarks || {};
  const currentMap = normalizeBookmarkSubjectMap(activeProfileData.bookmarks[subjectId]);
  const key = String(questionId);
  const added = !currentMap[key];

  if (added) {
    currentMap[key] = true;
  } else {
    delete currentMap[key];
  }
  activeProfileData.bookmarks[subjectId] = currentMap;

  notifyMutation({
    bookmarks: {
      [subjectId]: {
        [key]: added ? true : DELETE_FIELD_SENTINEL
      }
    }
  });

  return { set: new Set(Object.keys(currentMap)), added };
}

// ============ PRESET & YEAR EXAMS ============

export function getPresetStore(subjectId) {
  const store = activeProfileData?.presets?.[subjectId];
  return store && typeof store === "object" ? store : {};
}

export function savePresetExamState(subjectId, presetId, stateObj) {
  activeProfileData.presets = activeProfileData.presets || {};
  if (!activeProfileData.presets[subjectId] || typeof activeProfileData.presets[subjectId] !== "object") {
    activeProfileData.presets[subjectId] = {};
  }
  const pKey = String(presetId);
  const payload = {
    ...stateObj,
    updatedAt: Date.now()
  };
  activeProfileData.presets[subjectId][pKey] = payload;
  notifyMutation({
    presets: {
      [subjectId]: {
        [pKey]: payload
      }
    }
  });
  return activeProfileData.presets[subjectId];
}

export function resetPresetExamState(subjectId, presetId) {
  const store = getPresetStore(subjectId);
  const pKey = String(presetId);
  delete store[pKey];
  activeProfileData.presets[subjectId] = store;
  notifyMutation({
    presets: {
      [subjectId]: {
        [pKey]: DELETE_FIELD_SENTINEL
      }
    }
  });
  return store;
}

export function getYearExamStore(subjectId) {
  const store = activeProfileData?.yearExams?.[subjectId];
  return store && typeof store === "object" ? store : {};
}

export function saveYearExamState(subjectId, examId, stateObj) {
  activeProfileData.yearExams = activeProfileData.yearExams || {};
  if (!activeProfileData.yearExams[subjectId] || typeof activeProfileData.yearExams[subjectId] !== "object") {
    activeProfileData.yearExams[subjectId] = {};
  }
  const eKey = String(examId);
  const payload = {
    ...stateObj,
    updatedAt: Date.now()
  };
  activeProfileData.yearExams[subjectId][eKey] = payload;
  notifyMutation({
    yearExams: {
      [subjectId]: {
        [eKey]: payload
      }
    }
  });
  return activeProfileData.yearExams[subjectId];
}

export function resetYearExamState(subjectId, examId) {
  const store = getYearExamStore(subjectId);
  const eKey = String(examId);
  delete store[eKey];
  activeProfileData.yearExams[subjectId] = store;
  notifyMutation({
    yearExams: {
      [subjectId]: {
        [eKey]: DELETE_FIELD_SENTINEL
      }
    }
  });
  return store;
}

// ============ NAVIGATION & CUSTOM SUBJECTS ============

export function getLastChapter(subjectId) {
  return activeProfileData?.lastChapters?.[subjectId] ?? null;
}

export function setLastChapter(subjectId, chapterId) {
  activeProfileData.lastChapters = activeProfileData.lastChapters || {};
  const val = String(chapterId);
  activeProfileData.lastChapters[subjectId] = val;
  notifyMutation({
    lastChapters: {
      [subjectId]: val
    }
  });
}

export function getCustomSubjects() {
  return Array.isArray(activeProfileData?.customSubjects) ? activeProfileData.customSubjects : [];
}

export function addCustomSubject(entry) {
  const list = getCustomSubjects().filter((s) => s.id !== entry.id);
  list.push(entry);
  activeProfileData.customSubjects = list;
  // Firestore documents have a 1 MiB limit; skip cloud sync only if payload is oversized
  const approxBytes = JSON.stringify(list).length;
  if (approxBytes <= 750000) {
    notifyMutation({ customSubjects: list });
  } else {
    saveActiveProfileLocalCache();
  }
  return list;
}

export function getTotalAnsweredCount(subjectIds = []) {
  let total = 0;
  const seen = new Set(subjectIds);
  if (activeProfileData?.answers && typeof activeProfileData.answers === "object") {
    for (const key of Object.keys(activeProfileData.answers)) {
      seen.add(key);
    }
  }
  for (const id of seen) {
    const map = getSubjectAnswers(id);
    total += Object.keys(map).length;
  }
  return total;
}

// ============ BACKUP EXPORT / IMPORT ============

export function exportAllProgress() {
  const dump = {
    app: "MedQuiz",
    profileId: activeProfileId,
    profileName: activeProfileData.name,
    exportedAt: new Date().toISOString(),
    data: {}
  };

  for (const [subjId, ans] of Object.entries(activeProfileData.answers || {})) {
    dump.data[KEYS.answersPrefix + subjId] = JSON.stringify(ans);
  }
  for (const [subjId, bMap] of Object.entries(activeProfileData.bookmarks || {})) {
    dump.data[KEYS.bookmarksPrefix + subjId] = JSON.stringify(Object.keys(normalizeBookmarkSubjectMap(bMap)));
  }
  for (const [subjId, presets] of Object.entries(activeProfileData.presets || {})) {
    dump.data[KEYS.presetsPrefix + subjId] = JSON.stringify(presets);
  }
  for (const [subjId, yearExams] of Object.entries(activeProfileData.yearExams || {})) {
    dump.data[KEYS.yearExamsPrefix + subjId] = JSON.stringify(yearExams);
  }
  for (const [subjId, ch] of Object.entries(activeProfileData.lastChapters || {})) {
    dump.data[KEYS.lastChapterPrefix + subjId] = String(ch);
  }
  if (activeProfileData.customSubjects?.length) {
    dump.data[KEYS.customSubjects] = JSON.stringify(activeProfileData.customSubjects);
  }

  return dump;
}

export function importAllProgress(payload) {
  if (!payload || typeof payload !== "object" || !payload.data || typeof payload.data !== "object") {
    throw new Error("File sao lưu tiến độ không đúng định dạng MedQuiz.");
  }

  let count = 0;
  const cloudPatch = {};

  for (const [k, v] of Object.entries(payload.data)) {
    if (!k.startsWith("medQuiz.") || typeof v !== "string") continue;

    if (k.startsWith(KEYS.answersPrefix)) {
      const subjId = k.slice(KEYS.answersPrefix.length);
      try {
        const parsed = JSON.parse(v);
        if (parsed && typeof parsed === "object") {
          activeProfileData.answers[subjId] = { ...(activeProfileData.answers[subjId] || {}), ...parsed };
          cloudPatch.answers = cloudPatch.answers || {};
          cloudPatch.answers[subjId] = activeProfileData.answers[subjId];
          count += 1;
        }
      } catch {}
    } else if (k.startsWith(KEYS.bookmarksPrefix)) {
      const subjId = k.slice(KEYS.bookmarksPrefix.length);
      try {
        const parsed = normalizeBookmarkSubjectMap(JSON.parse(v));
        activeProfileData.bookmarks[subjId] = { ...(activeProfileData.bookmarks[subjId] || {}), ...parsed };
        cloudPatch.bookmarks = cloudPatch.bookmarks || {};
        cloudPatch.bookmarks[subjId] = activeProfileData.bookmarks[subjId];
        count += 1;
      } catch {}
    } else if (k.startsWith(KEYS.presetsPrefix)) {
      const subjId = k.slice(KEYS.presetsPrefix.length);
      try {
        const parsed = JSON.parse(v);
        if (parsed && typeof parsed === "object") {
          activeProfileData.presets[subjId] = { ...(activeProfileData.presets[subjId] || {}), ...parsed };
          cloudPatch.presets = cloudPatch.presets || {};
          cloudPatch.presets[subjId] = activeProfileData.presets[subjId];
          count += 1;
        }
      } catch {}
    } else if (k.startsWith(KEYS.yearExamsPrefix)) {
      const subjId = k.slice(KEYS.yearExamsPrefix.length);
      try {
        const parsed = JSON.parse(v);
        if (parsed && typeof parsed === "object") {
          activeProfileData.yearExams[subjId] = { ...(activeProfileData.yearExams[subjId] || {}), ...parsed };
          cloudPatch.yearExams = cloudPatch.yearExams || {};
          cloudPatch.yearExams[subjId] = activeProfileData.yearExams[subjId];
          count += 1;
        }
      } catch {}
    } else if (k.startsWith(KEYS.lastChapterPrefix)) {
      const subjId = k.slice(KEYS.lastChapterPrefix.length);
      activeProfileData.lastChapters[subjId] = v;
      cloudPatch.lastChapters = cloudPatch.lastChapters || {};
      cloudPatch.lastChapters[subjId] = v;
      count += 1;
    } else if (k === KEYS.customSubjects) {
      try {
        const parsed = JSON.parse(v);
        if (Array.isArray(parsed)) {
          activeProfileData.customSubjects = parsed;
          if (v.length <= 750000) cloudPatch.customSubjects = parsed;
          count += 1;
        }
      } catch {}
    }
  }

  if (count > 0) {
    notifyMutation(cloudPatch);
  }
  return count;
}
