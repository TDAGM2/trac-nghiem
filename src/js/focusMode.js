// Focus Mode: Fullscreen + Escape Keyboard Lock, Leave Detection & Setup Modal
import { escapeHtml } from "./homeView.js";
import { getPreference, getSubjectAnswers, setPreference } from "./state.js";

export const MAX_FOCUS_LEAVES = 2;
const VIOLATION_DEBOUNCE_MS = 800;

export function isFullscreenSupported() {
  const el = document.documentElement;
  return Boolean(
    (document.fullscreenEnabled || document.webkitFullscreenEnabled) &&
      (el.requestFullscreen || el.webkitRequestFullscreen)
  );
}

function isBlockedShortcut(e) {
  const key = (e.key || "").toLowerCase();
  if (key === "f5" || key === "f12") return true;
  if (e.ctrlKey || e.metaKey) {
    if (key === "r" || key === "p" || key === "s" || key === "u") return true;
    if (e.shiftKey && (key === "i" || key === "j" || key === "c")) return true;
  }
  return false;
}

function shuffleArray(list) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function pickFocusQuestions(subjectId, bank, chapterId, count, options = {}) {
  const { prioritize = true, shuffle = true } = options;
  const chapterQuestions = bank.questions.filter((q) => String(q.chapter) === String(chapterId));
  if (!chapterQuestions.length) return [];

  let ordered;
  if (prioritize) {
    const answers = getSubjectAnswers(subjectId);
    const priorityPool = [];
    const doneCorrectPool = [];
    for (const q of chapterQuestions) {
      const rec = answers[String(q.id)];
      if (!rec || !rec.correct) {
        priorityPool.push(q);
      } else {
        doneCorrectPool.push(q);
      }
    }
    ordered = shuffle
      ? [...shuffleArray(priorityPool), ...shuffleArray(doneCorrectPool)]
      : [...priorityPool, ...doneCorrectPool];
  } else {
    ordered = shuffle ? shuffleArray(chapterQuestions) : chapterQuestions.slice();
  }

  const parsed = Number.parseInt(String(count), 10);
  const safeCount = Math.max(1, Math.min(Number.isFinite(parsed) ? parsed : ordered.length, ordered.length));
  return ordered.slice(0, safeCount);
}

