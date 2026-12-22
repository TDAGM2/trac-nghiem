// Main Application Orchestrator
import {
  loadSubjectBank,
  loadSubjectPractice,
  loadSubjectsRegistry,
  loadSubjectVocabulary,
  loadSubjectYearExams,
  normalizeQuestionBank
} from "./dataLoader.js";
import { buildPresetExams, createExamController, createRandomExam, renderExamCenter } from "./examView.js";
import { openFocusSetupDialog, pickFocusQuestions } from "./focusMode.js";
import {
  createCloudSyncManager,
  getProfileDefinition,
  isFirebaseConfigured
} from "./firebaseSync.js";
import { escapeHtml, renderHomeLibrary } from "./homeView.js";
import { createProfileViewController } from "./profileView.js";
import { getFilteredQuestions, renderHeroStats, renderQuizView } from "./quizView.js";
import {
  renderSidebarChapters,
  renderSidebarProgress,
  renderSidebarSubjects
} from "./sidebarView.js";
import {
  renderPracticeChecklistView,
  renderVocabularyFlashcardsView
} from "./subjectExtrasView.js";
import {
  addCustomSubject,
  clearChapterAnswers,
  clearSubjectProgress,
  exportAllProgress,
  getActiveProfileId,
  getFontSize,
  getLastChapter,
  getPreference,
  getPresetStore,
  getProfileName,
  getSubjectAnswers,
  getTheme,
  getUiStyle,
  getYearExamStore,
  hydrateActiveProfileFromCloud,
  importAllProgress,
  mergeCloudAndBuildLocalBackfillPatch,
  setActiveProfile,
  setCachedProfileName,
  setFontSize,
  setLastChapter,
  setPreference,
  setStateMutationHandler,
  setTheme,
  setUiStyle,
  updateProfileSummariesFromCloud
} from "./state.js";

const appState = {
  registry: null,
  subjects: [],
  currentSubject: null,
  currentBank: null,
  currentYearExams: [],
  currentPractice: null,
  currentVocab: null,
  activeChapterId: null,
  view: "home", // "home" | "quiz" | "exam-center" | "practice" | "vocab"
  examCenterTab: "presets",
  filter: "all",
  bookmarkOnly: false,
  searchQuery: "",
  currentIndex: 0,
  chapterMode: getPreference("chapterMode", "single"),
  explanationCollapsed: false,
  gridHidden: false,
  pendingMultiMap: new Map()
};

function updateSyncStatusUI(status) {
  const pill = document.getElementById("cloudSyncPill");
  const pillText = document.getElementById("cloudSyncText");
  const topbarSync = document.getElementById("syncStatus");
  const feedback = document.getElementById("accountFeedback");
  const accountCtrl = document.getElementById("accountControl");
  const profileErr = document.getElementById("profileErrorBanner");

  const errDetail =
    status.state === "error" && (status.errorCode || status.errorMessage)
      ? `${status.errorCode || "error"}: ${status.errorMessage || ""}`
      : "";

  if (pill && pillText) {
    pill.dataset.state = status.state || "idle";
    pillText.textContent = status.text || "Sẵn sàng";
    pill.title = errDetail || status.text || "";
  }
  if (topbarSync) {
    topbarSync.textContent = status.text || "Sẵn sàng";
    topbarSync.title = errDetail || status.text || "";
  }
  if (accountCtrl) {
    accountCtrl.dataset.syncState = status.state || "idle";
  }
  if (feedback) {
    if (errDetail) {
      feedback.textContent = `Lỗi Firebase (${errDetail}). Dữ liệu tạm lưu cục bộ trên trình duyệt.`;
    } else {
      feedback.textContent = isFirebaseConfigured()
        ? `${status.text} · Dữ liệu đồng bộ qua Firebase Firestore`
        : `${status.text} · Dán mã vào firebase-config.js để đồng bộ đa thiết bị`;
    }
  }
  if (profileErr) {
    if (errDetail) {
      profileErr.hidden = false;
      profileErr.innerHTML = `<strong>Chi tiết lỗi Firebase (${escapeHtml(status.errorCode)}):</strong> ${escapeHtml(status.errorMessage)}`;
    } else {
      profileErr.hidden = true;
      profileErr.textContent = "";
    }
  }
}

function getProfileInitials(name, fallbackCode) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  if (parts.length === 1 && parts[0].length >= 2) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return fallbackCode || "P";
}

function updateActivePersonTopbar(profileId = getActiveProfileId()) {
  const def = getProfileDefinition(profileId);
  const name = getProfileName(profileId);
  const avatarEl = document.getElementById("accountAvatar");
  const labelEl = document.getElementById("accountLabel");

  if (avatarEl) {
    avatarEl.textContent = getProfileInitials(name, def.shortCode);
    avatarEl.style.background = def.gradient;
  }
  if (labelEl) {
    labelEl.textContent = name;
  }
}

