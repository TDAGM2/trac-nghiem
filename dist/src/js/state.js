// Persistent state management backed by localStorage

const KEYS = {
  theme: "medQuiz.theme",
  chapterMode: "medQuiz.chapterMode",
  examMode: "medQuiz.examMode",
  examFeedback: "medQuiz.examFeedback",
  sidebarCollapsed: "medQuiz.sidebarCollapsed",
  customSubjects: "medQuiz.customSubjects",
  answersPrefix: "medQuiz.answers.",
  bookmarksPrefix: "medQuiz.bookmarks.",
  presetsPrefix: "medQuiz.presets.",
  yearExamsPrefix: "medQuiz.yearExams.",
  lastChapterPrefix: "medQuiz.lastChapter."
};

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

export function getPreference(name, fallback) {
  try {
    return localStorage.getItem(KEYS[name] || name) || fallback;
  } catch {
    return fallback;
  }
}

export function setPreference(name, value) {
  try {
    localStorage.setItem(KEYS[name] || name, String(value));
  } catch {}
}

export function getSubjectAnswers(subjectId) {
  return readJSON(KEYS.answersPrefix + subjectId, {});
}

export function saveSubjectAnswers(subjectId, answersMap) {
  writeJSON(KEYS.answersPrefix + subjectId, answersMap);
}

export function setQuestionAnswer(subjectId, questionId, record) {
  const map = getSubjectAnswers(subjectId);
  map[String(questionId)] = {
    selected: record.selected,
    correct: Boolean(record.correct),
    unscored: Boolean(record.unscored),
    answeredAt: Date.now()
  };
  saveSubjectAnswers(subjectId, map);
  return map;
}

export function clearChapterAnswers(subjectId, questionIds) {
  const map = getSubjectAnswers(subjectId);
  for (const id of questionIds) {
    delete map[String(id)];
  }
  saveSubjectAnswers(subjectId, map);
  return map;
}

export function clearSubjectProgress(subjectId) {
  try {
    localStorage.removeItem(KEYS.answersPrefix + subjectId);
    localStorage.removeItem(KEYS.bookmarksPrefix + subjectId);
    localStorage.removeItem(KEYS.presetsPrefix + subjectId);
    localStorage.removeItem(KEYS.yearExamsPrefix + subjectId);
  } catch {}
}

export function getBookmarks(subjectId) {
  const list = readJSON(KEYS.bookmarksPrefix + subjectId, []);
  return new Set(Array.isArray(list) ? list.map(String) : []);
}

export function toggleBookmark(subjectId, questionId) {
  const set = getBookmarks(subjectId);
  const key = String(questionId);
  const added = !set.has(key);
  if (added) {
    set.add(key);
  } else {
    set.delete(key);
  }
  writeJSON(KEYS.bookmarksPrefix + subjectId, Array.from(set));
  return { set, added };
}

export function getPresetStore(subjectId) {
  return readJSON(KEYS.presetsPrefix + subjectId, {});
}

export function savePresetExamState(subjectId, presetId, stateObj) {
  const store = getPresetStore(subjectId);
  store[String(presetId)] = {
    ...stateObj,
    updatedAt: Date.now()
  };
  writeJSON(KEYS.presetsPrefix + subjectId, store);
  return store;
}

export function resetPresetExamState(subjectId, presetId) {
  const store = getPresetStore(subjectId);
  delete store[String(presetId)];
  writeJSON(KEYS.presetsPrefix + subjectId, store);
  return store;
}

export function getYearExamStore(subjectId) {
  return readJSON(KEYS.yearExamsPrefix + subjectId, {});
}

export function saveYearExamState(subjectId, examId, stateObj) {
  const store = getYearExamStore(subjectId);
  store[String(examId)] = {
    ...stateObj,
    updatedAt: Date.now()
  };
  writeJSON(KEYS.yearExamsPrefix + subjectId, store);
  return store;
}

export function resetYearExamState(subjectId, examId) {
  const store = getYearExamStore(subjectId);
  delete store[String(examId)];
  writeJSON(KEYS.yearExamsPrefix + subjectId, store);
  return store;
}

export function getLastChapter(subjectId) {
  try {
    return localStorage.getItem(KEYS.lastChapterPrefix + subjectId);
  } catch {
    return null;
  }
}

export function setLastChapter(subjectId, chapterId) {
  try {
    localStorage.setItem(KEYS.lastChapterPrefix + subjectId, String(chapterId));
  } catch {}
}

export function getCustomSubjects() {
  const list = readJSON(KEYS.customSubjects, []);
  return Array.isArray(list) ? list : [];
}

export function addCustomSubject(entry) {
  const list = getCustomSubjects().filter((s) => s.id !== entry.id);
  list.push(entry);
  writeJSON(KEYS.customSubjects, list);
  return list;
}

export function getTotalAnsweredCount(subjectIds = []) {
  let total = 0;
  const seen = new Set(subjectIds);
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith(KEYS.answersPrefix)) {
        seen.add(k.slice(KEYS.answersPrefix.length));
      }
    }
  } catch {}
  for (const id of seen) {
    const map = getSubjectAnswers(id);
    total += Object.keys(map).length;
  }
  return total;
}

export function exportAllProgress() {
  const dump = {
    app: "MedQuiz",
    exportedAt: new Date().toISOString(),
    data: {}
  };
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith("medQuiz.")) {
        dump.data[k] = localStorage.getItem(k);
      }
    }
  } catch {}
  return dump;
}

export function importAllProgress(payload) {
  if (!payload || typeof payload !== "object" || !payload.data || typeof payload.data !== "object") {
    throw new Error("File sao lưu tiến độ không đúng định dạng MedQuiz.");
  }
  let count = 0;
  for (const [k, v] of Object.entries(payload.data)) {
    if (k.startsWith("medQuiz.") && typeof v === "string") {
      try {
        localStorage.setItem(k, v);
        count += 1;
      } catch {}
    }
  }
  return count;
}