export function createFocusLock({ onViolation }) {
  let active = false;
  let paused = false;
  let entering = false;
  let lastViolationAt = 0;

  function triggerViolation(reason) {
    if (!active || paused || entering) return;
    const now = Date.now();
    if (now - lastViolationAt < VIOLATION_DEBOUNCE_MS) return;
    lastViolationAt = now;
    paused = true;
    onViolation(reason);
  }

  function handleVisibilityChange() {
    if (document.hidden) {
      triggerViolation("tab");
    }
  }

  function handleBlur() {
    triggerViolation("blur");
  }

  function handleFullscreenChange() {
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (!fsEl) {
      triggerViolation("fullscreen");
    }
  }

  function handleBeforeUnload(e) {
    if (!active) return;
    e.preventDefault();
    e.returnValue = "";
  }

  function handleKeyDown(e) {
    if (!active) return;
    if (isBlockedShortcut(e)) {
      e.preventDefault();
      e.stopPropagation();
    }
  }

  function handleContextMenu(e) {
    if (!active) return;
    e.preventDefault();
  }

  document.addEventListener("visibilitychange", handleVisibilityChange);
  window.addEventListener("blur", handleBlur);
  document.addEventListener("fullscreenchange", handleFullscreenChange);
  document.addEventListener("webkitfullscreenchange", handleFullscreenChange);
  window.addEventListener("beforeunload", handleBeforeUnload);
  document.addEventListener("keydown", handleKeyDown, true);
  document.addEventListener("contextmenu", handleContextMenu);

  async function enter() {
    entering = true;
    let fullscreen = false;
    let keyboardLocked = false;
    const root = document.documentElement;

    try {
      const currentFs = document.fullscreenElement || document.webkitFullscreenElement;
      if (!currentFs) {
        if (root.requestFullscreen) {
          await root.requestFullscreen({ navigationUI: "hide" });
          fullscreen = true;
        } else if (root.webkitRequestFullscreen) {
          root.webkitRequestFullscreen();
          fullscreen = true;
        }
      } else {
        fullscreen = true;
      }
    } catch {
      fullscreen = false;
    }

    try {
      if (navigator.keyboard && typeof navigator.keyboard.lock === "function") {
        await navigator.keyboard.lock(["Escape"]);
        keyboardLocked = true;
      }
    } catch {
      keyboardLocked = false;
    }

    active = true;
    paused = false;
    // Allow browser fullscreen transition events to settle briefly
    setTimeout(() => {
      entering = false;
    }, 250);

    return { fullscreen, keyboardLocked };
  }

  function exit() {
    active = false;
    paused = false;
    entering = false;
    try {
      navigator.keyboard?.unlock?.();
    } catch {}
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      } else if (document.webkitFullscreenElement && document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
      }
    } catch {}
  }

  function destroy() {
    exit();
    document.removeEventListener("visibilitychange", handleVisibilityChange);
    window.removeEventListener("blur", handleBlur);
    document.removeEventListener("fullscreenchange", handleFullscreenChange);
    document.removeEventListener("webkitfullscreenchange", handleFullscreenChange);
    window.removeEventListener("beforeunload", handleBeforeUnload);
    document.removeEventListener("keydown", handleKeyDown, true);
    document.removeEventListener("contextmenu", handleContextMenu);
  }

  return {
    enter,
    exit,
    destroy,
    isActive: () => active,
    isPaused: () => paused,
    setPaused: (val) => {
      paused = Boolean(val);
    }
  };
}