const cloudSync = createCloudSyncManager({
  onStatusChange: updateSyncStatusUI,
  onProfilesListUpdate: (cloudMap) => {
    updateProfileSummariesFromCloud(cloudMap);
    if (!document.getElementById("profileScreen").hidden) {
      profileView.render();
    }
  },
  onProfileSnapshot: async (profileId, cloudDoc) => {
    if (profileId !== getActiveProfileId()) return;
    hydrateActiveProfileFromCloud(profileId, cloudDoc);
    updateActivePersonTopbar(profileId);
    try {
      const registry = await loadSubjectsRegistry();
      appState.registry = registry;
      appState.subjects = registry.subjects;
    } catch {}
    if (!document.getElementById("appShell").hidden) {
      refreshAll();
    }
  }
});

setStateMutationHandler((profileId, patch) => {
  cloudSync.writeProfilePatch(profileId, patch);
});

const profileView = createProfileViewController({
  onSelectProfile: handleSelectProfile,
  onRenameProfile: handleRenameProfile
});

async function handleRenameProfile(profileId, nextName) {
  const cleanName = setCachedProfileName(profileId, nextName);
  const res = await cloudSync.renameProfile(profileId, cleanName);
  if (res.synced) {
    showToast(`Đã đổi tên thành "${res.name}" và lưu lên Cloud.`);
  } else {
    showToast(`Đã đổi tên thành "${res.name}" (lưu cục bộ).`);
  }
  if (profileId === getActiveProfileId()) {
    updateActivePersonTopbar(profileId);
  }
}

async function handleSelectProfile(profileId) {
  profileView.setLoadingProfile(profileId);
  cloudSync.unsubscribeProfilesList();
  setActiveProfile(profileId);

  const cloudResult = await cloudSync.openProfile(profileId);
  if (cloudResult.fromCloud) {
    const backfillPatch = mergeCloudAndBuildLocalBackfillPatch(
      profileId,
      cloudResult.data,
      cloudResult.exists
    );
    if (backfillPatch) {
      cloudSync.writeProfilePatch(profileId, backfillPatch);
    }
  } else if (cloudResult.error) {
    showToast(`Lỗi Firebase (${cloudResult.error.code}): ${cloudResult.error.message}`);
  }

  try {
    const registry = await loadSubjectsRegistry();
    appState.registry = registry;
    appState.subjects = registry.subjects;
    if (registry.siteTitle) {
      document.title = registry.siteTitle;
    }
  } catch (err) {
    console.error(err);
    showToast("Không thể tải danh sách môn học.");
  }

  appState.view = "home";
  appState.currentSubject = null;
  appState.currentBank = null;
  appState.currentYearExams = [];
  appState.filter = "all";
  appState.bookmarkOnly = false;
  appState.searchQuery = "";
  appState.currentIndex = 0;
  appState.chapterMode = getPreference("chapterMode", "single");
  appState.pendingMultiMap.clear();
  document.getElementById("searchInput").value = "";
  const bookmarkBtn = document.getElementById("bookmarkFilter");
  bookmarkBtn.classList.remove("active");
  bookmarkBtn.setAttribute("aria-pressed", "false");
  bookmarkBtn.textContent = "☆";

  const shell = document.getElementById("appShell");
  shell.classList.toggle("sidebar-collapsed", getPreference("sidebarCollapsed", "0") === "1");

  updateActivePersonTopbar(profileId);
  profileView.hide();
  refreshAll();
  window.scrollTo({ top: 0, behavior: "auto" });
}

function switchToProfileSelector() {
  if (!document.getElementById("examOverlay").hidden) {
    examController.close();
  }
  document.getElementById("accountMenu").hidden = true;
  document.getElementById("accountButton").setAttribute("aria-expanded", "false");
  closeMobileMenu();
  cloudSync.unsubscribeActiveProfile();
  profileView.show();
  cloudSync.subscribeProfilesList();
  window.scrollTo({ top: 0, behavior: "auto" });
}

let toastTimer = null;
function showToast(message) {
  const el = document.getElementById("toast");
  el.textContent = message;
  el.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("visible"), 2600);
}

function openLightbox(src) {
  const box = document.getElementById("imageLightbox");
  document.getElementById("lightboxImg").src = src;
  box.hidden = false;
}

function closeLightbox() {
  document.getElementById("imageLightbox").hidden = true;
  document.getElementById("lightboxImg").src = "";
}