export function openFocusSetupDialog({ subject, bank, activeChapterId, onStart }) {
  const dialog = document.getElementById("focusSetupDialog");
  const chapterSelect = document.getElementById("focusChapterSelect");
  const countInput = document.getElementById("focusCountInput");
  const maxHint = document.getElementById("focusCountMaxHint");
  const prioritizeInput = document.getElementById("focusPrioritizeInput");
  const shuffleInput = document.getElementById("focusShuffleInput");
  const iosNotice = document.getElementById("focusIosNotice");
  const feedbackBtns = dialog.querySelectorAll("#focusFeedbackMode button");
  const cancelBtn = document.getElementById("focusCancelBtn");
  const closeBtn = document.getElementById("focusCloseDialogBtn");
  const form = document.getElementById("focusSetupForm");

  const chapterMap = new Map(bank.chapters.map((ch) => [String(ch.id), ch]));
  const answers = getSubjectAnswers(subject.id);

  // Build chapter options grouped by bank.groups
  chapterSelect.innerHTML = "";
  const groups =
    bank.groups && bank.groups.length
      ? bank.groups
      : [{ id: "all", name: "", chapterIds: bank.chapters.map((c) => c.id) }];

  for (const group of groups) {
    const groupChapters = (group.chapterIds || [])
      .map((cid) => chapterMap.get(String(cid)))
      .filter(Boolean);
    if (!groupChapters.length) continue;

    const parentEl =
      groups.length > 1 && group.name
        ? (() => {
            const og = document.createElement("optgroup");
            og.label = group.name;
            chapterSelect.appendChild(og);
            return og;
          })()
        : chapterSelect;

    groupChapters.forEach((ch, idx) => {
      const chQs = bank.questions.filter((q) => String(q.chapter) === String(ch.id));
      const done = chQs.filter((q) => Boolean(answers[String(q.id)])).length;
      const opt = document.createElement("option");
      opt.value = String(ch.id);
      const num = ch.sourceChapter || idx + 1;
      opt.textContent = `${num}. ${ch.name} (${done}/${chQs.length} đã làm)`;
      parentEl.appendChild(opt);
    });
  }

  const defaultChapterId = chapterMap.has(String(activeChapterId))
    ? String(activeChapterId)
    : String(bank.chapters[0]?.id ?? "");
  chapterSelect.value = defaultChapterId;

  let selectedFeedback = getPreference("focusFeedback", "exam");
  if (selectedFeedback !== "study" && selectedFeedback !== "exam") {
    selectedFeedback = "exam";
  }

  function syncFeedbackButtons() {
    feedbackBtns.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.focusFeedback === selectedFeedback);
    });
  }
  syncFeedbackButtons();

  feedbackBtns.forEach((btn) => {
    btn.onclick = () => {
      selectedFeedback = btn.dataset.focusFeedback;
      syncFeedbackButtons();
    };
  });

  prioritizeInput.checked = getPreference("focusPrioritize", "true") !== "false";
  shuffleInput.checked = getPreference("focusShuffle", "true") !== "false";
  iosNotice.hidden = isFullscreenSupported();

  function updateCountBounds(preserveSaved = false) {
    const chId = chapterSelect.value;
    const chQs = bank.questions.filter((q) => String(q.chapter) === String(chId));
    const maxCount = Math.max(1, chQs.length);
    countInput.min = "1";
    countInput.max = String(maxCount);
    maxHint.innerHTML = `Tối đa <strong>${escapeHtml(String(maxCount))}</strong> câu trong chương này`;

    let desired = preserveSaved
      ? Number.parseInt(getPreference("focusCount", "20"), 10)
      : Number.parseInt(countInput.value, 10);
    if (!Number.isFinite(desired) || desired < 1) desired = Math.min(20, maxCount);
    if (desired > maxCount) desired = maxCount;
    countInput.value = String(desired);
  }

  updateCountBounds(true);
  chapterSelect.onchange = () => updateCountBounds(false);

  // Quick-pick count buttons
  dialog.querySelectorAll("[data-focus-quick-count]").forEach((btn) => {
    btn.onclick = () => {
      const maxCount = Number.parseInt(countInput.max, 10) || 1;
      const val = btn.dataset.focusQuickCount === "all"
        ? maxCount
        : Math.min(Number.parseInt(btn.dataset.focusQuickCount, 10), maxCount);
      countInput.value = String(Math.max(1, val));
    };
  });

  function closeDialog() {
    dialog.hidden = true;
    document.removeEventListener("keydown", handleDialogKeyDown);
  }

  function handleDialogKeyDown(e) {
    if (e.key === "Escape") {
      e.preventDefault();
      closeDialog();
    }
  }

  cancelBtn.onclick = closeDialog;
  closeBtn.onclick = closeDialog;
  dialog.onclick = (e) => {
    if (e.target === dialog) closeDialog();
  };

  form.onsubmit = (e) => {
    e.preventDefault();
    const chId = chapterSelect.value;
    const chapter = chapterMap.get(String(chId));
    if (!chapter) return;

    const maxCount = Number.parseInt(countInput.max, 10) || 1;
    let count = Number.parseInt(countInput.value, 10);
    if (!Number.isFinite(count) || count < 1) count = 1;
    if (count > maxCount) count = maxCount;

    const prioritize = Boolean(prioritizeInput.checked);
    const shuffle = Boolean(shuffleInput.checked);

    setPreference("focusCount", String(count));
    setPreference("focusFeedback", selectedFeedback);
    setPreference("focusPrioritize", String(prioritize));
    setPreference("focusShuffle", String(shuffle));

    const questions = pickFocusQuestions(subject.id, bank, chapter.id, count, {
      prioritize,
      shuffle
    });
    if (!questions.length) return;

    closeDialog();
    onStart({
      chapter,
      count: questions.length,
      feedback: selectedFeedback,
      prioritize,
      shuffle,
      questions
    });
  };

  dialog.hidden = false;
  document.addEventListener("keydown", handleDialogKeyDown);
  countInput.focus();
}