const examController = createExamController({
  onClose: () => {
    if (appState.currentSubject && appState.currentBank) {
      refreshAll();
    }
  },
  onZoomImage: openLightbox,
  onShowToast: showToast
});

function closeMobileMenu() {
  document.getElementById("appShell").classList.remove("menu-open");
  document.getElementById("scrim").classList.remove("visible");
}

function openMobileMenu() {
  document.getElementById("appShell").classList.add("menu-open");
  document.getElementById("scrim").classList.add("visible");
}

function goHome() {
  appState.view = "home";
  appState.currentSubject = null;
  appState.currentBank = null;
  appState.currentYearExams = [];
  appState.currentPractice = null;
  appState.currentVocab = null;
  appState.bookmarkOnly = false;
  appState.searchQuery = "";
  document.getElementById("searchInput").value = "";
  document.getElementById("bookmarkFilter").classList.remove("active");
  document.getElementById("bookmarkFilter").setAttribute("aria-pressed", "false");
  closeMobileMenu();
  refreshAll();
}

async function openSubject(subjectId) {
  const subject = appState.subjects.find((s) => s.id === subjectId);
  if (!subject || subject.status !== "active") {
    showToast("Môn này chưa nạp dữ liệu. Thêm file JSON vào thư mục data/ hoặc nạp từ menu góc phải.");
    return;
  }

  try {
    showToast(`Đang mở ${subject.name}…`);
    const [bank, yearExams, practiceData, vocabData] = await Promise.all([
      loadSubjectBank(subject),
      loadSubjectYearExams(subject),
      loadSubjectPractice(subject),
      loadSubjectVocabulary(subject)
    ]);

    appState.currentSubject = subject;
    appState.currentBank = bank;
    appState.currentYearExams = yearExams;
    appState.currentPractice = practiceData;
    appState.currentVocab = vocabData;

    // Auto-clean legacy duplicate TACN vocab-* answer keys that no longer match any valid question ID
    if (subject.id === "tacn") {
      const validIds = new Set(bank.questions.map((q) => String(q.id)));
      const legacyKeys = Object.keys(getSubjectAnswers(subject.id)).filter(
        (k) => /^vocab-\d+$/.test(k) && !validIds.has(k)
      );
      if (legacyKeys.length) {
        clearChapterAnswers(subject.id, legacyKeys);
      }
    }
    appState.view = "quiz";
    appState.filter = "all";
    appState.bookmarkOnly = false;
    appState.searchQuery = "";
    appState.currentIndex = 0;
    appState.pendingMultiMap.clear();
    document.getElementById("searchInput").value = "";

    const savedChapter = getLastChapter(subject.id);
    const validSaved = bank.chapters.find((c) => String(c.id) === String(savedChapter));
    appState.activeChapterId = validSaved ? validSaved.id : bank.chapters[0]?.id ?? 1;

    closeMobileMenu();
    refreshAll();
    window.scrollTo({ top: 0, behavior: "smooth" });
  } catch (err) {
    console.error(err);
    showToast(err.message || "Không thể tải dữ liệu môn học.");
  }
}

function selectChapter(chapterId) {
  appState.activeChapterId = chapterId;
  appState.view = "quiz";
  appState.currentIndex = 0;
  appState.explanationCollapsed = false;
  appState.pendingMultiMap.clear();
  if (appState.currentSubject) {
    setLastChapter(appState.currentSubject.id, chapterId);
  }
  closeMobileMenu();
  refreshAll();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function openExamCenter(tab = "presets") {
  appState.view = "exam-center";
  appState.examCenterTab = tab;
  closeMobileMenu();
  refreshAll();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function openExtraTool(kind) {
  appState.view = kind;
  closeMobileMenu();
  refreshAll();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function openYearExamSession(yearExam) {
  if (!appState.currentSubject) return;
  const store = getYearExamStore(appState.currentSubject.id);
  closeMobileMenu();
  examController.open({
    kind: "year",
    subjectId: appState.currentSubject.id,
    id: String(yearExam.id),
    title: yearExam.title,
    kicker: `${appState.currentSubject.name.toUpperCase()} • ĐỀ THI CÁC NĂM`,
    questions: yearExam.questions,
    savedState: store[String(yearExam.id)] || null
  });
}

function openPresetExamSession(preset) {
  if (!appState.currentSubject) return;
  const store = getPresetStore(appState.currentSubject.id);
  examController.open({
    kind: "preset",
    subjectId: appState.currentSubject.id,
    id: preset.id,
    title: preset.title,
    kicker: appState.currentSubject.examConfig?.kicker || `${appState.currentSubject.name.toUpperCase()} • THI KẾT THÚC HỌC PHẦN`,
    questions: preset.questions,
    savedState: store[preset.id] || null
  });
}

function openRandomExamSession() {
  if (!appState.currentSubject || !appState.currentBank) return;
  const exam = createRandomExam(appState.currentSubject, appState.currentBank);
  examController.open({
    kind: "random",
    subjectId: appState.currentSubject.id,
    id: exam.id,
    title: exam.title,
    kicker: exam.kicker,
    questions: exam.questions,
    savedState: null
  });
}

function startFocusSession({ chapter, count, feedback, prioritize, shuffle, questions }) {
  if (!appState.currentSubject || !appState.currentBank) return;
  const subject = appState.currentSubject;
  const bank = appState.currentBank;
  const sessionQuestions =
    questions && questions.length
      ? questions
      : pickFocusQuestions(subject.id, bank, chapter.id, count, { prioritize, shuffle });
  if (!sessionQuestions.length) {
    showToast("Chương này chưa có câu hỏi để bắt đầu chế độ tập trung.");
    return;
  }

  closeMobileMenu();
  examController.open({
    kind: "focus",
    subjectId: subject.id,
    id: `focus-${Date.now()}`,
    title: `Tập trung • ${chapter.name} • ${sessionQuestions.length} câu`,
    kicker: `${subject.name.toUpperCase()} • CHẾ ĐỘ TẬP TRUNG`,
    questions: sessionQuestions,
    savedState: null,
    focus: {
      feedback,
      onRetry: () => {
        const freshQuestions = pickFocusQuestions(subject.id, bank, chapter.id, count, {
          prioritize,
          shuffle
        });
        startFocusSession({
          chapter,
          count,
          feedback,
          prioritize,
          shuffle,
          questions: freshQuestions
        });
      }
    }
  });
}

function openFocusSetup() {
  if (!appState.currentSubject || !appState.currentBank) return;
  closeMobileMenu();
  openFocusSetupDialog({
    subject: appState.currentSubject,
    bank: appState.currentBank,
    activeChapterId: appState.activeChapterId,
    onStart: startFocusSession
  });
}

function updateTopbarMeta() {
  const eyebrow = document.getElementById("eyebrow");
  const title = document.getElementById("chapterTitle");
  const brandEl = document.getElementById("topbarHomeLink");
  brandEl.textContent = appState.registry?.brandName || "Quiz";

  if (appState.view === "home" || !appState.currentSubject) {
    eyebrow.textContent = "TRANG CHỦ QUIZ";
    title.textContent = "Thư viện môn học";
    return;
  }

  if (appState.view === "exam-center") {
    eyebrow.textContent = appState.currentSubject.name.toUpperCase();
    title.textContent = "Đề thi luyện tập 80 câu & Đề các năm";
    return;
  }

  if (appState.view === "practice") {
    eyebrow.textContent = appState.currentSubject.name.toUpperCase();
    title.textContent = "Checklist thực hành lâm sàng";
    return;
  }

  if (appState.view === "vocab") {
    eyebrow.textContent = appState.currentSubject.name.toUpperCase();
    title.textContent = "Flashcards & Từ vựng TACN";
    return;
  }

  const chapter = appState.currentBank?.chapters.find(
    (c) => String(c.id) === String(appState.activeChapterId)
  );
  eyebrow.textContent = appState.currentSubject.name.toUpperCase();
  title.textContent = chapter ? chapter.name : appState.currentSubject.name;
}

function refreshAll() {
  const shell = document.getElementById("appShell");
  const isHome = appState.view === "home" || !appState.currentSubject;
  shell.classList.toggle("home-layout", isHome);

  document.getElementById("homeSection").hidden = !isHome;
  document.getElementById("heroPanel").hidden = isHome || appState.view !== "quiz";
  document.getElementById("quizToolbar").hidden = isHome || appState.view !== "quiz";
  document.getElementById("quizLayout").hidden = isHome || appState.view !== "quiz";
  document.getElementById("examCenter").hidden = isHome || appState.view !== "exam-center";
  const practiceEl = document.getElementById("practiceCenter");
  const vocabEl = document.getElementById("vocabCenter");
  if (practiceEl) practiceEl.hidden = isHome || appState.view !== "practice";
  if (vocabEl) vocabEl.hidden = isHome || appState.view !== "vocab";

  updateTopbarMeta();

  if (isHome) {
    renderHomeLibrary(appState.subjects, openSubject);
    return;
  }

  const subject = appState.currentSubject;
  const bank = appState.currentBank;

  renderSidebarSubjects(appState.subjects, subject.id, openSubject);
  renderSidebarProgress(subject, bank);
  renderSidebarChapters({
    subject,
    bank,
    yearExams: appState.currentYearExams,
    practiceData: appState.currentPractice,
    vocabData: appState.currentVocab,
    activeChapterId: appState.activeChapterId,
    inExamCenter: appState.view === "exam-center",
    inExtraView: appState.view === "practice" || appState.view === "vocab" ? appState.view : null,
    onSelectChapter: selectChapter,
    onOpenExamCenter: openExamCenter,
    onOpenYearExam: openYearExamSession,
    onOpenExtraTool: openExtraTool,
    onOpenFocus: openFocusSetup
  });

  if (appState.view === "practice" && practiceEl) {
    renderPracticeChecklistView({
      container: practiceEl,
      practiceData: appState.currentPractice,
      subjectId: subject.id,
      onBackToQuiz: () => {
        appState.view = "quiz";
        refreshAll();
      }
    });
    return;
  }

  if (appState.view === "vocab" && vocabEl) {
    renderVocabularyFlashcardsView({
      container: vocabEl,
      vocabData: appState.currentVocab,
      onBackToQuiz: () => {
        appState.view = "quiz";
        refreshAll();
      }
    });
    return;
  }

  if (appState.view === "exam-center") {
    renderExamCenter({
      subject,
      bank,
      yearExams: appState.currentYearExams,
      activeTab: appState.examCenterTab,
      onSwitchTab: (tab) => {
        appState.examCenterTab = tab;
        refreshAll();
      },
      onStartPreset: openPresetExamSession,
      onStartRandom: openRandomExamSession,
      onStartYearExam: openYearExamSession
    });
    return;
  }

  // Quiz View
  renderHeroStats(subject, bank);

  // Sync filter tabs active state
  document.querySelectorAll("#filterTabs button").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.filter === appState.filter);
  });

  const filteredQuestions = getFilteredQuestions({
    bank,
    chapterId: appState.activeChapterId,
    filter: appState.filter,
    bookmarkOnly: appState.bookmarkOnly,
    searchQuery: appState.searchQuery,
    subjectId: subject.id
  });

  if (appState.currentIndex >= filteredQuestions.length) {
    appState.currentIndex = Math.max(0, filteredQuestions.length - 1);
  }

  renderQuizView({
    subject,
    bank,
    chapterId: appState.activeChapterId,
    filteredQuestions,
    currentIndex: appState.currentIndex,
    chapterMode: appState.chapterMode,
    explanationCollapsed: appState.explanationCollapsed,
    pendingMultiMap: appState.pendingMultiMap,
    onSelectIndex: (nextIdx) => {
      appState.currentIndex = nextIdx;
      refreshAll();
    },
    onAnswerChanged: (focusIdx) => {
      if (typeof focusIdx === "number") appState.currentIndex = focusIdx;
      refreshAll();
    },
    onBookmarkChanged: () => refreshAll(),
    onToggleExplanationCollapse: () => {
      appState.explanationCollapsed = !appState.explanationCollapsed;
      refreshAll();
    },
    onZoomImage: openLightbox,
    onShowToast: showToast
  });
}

function updateThemeToggleUI() {
  const dark = getTheme() === "dark";
  const btn = document.getElementById("themeToggle");
  btn.textContent = dark ? "☀" : "☾";
  btn.title = dark ? "Chuyển chế độ sáng" : "Chuyển chế độ tối";
  btn.setAttribute("aria-label", btn.title);
  btn.setAttribute("aria-pressed", String(dark));
  updateThemeCustomizerUI();
}

function updateThemeCustomizerUI() {
  const style = getUiStyle();
  const theme = getTheme();
  const fontSize = getFontSize();
  document.documentElement.dataset.uiStyle = style;
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.fontSize = fontSize;

  document.querySelectorAll("[data-select-style]").forEach((btn) => {
    const active = btn.dataset.selectStyle === style;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
  document.querySelectorAll("[data-select-theme]").forEach((btn) => {
    const active = btn.dataset.selectTheme === theme;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
  document.querySelectorAll("[data-select-fontsize]").forEach((btn) => {
    const active = btn.dataset.selectFontsize === fontSize;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
}

function bindGlobalEvents() {
  // Home links
  for (const id of ["sidebarHomeLink", "topbarHomeLink", "goHomeMenuBtn"]) {
    const el = document.getElementById(id);
    el.addEventListener("click", () => {
      document.getElementById("accountMenu").hidden = true;
      document.getElementById("accountButton").setAttribute("aria-expanded", "false");
      goHome();
    });
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        goHome();
      }
    });
  }

  // Theme toggle & Theme Customizer Popover
  updateThemeToggleUI();
  document.getElementById("themeToggle").addEventListener("click", () => {
    setTheme(getTheme() === "dark" ? "light" : "dark");
    updateThemeToggleUI();
  });

  const themePopover = document.getElementById("themeCustomizerPopover");
  const customizerTriggers = [
    document.getElementById("themeCustomizerBtn"),
    document.getElementById("profileThemeBtn")
  ].filter(Boolean);

  function setCustomizerOpen(open) {
    if (!themePopover) return;
    themePopover.hidden = !open;
    for (const tr of customizerTriggers) {
      tr.setAttribute("aria-expanded", String(open));
    }
  }

  for (const tr of customizerTriggers) {
    tr.addEventListener("click", (e) => {
      e.stopPropagation();
      setCustomizerOpen(themePopover.hidden);
    });
  }

  if (themePopover) {
    themePopover.addEventListener("click", (e) => {
      const styleBtn = e.target.closest("[data-select-style]");
      if (styleBtn) {
        const nextStyle = styleBtn.dataset.selectStyle;
        setUiStyle(nextStyle);
        // Suggest each style's signature mode when switching style
        const suggestedTheme = nextStyle === "focus" ? "dark" : "light";
        setTheme(suggestedTheme);
        updateThemeToggleUI();
        return;
      }
      const themeBtn = e.target.closest("[data-select-theme]");
      if (themeBtn) {
        setTheme(themeBtn.dataset.selectTheme);
        updateThemeToggleUI();
        return;
      }
      const fontBtn = e.target.closest("[data-select-fontsize]");
      if (fontBtn) {
        setFontSize(fontBtn.dataset.selectFontsize);
        updateThemeCustomizerUI();
      }
    });

    document.addEventListener("click", (e) => {
      if (
        !themePopover.hidden &&
        !themePopover.contains(e.target) &&
        !customizerTriggers.some((tr) => tr.contains(e.target))
      ) {
        setCustomizerOpen(false);
      }
    });
  }

  // Switch Person quick buttons (topbar + menu)
  document.getElementById("switchPersonBtn").addEventListener("click", switchToProfileSelector);
  document.getElementById("switchPersonMenuBtn").addEventListener("click", switchToProfileSelector);

  // Account / Storage Dropdown Menu (matches state-1.png at 1440px and 390px)
  const accountBtn = document.getElementById("accountButton");
  const accountMenu = document.getElementById("accountMenu");
  accountBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const willOpen = accountMenu.hidden;
    accountMenu.hidden = !willOpen;
    accountBtn.setAttribute("aria-expanded", String(willOpen));
  });
  document.addEventListener("click", (e) => {
    if (!accountMenu.hidden && !document.getElementById("accountControl").contains(e.target)) {
      accountMenu.hidden = true;
      accountBtn.setAttribute("aria-expanded", "false");
    }
  });

  // Import custom subject JSON right from browser
  const subjectInput = document.getElementById("subjectFileInput");
  document.getElementById("importSubjectBtn").addEventListener("click", () => {
    accountMenu.hidden = true;
    accountBtn.setAttribute("aria-expanded", "false");
    subjectInput.click();
  });
  subjectInput.addEventListener("change", async () => {
    const file = subjectInput.files?.[0];
    subjectInput.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const raw = JSON.parse(text);
      const baseName = file.name.replace(/\.json$/i, "");
      const bank = normalizeQuestionBank(raw, { name: raw.title || baseName });
      if (!bank.questions.length) {
        throw new Error("Tệp JSON không chứa mảng questions hợp lệ.");
      }
      const id = "custom-" + baseName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      const entry = {
        id,
        code: (raw.code || baseName.slice(0, 2)).toUpperCase(),
        name: raw.subjectName || raw.title || baseName,
        subtitle: `${bank.questions.length.toLocaleString("vi-VN")} câu • ${bank.chapters.length} chương`,
        kicker: `NGÂN HÀNG ${(raw.subjectName || baseName).toUpperCase()} • ${bank.chapters.length} CHƯƠNG`,
        color: raw.color || "violet",
        status: "active",
        inlineData: raw,
        examConfig: {
          enabled: bank.questions.length >= 10,
          questionCount: Math.min(80, bank.questions.length),
          presetCount: 10
        }
      };
      addCustomSubject(entry);
      appState.registry = await loadSubjectsRegistry();
      appState.subjects = appState.registry.subjects;
      showToast(`Đã nạp môn "${entry.name}" (${bank.questions.length} câu)!`);
      refreshAll();
    } catch (err) {
      showToast(err.message || "Tệp JSON không hợp lệ.");
    }
  });

  // Export / Import progress backup
  document.getElementById("exportProgressBtn").addEventListener("click", () => {
    const dump = exportAllProgress();
    const blob = new Blob([JSON.stringify(dump, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `quiz-tien-do-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    accountMenu.hidden = true;
    accountBtn.setAttribute("aria-expanded", "false");
    showToast("Đã tải xuống bản sao lưu tiến độ!");
  });

  const progressInput = document.getElementById("progressFileInput");
  document.getElementById("importProgressBtn").addEventListener("click", () => {
    accountMenu.hidden = true;
    accountBtn.setAttribute("aria-expanded", "false");
    progressInput.click();
  });
  progressInput.addEventListener("change", async () => {
    const file = progressInput.files?.[0];
    progressInput.value = "";
    if (!file) return;
    try {
      const payload = JSON.parse(await file.text());
      const count = importAllProgress(payload);
      showToast(`Đã khôi phục ${count} mục tiến độ!`);
      appState.registry = await loadSubjectsRegistry();
      appState.subjects = appState.registry.subjects;
      refreshAll();
    } catch (err) {
      showToast(err.message || "Không thể đọc tệp tiến độ.");
    }
  });

  // Sidebar subject dropdown & year exam accordion
  const subjectMenuBtn = document.getElementById("subjectMenuBtn");
  const subjectPicker = document.getElementById("subjectPicker");
  subjectMenuBtn.addEventListener("click", () => {
    const open = subjectPicker.hidden;
    subjectPicker.hidden = !open;
    subjectMenuBtn.setAttribute("aria-expanded", String(open));
  });

  const yearToggleBtn = document.getElementById("yearExamToggleBtn");
  const yearSidebarList = document.getElementById("yearExamSidebarList");
  yearToggleBtn.addEventListener("click", () => {
    const open = yearSidebarList.hidden;
    yearSidebarList.hidden = !open;
    yearToggleBtn.setAttribute("aria-expanded", String(open));
  });

  // Sidebar mobile menu & desktop collapse
  document.getElementById("menuBtn").addEventListener("click", () => {
    const shell = document.getElementById("appShell");
    if (window.innerWidth <= 1050) {
      if (shell.classList.contains("menu-open")) closeMobileMenu();
      else openMobileMenu();
    } else {
      shell.classList.remove("sidebar-collapsed");
      setPreference("sidebarCollapsed", "0");
    }
  });
  document.getElementById("scrim").addEventListener("click", closeMobileMenu);
  document.getElementById("sidebarCollapseBtn").addEventListener("click", () => {
    const shell = document.getElementById("appShell");
    const collapsed = shell.classList.toggle("sidebar-collapsed");
    setPreference("sidebarCollapsed", collapsed ? "1" : "0");
  });

  // Topbar search & bookmark filter
  document.getElementById("searchInput").addEventListener("input", (e) => {
    appState.searchQuery = e.target.value;
    appState.currentIndex = 0;
    if (appState.view === "home") {
      // Quick filter on home subject cards
      const q = appState.searchQuery.trim().toLowerCase();
      const matched = q
        ? appState.subjects.filter(
            (s) => s.name.toLowerCase().includes(q) || (s.subtitle || "").toLowerCase().includes(q)
          )
        : appState.subjects;
      renderHomeLibrary(matched, openSubject);
      return;
    }
    if (appState.view === "quiz") refreshAll();
  });

  document.getElementById("bookmarkFilter").addEventListener("click", () => {
    if (appState.view === "home") {
      showToast("Hãy chọn một môn học trước để lọc câu đánh dấu sao.");
      return;
    }
    appState.bookmarkOnly = !appState.bookmarkOnly;
    appState.currentIndex = 0;
    const btn = document.getElementById("bookmarkFilter");
    btn.classList.toggle("active", appState.bookmarkOnly);
    btn.setAttribute("aria-pressed", String(appState.bookmarkOnly));
    btn.textContent = appState.bookmarkOnly ? "★" : "☆";
    showToast(appState.bookmarkOnly ? "Đang hiện câu đánh dấu sao" : "Đã tắt lọc câu đánh dấu sao");
    refreshAll();
  });

  // Filter tabs
  document.getElementById("filterTabs").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-filter]");
    if (!btn) return;
    appState.filter = btn.dataset.filter;
    appState.currentIndex = 0;
    refreshAll();
  });

  // Random question button
  document.getElementById("randomBtn").addEventListener("click", () => {
    if (!appState.currentBank || !appState.currentSubject) return;
    const list = getFilteredQuestions({
      bank: appState.currentBank,
      chapterId: appState.activeChapterId,
      filter: appState.filter,
      bookmarkOnly: appState.bookmarkOnly,
      searchQuery: appState.searchQuery,
      subjectId: appState.currentSubject.id
    });
    if (!list.length) return;
    appState.currentIndex = Math.floor(Math.random() * list.length);
    refreshAll();
    if (appState.chapterMode === "continuous") {
      const target = document.getElementById(`continuous-q-${appState.currentIndex}`);
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });

  // Single vs Continuous chapter mode toggle
  document.querySelectorAll("#chapterMode button[data-chapter-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      appState.chapterMode = btn.dataset.chapterMode;
      setPreference("chapterMode", appState.chapterMode);
      refreshAll();
    });
  });

  // Hide/Show right question grid
  document.getElementById("toggleGrid").addEventListener("click", () => {
    appState.gridHidden = !appState.gridHidden;
    document.getElementById("questionGrid").hidden = appState.gridHidden;
    document.getElementById("toggleGrid").textContent = appState.gridHidden ? "Hiện" : "Ẩn";
  });

  // Reset chapter progress
  document.getElementById("resetBtn").addEventListener("click", () => {
    if (!appState.currentSubject || !appState.currentBank) return;
    const chQuestions = appState.currentBank.questions.filter(
      (q) => String(q.chapter) === String(appState.activeChapterId)
    );
    if (!window.confirm(`Đặt lại toàn bộ tiến độ của chương này (${chQuestions.length} câu)?`)) return;
    clearChapterAnswers(
      appState.currentSubject.id,
      chQuestions.map((q) => q.id)
    );
    showToast("Đã đặt lại tiến độ chương hiện tại.");
    refreshAll();
  });

  // Reset whole subject progress
  document.getElementById("resetSubjectBtn").addEventListener("click", () => {
    if (!appState.currentSubject) return;
    if (
      !window.confirm(
        `Đặt lại toàn bộ tiến độ, câu đánh dấu sao và lịch sử đề thi của môn ${appState.currentSubject.name}?`
      )
    ) {
      return;
    }
    clearSubjectProgress(appState.currentSubject.id);
    showToast(`Đã đặt lại tiến độ môn ${appState.currentSubject.name}.`);
    refreshAll();
  });

  // Lightbox close
  document.getElementById("lightboxClose").addEventListener("click", closeLightbox);
  document.getElementById("imageLightbox").addEventListener("click", (e) => {
    if (e.target.id === "imageLightbox") closeLightbox();
  });

  // Keyboard navigation in Single mode
  document.addEventListener("keydown", (e) => {
    if (document.body.classList.contains("focus-active")) {
      if (e.key === "Escape" && !document.getElementById("imageLightbox").hidden) {
        closeLightbox();
      }
      return;
    }
    if (e.key === "Escape") {
      if (!document.getElementById("imageLightbox").hidden) {
        closeLightbox();
      } else if (themePopover && !themePopover.hidden) {
        setCustomizerOpen(false);
      } else if (!accountMenu.hidden) {
        accountMenu.hidden = true;
        accountBtn.setAttribute("aria-expanded", "false");
      }
      return;
    }
    if (
      appState.view !== "quiz" ||
      appState.chapterMode !== "single" ||
      !document.getElementById("examOverlay").hidden ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)
    ) {
      return;
    }
    if (e.key === "ArrowRight") {
      document.getElementById("nextBtn")?.click();
    } else if (e.key === "ArrowLeft") {
      document.getElementById("prevBtn")?.click();
    } else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === "f") {
        document.getElementById("bookmarkBtn")?.click();
      } else if (["1", "2", "3", "4"].includes(k)) {
        const opts = document.querySelectorAll("#options .option");
        opts[Number(k) - 1]?.click();
      } else if (["a", "b", "c", "d"].includes(k)) {
        const idx = k.charCodeAt(0) - 97;
        const opts = document.querySelectorAll("#options .option");
        opts[idx]?.click();
      }
    }
  });
}

async function init() {
  bindGlobalEvents();
  updateSyncStatusUI(cloudSync.getStatus());
  profileView.show();
  cloudSync.subscribeProfilesList();

  try {
    const registry = await loadSubjectsRegistry();
    appState.registry = registry;
    appState.subjects = registry.subjects;
    if (registry.siteTitle) {
      document.title = registry.siteTitle;
    }
  } catch (err) {
    console.error(err);
    document.getElementById("subjectCards").innerHTML = `
      <div class="empty-state">
        <h3>Không thể tải tệp cấu hình dữ liệu</h3>
        <p>Vui lòng chạy trang web qua máy chủ tĩnh (ví dụ: python -m http.server hoặc npx serve dist).</p>
      </div>
    `;
  }
}

init();
