// Exam Center (10 preset 80-q exams + random 80-q generator + year exams) & Fullscreen Exam Overlay
import { isSelectionCorrect } from "./dataLoader.js";
import { createFocusLock, MAX_FOCUS_LEAVES } from "./focusMode.js";
import { escapeHtml } from "./homeView.js";
import {
  getPreference,
  getPresetStore,
  getYearExamStore,
  resetPresetExamState,
  resetYearExamState,
  savePresetExamState,
  saveYearExamState,
  setPreference,
  setQuestionAnswer
} from "./state.js";

// Deterministic PRNG (Mulberry32) so preset exams stay consistent across reloads
function seededRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWithRng(list, rng) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function buildPresetExams(subject, bank) {
  const scoredPool = bank.questions.filter((q) => !q.unscored && q.answerLabels.length > 0 && q.options.length > 0);
  const primaryPool = scoredPool.filter((q) => !q.isSupplemental);
  const pool = primaryPool.length >= 20 ? primaryPool : scoredPool.length >= 20 ? scoredPool : bank.questions.filter((q) => q.options.length > 0);
  const presetCount = subject.examConfig?.presetCount || 10;
  const examSize = Math.min(subject.examConfig?.questionCount || 80, pool.length);

  // Seed from subject id string
  let seed = 20250901;
  for (let i = 0; i < subject.id.length; i += 1) {
    seed = (seed * 31 + subject.id.charCodeAt(i)) >>> 0;
  }
  const shuffled = shuffleWithRng(pool, seededRng(seed));
  const presets = [];

  for (let p = 0; p < presetCount; p += 1) {
    const start = (p * examSize) % shuffled.length;
    const picked = [];
    for (let k = 0; k < examSize; k += 1) {
      picked.push(shuffled[(start + k) % shuffled.length]);
    }
    presets.push({
      id: `preset-${p + 1}`,
      number: p + 1,
      title: `Đề luyện thi số ${p + 1}`,
      subtitle: `${examSize} câu trắc nghiệm tổng hợp các chương`,
      questions: picked
    });
  }
  return presets;
}

export function createRandomExam(subject, bank) {
  const scoredPool = bank.questions.filter((q) => !q.unscored && q.answerLabels.length > 0 && q.options.length > 0);
  const pool = scoredPool.length >= 10 ? scoredPool : bank.questions.filter((q) => q.options.length > 0);
  const examSize = Math.min(subject.examConfig?.questionCount || 80, pool.length);
  const picked = shuffleWithRng(pool, Math.random).slice(0, examSize);
  return {
    id: `random-${Date.now()}`,
    kind: "random",
    title: `Đề ngẫu nhiên ${examSize} câu`,
    kicker: subject.examConfig?.kicker || `${subject.name.toUpperCase()} • ĐỀ NGẪU NHIÊN`,
    questions: picked
  };
}

export function renderExamCenter({
  subject,
  bank,
  yearExams,
  activeTab,
  onSwitchTab,
  onStartPreset,
  onStartRandom,
  onStartYearExam
}) {
  const presets = buildPresetExams(subject, bank);
  const presetStore = getPresetStore(subject.id);
  const yearStore = getYearExamStore(subject.id);
  const examSize = Math.min(subject.examConfig?.questionCount || 80, bank.questions.length);

  document.getElementById("examCenterKicker").textContent =
    subject.examConfig?.kicker || "THI KẾT THÚC HỌC PHẦN";
  document.getElementById("examCenterTitle").textContent =
    `${presets.length} đề ${subject.name} đã tạo sẵn`;
  document.getElementById("examCenterDesc").textContent =
    `Mỗi đề gồm ${examSize} câu riêng biệt. Chọn đề để bắt đầu, tiếp tục tiến độ đang làm hoặc tạo đề ngẫu nhiên mới.`;

  const newRandomBtn = document.getElementById("newRandomExamBtn");
  newRandomBtn.textContent = `Tạo đề ngẫu nhiên ${examSize} câu`;
  newRandomBtn.onclick = () => onStartRandom();

  const yearTabBtn = document.getElementById("examYearTabBtn");
  if (yearExams && yearExams.length) {
    yearTabBtn.hidden = false;
    yearTabBtn.textContent = `Đề thi các năm (${yearExams.length} đề)`;
  } else {
    yearTabBtn.hidden = true;
  }

  const effectiveTab = activeTab === "years" && yearExams?.length ? "years" : "presets";
  document.querySelectorAll("#examCenterTabs button").forEach((b) => {
    b.classList.toggle("active", b.dataset.examTab === effectiveTab);
    b.onclick = () => onSwitchTab(b.dataset.examTab);
  });

  const presetsGrid = document.getElementById("presetExams");
  const yearsGrid = document.getElementById("yearExamsGrid");
  presetsGrid.hidden = effectiveTab !== "presets";
  yearsGrid.hidden = effectiveTab !== "years";

  // Render 10 preset cards
  presetsGrid.innerHTML = "";
  for (const preset of presets) {
    const saved = presetStore[preset.id];
    const answeredCount = saved && saved.answers ? Object.keys(saved.answers).length : 0;
    const isCompleted = Boolean(saved?.submitted);

    const card = document.createElement("div");
    card.className = `preset-card ${isCompleted ? "completed" : ""}`;
    const badgeText = isCompleted
      ? `${saved.score10}/10 điểm`
      : answeredCount > 0
        ? `Đang làm ${answeredCount}/${preset.questions.length}`
        : `${preset.questions.length} câu`;

    card.innerHTML = `
      <div>
        <div class="preset-card-top">
          <span>ĐỀ SỐ ${String(preset.number).padStart(2, "0")}</span>
          <b>${escapeHtml(badgeText)}</b>
        </div>
        <h3>${escapeHtml(preset.title)}</h3>
        <p>${escapeHtml(preset.subtitle)}</p>
      </div>
      <div class="preset-card-actions">
        <button type="button" class="primary">${
          isCompleted ? "Xem / Làm lại" : answeredCount > 0 ? "Tiếp tục làm" : "Bắt đầu làm đề"
        }</button>
      </div>
    `;
    card.querySelector("button").addEventListener("click", () => onStartPreset(preset));
    presetsGrid.appendChild(card);
  }

  // Render year exams cards
  yearsGrid.innerHTML = "";
  for (const ex of yearExams || []) {
    const saved = yearStore[String(ex.id)];
    const answeredCount = saved && saved.answers ? Object.keys(saved.answers).length : 0;
    const isCompleted = Boolean(saved?.submitted);

    const card = document.createElement("div");
    card.className = `preset-card ${isCompleted ? "completed" : ""}`;
    const badgeText = isCompleted
      ? `${saved.score10}/10 điểm`
      : answeredCount > 0
        ? `Đang làm ${answeredCount}/${ex.questions.length}`
        : `${ex.questions.length} câu`;

    card.innerHTML = `
      <div>
        <div class="preset-card-top">
          <span>${ex.year ? `NĂM ${ex.year}` : `ĐỀ ${ex.code}`}</span>
          <b>${escapeHtml(badgeText)}</b>
        </div>
        <h3>${escapeHtml(ex.title)}</h3>
        <p>Đề thi chính thức · ${ex.questions.length} câu hỏi có đáp án & giải thích</p>
      </div>
      <div class="preset-card-actions">
        <button type="button" class="primary">${
          isCompleted ? "Xem / Làm lại" : answeredCount > 0 ? "Tiếp tục làm" : "Mở đề thi"
        }</button>
      </div>
    `;
    card.querySelector("button").addEventListener("click", () => onStartYearExam(ex));
    yearsGrid.appendChild(card);
  }
}

// ============ FULLSCREEN EXAM SESSION CONTROLLER ============
export function createExamController({ onClose, onZoomImage, onShowToast }) {
  let session = null;
  let currentIdx = 0;
  let displayMode = getPreference("examMode", "single");
  let feedbackMode = getPreference("examFeedback", "exam");
  let reviewWrongOnly = false;
  let timerId = null;
  let remainingSeconds = 0;
  let focusLock = null;
  const pendingMulti = new Map();

  const overlay = document.getElementById("examOverlay");
  const bodyEl = document.getElementById("examBody");
  const resultsEl = document.getElementById("examResults");
  const timerEl = document.getElementById("examTimer");
  const confirmModal = document.getElementById("examConfirmModal");
  const focusGuardEl = document.getElementById("focusGuard");
  const focusGuardMsgEl = document.getElementById("focusGuardMessage");
  const focusResumeBtn = document.getElementById("focusResumeBtn");
  const focusViolationBadge = document.getElementById("focusViolationBadge");
  const focusConfirmEl = document.getElementById("focusConfirm");
  const focusConfirmTitleEl = document.getElementById("focusConfirmTitle");
  const focusConfirmMsgEl = document.getElementById("focusConfirmMessage");
  const focusConfirmCancelBtn = document.getElementById("focusConfirmCancelBtn");
  const focusConfirmOkBtn = document.getElementById("focusConfirmOkBtn");

  function stopTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function updateTimerDisplay() {
    if (!timerEl) return;
    if (!session || session.submitted || session.kind === "focus") {
      timerEl.hidden = true;
      return;
    }
    timerEl.hidden = false;
    const mins = Math.floor(Math.max(0, remainingSeconds) / 60);
    const secs = Math.max(0, remainingSeconds) % 60;
    timerEl.textContent = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    timerEl.dataset.warning = remainingSeconds <= 300 ? "true" : "false";
  }

  function startTimer(totalQuestions) {
    stopTimer();
    remainingSeconds = Math.max(10, Math.round(totalQuestions * 0.75)) * 60;
    updateTimerDisplay();
    timerId = setInterval(() => {
      if (!session || session.submitted) {
        stopTimer();
        return;
      }
      remainingSeconds -= 1;
      updateTimerDisplay();
      if (remainingSeconds <= 0) {
        stopTimer();
        onShowToast("Hết thời gian làm bài!");
        confirmSubmitExam();
      }
    }, 1000);
  }

  function getEffectiveFeedbackMode() {
    return session?.kind === "focus" ? session.focusFeedback : feedbackMode;
  }

  function updateViolationBadge() {
    if (!focusViolationBadge) return;
    if (session && session.kind === "focus") {
      focusViolationBadge.hidden = false;
      focusViolationBadge.textContent = `Rời bài: ${session.violations}/${MAX_FOCUS_LEAVES}`;
      focusViolationBadge.classList.toggle("danger", session.violations >= MAX_FOCUS_LEAVES);
    } else {
      focusViolationBadge.hidden = true;
    }
  }

  function teardownFocusLock() {
    if (focusLock) {
      focusLock.destroy();
      focusLock = null;
    }
    if (focusGuardEl) focusGuardEl.hidden = true;
    if (focusConfirmEl) focusConfirmEl.hidden = true;
    document.body.classList.remove("focus-active");
  }

  function askInPageConfirm({ title, message, okText = "Xác nhận", cancelText = "Hủy" }) {
    return new Promise((resolve) => {
      if (!focusConfirmEl) {
        resolve(window.confirm(message));
        return;
      }
      focusConfirmTitleEl.textContent = title;
      focusConfirmMsgEl.textContent = message;
      focusConfirmOkBtn.textContent = okText;
      focusConfirmCancelBtn.textContent = cancelText;
      focusConfirmEl.hidden = false;

      const finish = (result) => {
        focusConfirmEl.hidden = true;
        focusConfirmOkBtn.onclick = null;
        focusConfirmCancelBtn.onclick = null;
        resolve(result);
      };
      focusConfirmOkBtn.onclick = () => finish(true);
      focusConfirmCancelBtn.onclick = () => finish(false);
    });
  }

  function handleFocusViolation(reason) {
    if (!session || session.kind !== "focus" || session.submitted) return;
    session.violations += 1;
    updateViolationBadge();

    if (session.violations > MAX_FOCUS_LEAVES) {
      session.autoSubmitted = true;
      onShowToast(`Đã rời bài quá ${MAX_FOCUS_LEAVES} lần — bài làm được tự động nộp!`);
      submitExam({ force: true });
      return;
    }

    const reasonText =
      reason === "fullscreen"
        ? "Bạn vừa thoát khỏi chế độ toàn màn hình."
        : "Bạn vừa chuyển tab hoặc rời khỏi cửa sổ làm bài.";
    const warnText =
      session.violations === MAX_FOCUS_LEAVES
        ? `Đây là lần rời bài ${session.violations}/${MAX_FOCUS_LEAVES}. Lần tiếp theo bài sẽ tự động nộp ngay lập tức!`
        : `Lần rời bài ${session.violations}/${MAX_FOCUS_LEAVES}. Vượt quá ${MAX_FOCUS_LEAVES} lần bài sẽ tự động nộp.`;
    focusGuardMsgEl.textContent = `${reasonText} ${warnText}`;
    focusGuardEl.hidden = false;
  }

  function handleOverlayKeyDown(e) {
    if (!session || overlay.hidden || session.submitted) return;
    if (focusGuardEl && !focusGuardEl.hidden) return;
    if (focusConfirmEl && !focusConfirmEl.hidden) return;
    if (confirmModal && !confirmModal.hidden) return;
    const lightbox = document.getElementById("imageLightbox");
    if (lightbox && !lightbox.hidden) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
    if (displayMode !== "single") return;

    if (e.key === "ArrowLeft") {
      e.preventDefault();
      document.getElementById("examPrevBtn")?.click();
      return;
    }
    if (e.key === "ArrowRight") {
      e.preventDefault();
      document.getElementById("examNextBtn")?.click();
      return;
    }
    if (e.key === "Enter") {
      const multiBar = document.getElementById("examMultiSubmitBar");
      const multiBtn = document.getElementById("examMultiSubmitBtn");
      if (multiBar && !multiBar.hidden && multiBtn && !multiBtn.disabled) {
        e.preventDefault();
        multiBtn.click();
      }
      return;
    }

    const k = (e.key || "").toUpperCase();
    const q = session.questions[currentIdx];
    if (!q || !q.options?.length) return;

    let optIdx = -1;
    if (k >= "1" && k <= "5") {
      optIdx = Number(k) - 1;
    } else if (k >= "A" && k <= "E") {
      optIdx = q.options.findIndex((o) => String(o.key).toUpperCase() === k);
      if (optIdx === -1) optIdx = k.charCodeAt(0) - 65;
    }

    if (optIdx >= 0 && optIdx < q.options.length) {
      const btns = document.querySelectorAll("#examOptions .option");
      if (btns[optIdx]) {
        e.preventDefault();
        btns[optIdx].click();
      }
    }
  }

  function persist() {
    if (!session) return;
    const payload = {
      answers: session.answers,
      submitted: session.submitted,
      score10: session.score10 ?? null,
      correctCount: session.correctCount ?? 0,
      totalScored: session.totalScored ?? session.questions.length
    };
    if (session.kind === "preset") {
      savePresetExamState(session.subjectId, session.id, payload);
    } else if (session.kind === "year") {
      saveYearExamState(session.subjectId, session.id, payload);
    }
  }

  function open(config) {
    // config: { kind: 'preset'|'year'|'random'|'focus', subjectId, id, title, kicker, questions, savedState, focus }
    teardownFocusLock();
    const saved = config.savedState || null;
    session = {
      kind: config.kind,
      subjectId: config.subjectId,
      id: config.id,
      title: config.title,
      kicker: config.kicker,
      questions: config.questions,
      answers: saved?.answers ? { ...saved.answers } : {},
      submitted: Boolean(saved?.submitted),
      score10: saved?.score10 ?? null,
      correctCount: saved?.correctCount ?? 0,
      totalScored: saved?.totalScored ?? config.questions.length,
      reviewing: false,
      focusFeedback: config.focus?.feedback || "exam",
      focusMeta: config.focus || null,
      violations: 0,
      autoSubmitted: false
    };
    currentIdx = 0;
    reviewWrongOnly = false;
    pendingMulti.clear();

    overlay.hidden = false;
    document.body.style.overflow = "hidden";
    bindStaticControls();
    document.removeEventListener("keydown", handleOverlayKeyDown);
    document.addEventListener("keydown", handleOverlayKeyDown);

    if (session.kind === "focus") {
      document.body.classList.add("focus-active");
      updateViolationBadge();
      focusLock = createFocusLock({ onViolation: handleFocusViolation });
      focusLock.enter();
      if (focusResumeBtn) {
        focusResumeBtn.onclick = async () => {
          focusGuardEl.hidden = true;
          if (focusLock) await focusLock.enter();
        };
      }
    } else {
      updateViolationBadge();
    }

    if (session.submitted || session.kind === "focus") {
      stopTimer();
      updateTimerDisplay();
      if (session.submitted) {
        renderResults();
      } else {
        renderSession();
      }
    } else {
      startTimer(session.questions.length);
      renderSession();
    }
  }

  function close() {
    stopTimer();
    if (confirmModal) confirmModal.hidden = true;
    teardownFocusLock();
    document.removeEventListener("keydown", handleOverlayKeyDown);
    overlay.hidden = true;
    document.body.style.overflow = "";
    session = null;
    updateViolationBadge();
    onClose();
  }

  function bindStaticControls() {
    document.getElementById("closeExamBtn").onclick = () => close();

    document.querySelectorAll("#examFeedbackMode button").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.feedback === feedbackMode);
      btn.onclick = () => {
        feedbackMode = btn.dataset.feedback;
        setPreference("examFeedback", feedbackMode);
        document.querySelectorAll("#examFeedbackMode button").forEach((b) =>
          b.classList.toggle("active", b.dataset.feedback === feedbackMode)
        );
        if (session && !session.submitted) renderSession();
      };
    });

    document.querySelectorAll("#examMode button").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.mode === displayMode);
      btn.onclick = () => {
        displayMode = btn.dataset.mode;
        setPreference("examMode", displayMode);
        document.querySelectorAll("#examMode button").forEach((b) =>
          b.classList.toggle("active", b.dataset.mode === displayMode)
        );
        if (session && !session.submitted) renderSession();
      };
    });

    document.getElementById("submitExamBtn").onclick = () => submitExam();

    const cancelConfirm = document.getElementById("examConfirmCancelBtn");
    const okConfirm = document.getElementById("examConfirmOkBtn");
    if (cancelConfirm) {
      cancelConfirm.onclick = () => {
        if (confirmModal) confirmModal.hidden = true;
      };
    }
    if (okConfirm) {
      okConfirm.onclick = () => {
        if (confirmModal) confirmModal.hidden = true;
        confirmSubmitExam();
      };
    }
    if (confirmModal) {
      confirmModal.onclick = (e) => {
        if (e.target === confirmModal) confirmModal.hidden = true;
      };
    }
  }

  function setAnswer(question, selectedKeys) {
    if (!session || session.submitted) return;
    const correct = isSelectionCorrect(question, selectedKeys);
    session.answers[String(question.id)] = {
      selected: selectedKeys,
      correct
    };
    if (session.kind === "focus") {
      setQuestionAnswer(session.subjectId, question.id, {
        selected: selectedKeys,
        correct,
        answeredAt: Date.now()
      });
    }
    persist();
    renderSession();
  }

  function renderSession() {
    if (!session) return;
    bodyEl.hidden = false;
    resultsEl.hidden = true;

    const total = session.questions.length;
    const answered = Object.keys(session.answers).length;
    const pct = total ? Math.round((answered / total) * 100) : 0;

    document.getElementById("examKicker").textContent = session.kicker;
    document.getElementById("examTitle").textContent = session.title;
    document.getElementById("examAnswered").textContent = `${answered}/${total} đã trả lời`;
    document.getElementById("examProgressPct").textContent = `${pct}%`;
    document.getElementById("examProgressBar").style.width = `${pct}%`;

    // Left exam number grid
    const grid = document.getElementById("examGrid");
    grid.innerHTML = "";
    const frag = document.createDocumentFragment();
    session.questions.forEach((q, idx) => {
      const rec = session.answers[String(q.id)];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "grid-btn";
      btn.textContent = String(idx + 1);

      if (rec) {
        if (getEffectiveFeedbackMode() === "study" && !q.unscored && q.answerLabels.length) {
          btn.classList.add(rec.correct ? "done" : "wrong");
        } else {
          btn.classList.add("answered");
        }
      }
      if (idx === currentIdx) btn.classList.add("current");

      btn.addEventListener("click", () => {
        currentIdx = idx;
        if (displayMode === "continuous") {
          renderGridActiveState();
          const el = document.getElementById(`exam-cont-q-${idx}`);
          if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
        } else {
          renderSession();
        }
      });
      frag.appendChild(btn);
    });
    grid.appendChild(frag);

    const singlePane = document.getElementById("examSinglePane");
    const contPane = document.getElementById("examContinuousPane");

    if (displayMode === "continuous") {
      singlePane.hidden = true;
      contPane.hidden = false;
      renderExamContinuous(contPane);
      return;
    }

    singlePane.hidden = false;
    contPane.hidden = true;

    const q = session.questions[currentIdx];
    const rec = session.answers[String(q.id)] || null;
    const pendingSet = pendingMulti.get(String(q.id)) || new Set(rec?.selected || []);

    document.getElementById("examQuestionNumber").textContent = `Câu ${currentIdx + 1} / ${total}`;
    document.getElementById("examQuestionChapter").textContent = q.chapterName || "";
    document.getElementById("examQuestionText").textContent = q.question;

    const imgBox = document.getElementById("examQuestionImages");
    imgBox.innerHTML = "";
    if (q.images.length) {
      imgBox.hidden = false;
      for (const src of q.images) {
        const img = document.createElement("img");
        img.src = src;
        img.alt = "Hình minh họa câu hỏi";
        if (typeof src === "string" && src.includes("/tacn/images/")) {
          img.classList.add("reading-passage-img");
        }
        img.addEventListener("click", () => onZoomImage(src));
        imgBox.appendChild(img);
      }
    } else {
      imgBox.hidden = true;
    }

    const optsEl = document.getElementById("examOptions");
    const multiBar = document.getElementById("examMultiSubmitBar");
    const multiBtn = document.getElementById("examMultiSubmitBtn");
    optsEl.innerHTML = "";

    for (const opt of q.options) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "option";
      const isSelected = rec ? rec.selected.includes(opt.key) : pendingSet.has(opt.key);

      if (rec && getEffectiveFeedbackMode() === "study" && !q.unscored && q.answerLabels.length) {
        if (q.answerLabels.includes(opt.key)) btn.classList.add("correct");
        else if (isSelected) btn.classList.add("wrong");
      } else if (isSelected) {
        btn.classList.add("selected");
      }

      btn.innerHTML = `
        <span class="option-key">${escapeHtml(opt.key)}</span>
        <span class="option-text">${escapeHtml(opt.text)}</span>
      `;
      btn.addEventListener("click", () => {
        if (q.multiSelect) {
          if (pendingSet.has(opt.key)) pendingSet.delete(opt.key);
          else pendingSet.add(opt.key);
          pendingMulti.set(String(q.id), pendingSet);
          btn.classList.toggle("selected", pendingSet.has(opt.key));
          multiBtn.disabled = pendingSet.size === 0;
        } else {
          setAnswer(q, [opt.key]);
        }
      });
      optsEl.appendChild(btn);
    }

    if (q.multiSelect) {
      multiBar.hidden = false;
      multiBtn.disabled = pendingSet.size === 0;
      multiBtn.onclick = () => {
        const arr = Array.from(pendingSet).sort();
        if (arr.length) setAnswer(q, arr);
      };
    } else {
      multiBar.hidden = true;
    }

    // Study-mode instant explanation inside exam
    const expEl = document.getElementById("examExplanation");
    if (rec && getEffectiveFeedbackMode() === "study") {
      const isReview = q.unscored || !q.answerLabels.length;
      const cls = isReview ? "review" : rec.correct ? "correct" : "wrong";
      expEl.hidden = false;
      expEl.className = `explanation ${cls}`;
      expEl.innerHTML = `
        <div class="explanation-top">
          <div class="answer-banner">${escapeHtml(
            isReview
              ? "Câu không tính điểm / cần rà soát"
              : rec.correct
                ? "Chính xác!"
                : `Chưa đúng — Đáp án đúng: ${q.answerLabels.join(", ")}`
          )}</div>
        </div>
        <div class="explanation-body">${escapeHtml(q.explanation || "Chưa có lời giải chi tiết.")}</div>
      `;
    } else {
      expEl.hidden = true;
    }

    const prevBtn = document.getElementById("examPrevBtn");
    const nextBtn = document.getElementById("examNextBtn");
    prevBtn.disabled = currentIdx <= 0;
    nextBtn.disabled = currentIdx >= total - 1;
    prevBtn.onclick = () => {
      if (currentIdx > 0) {
        currentIdx -= 1;
        renderSession();
      }
    };
    nextBtn.onclick = () => {
      if (currentIdx < total - 1) {
        currentIdx += 1;
        renderSession();
      }
    };
  }

  function renderGridActiveState() {
    document.querySelectorAll("#examGrid .grid-btn").forEach((b, i) => {
      b.classList.toggle("current", i === currentIdx);
    });
  }

  function renderExamContinuous(container) {
    container.innerHTML = "";
    const frag = document.createDocumentFragment();
    session.questions.forEach((q, idx) => {
      const rec = session.answers[String(q.id)] || null;
      const card = document.createElement("div");
      card.className = "continuous-item";
      card.id = `exam-cont-q-${idx}`;
      card.innerHTML = `
        <div class="question-meta">
          <div class="meta-pills">
            <span class="pill">Câu ${idx + 1}</span>
            <span>${escapeHtml(q.chapterName || "")}</span>
          </div>
        </div>
        <h3 class="continuous-q-title">${escapeHtml(q.question)}</h3>
      `;

      if (q.images.length) {
        const imgBox = document.createElement("div");
        imgBox.className = "question-images";
        for (const src of q.images) {
          const img = document.createElement("img");
          img.src = src;
          img.alt = "Hình minh họa câu hỏi";
          img.loading = "lazy";
          if (typeof src === "string" && src.includes("/tacn/images/")) {
            img.classList.add("reading-passage-img");
          }
          img.addEventListener("click", () => onZoomImage(src));
          imgBox.appendChild(img);
        }
        card.appendChild(imgBox);
      }

      const optsEl = document.createElement("div");
      optsEl.className = "options";
      const pendingSet = pendingMulti.get(String(q.id)) || new Set(rec?.selected || []);

      for (const opt of q.options) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "option";
        const isSelected = rec ? rec.selected.includes(opt.key) : pendingSet.has(opt.key);
        if (rec && getEffectiveFeedbackMode() === "study" && !q.unscored && q.answerLabels.length) {
          if (q.answerLabels.includes(opt.key)) btn.classList.add("correct");
          else if (isSelected) btn.classList.add("wrong");
        } else if (isSelected) {
          btn.classList.add("selected");
        }
        btn.innerHTML = `
          <span class="option-key">${escapeHtml(opt.key)}</span>
          <span class="option-text">${escapeHtml(opt.text)}</span>
        `;
        btn.addEventListener("click", () => {
          currentIdx = idx;
          if (q.multiSelect) {
            if (pendingSet.has(opt.key)) pendingSet.delete(opt.key);
            else pendingSet.add(opt.key);
            pendingMulti.set(String(q.id), pendingSet);
            setAnswer(q, Array.from(pendingSet).sort());
          } else {
            setAnswer(q, [opt.key]);
          }
        });
        optsEl.appendChild(btn);
      }
      card.appendChild(optsEl);

      if (rec && getEffectiveFeedbackMode() === "study") {
        const isReview = q.unscored || !q.answerLabels.length;
        const cls = isReview ? "review" : rec.correct ? "correct" : "wrong";
        const expEl = document.createElement("div");
        expEl.className = `explanation ${cls}`;
        expEl.innerHTML = `
          <div class="answer-banner">${escapeHtml(
            isReview
              ? "Câu không tính điểm / cần rà soát"
              : rec.correct
                ? "Chính xác!"
                : `Chưa đúng — Đáp án đúng: ${q.answerLabels.join(", ")}`
          )}</div>
          <div class="explanation-body">${escapeHtml(q.explanation || "Chưa có lời giải.")}</div>
        `;
        card.appendChild(expEl);
      }

      frag.appendChild(card);
    });
    container.appendChild(frag);
  }

  async function submitExam(opts = {}) {
    if (!session || session.submitted) return;
    const { force = false } = opts;
    const total = session.questions.length;
    const answered = Object.keys(session.answers).length;
    if (!force) {
      if (session.kind === "focus") {
        if (answered < total) {
          const msg = `Bạn mới trả lời ${answered}/${total} câu. Bạn có chắc muốn nộp bài ngay bây giờ không?`;
          const ok = await askInPageConfirm({
            title: "Xác nhận nộp bài",
            message: msg,
            okText: "Nộp bài ngay",
            cancelText: "Tiếp tục làm"
          });
          if (!ok || !session || session.submitted) return;
        }
      } else if (confirmModal) {
        const desc = document.getElementById("examConfirmDesc");
        if (desc) {
          desc.textContent =
            answered < total
              ? `Bạn mới trả lời ${answered}/${total} câu (còn ${total - answered} câu chưa làm). Bạn có chắc chắn muốn nộp bài?`
              : `Bạn đã hoàn thành toàn bộ ${total}/${total} câu. Nộp bài để xem điểm và lời giải chi tiết?`;
        }
        confirmModal.hidden = false;
        return;
      }
    }
    confirmSubmitExam();
  }

  function confirmSubmitExam() {
    if (!session) return;
    stopTimer();
    const total = session.questions.length;

    let correctCount = 0;
    let totalScored = 0;
    for (const q of session.questions) {
      if (q.unscored || !q.answerLabels.length) continue;
      totalScored += 1;
      const rec = session.answers[String(q.id)];
      if (rec && isSelectionCorrect(q, rec.selected)) {
        correctCount += 1;
      }
    }

    session.submitted = true;
    session.correctCount = correctCount;
    session.totalScored = totalScored || total;
    session.score10 = totalScored ? ((correctCount / totalScored) * 10).toFixed(2) : "0.00";
    if (session.kind === "focus") {
      teardownFocusLock();
    }
    persist();
    updateTimerDisplay();
    onShowToast(`Đã nộp bài: ${session.score10}/10 điểm`);
    renderResults();
  }

  function renderResults() {
    if (!session) return;
    bodyEl.hidden = true;
    resultsEl.hidden = false;

    const total = session.questions.length;
    let correct = 0;
    let wrong = 0;
    let unanswered = 0;
    const byChapter = new Map();

    for (const q of session.questions) {
      const rec = session.answers[String(q.id)];
      const chName = q.chapterName || `Chương ${q.chapter}`;
      if (!byChapter.has(chName)) {
        byChapter.set(chName, { total: 0, correct: 0 });
      }
      const stat = byChapter.get(chName);
      stat.total += 1;

      if (!rec) {
        unanswered += 1;
      } else if (q.unscored || !q.answerLabels.length) {
        // unscored
      } else if (isSelectionCorrect(q, rec.selected)) {
        correct += 1;
        stat.correct += 1;
      } else {
        wrong += 1;
      }
    }

    const score10 = session.score10 ?? (total ? ((correct / total) * 10).toFixed(2) : "0.00");

    if (session.reviewing) {
      renderReviewScreen(score10);
      return;
    }

    const breakdownRows = Array.from(byChapter.entries())
      .map(([name, st]) => {
        const pct = st.total ? Math.round((st.correct / st.total) * 100) : 0;
        return `
          <div class="breakdown-row">
            <span>${escapeHtml(name)}</span>
            <strong>${st.correct}/${st.total} đúng (${pct}%)</strong>
          </div>
        `;
      })
      .join("");

    const isFocus = session.kind === "focus";
    const resultKicker = isFocus
      ? session.autoSubmitted
        ? "KẾT QUẢ TẬP TRUNG • TỰ ĐỘNG NỘP DO RỜI BÀI"
        : "KẾT QUẢ CHẾ ĐỘ TẬP TRUNG"
      : "KẾT QUẢ BÀI THI";

    const violationMetricHtml = isFocus
      ? `
          <div class="metric">
            <span>Số lần rời bài</span>
            <strong>${session.violations} / ${MAX_FOCUS_LEAVES}</strong>
            <small>${
              session.autoSubmitted
                ? "Tự động nộp ở lần thứ 3"
                : session.violations === 0
                  ? "Tập trung hoàn toàn"
                  : "Đã ghi nhận vi phạm"
            }</small>
          </div>
        `
      : "";

    resultsEl.innerHTML = `
      <div class="result-summary-card">
        <span class="exam-kicker">${escapeHtml(resultKicker)}</span>
        <h2>${escapeHtml(session.title)}</h2>
        <div class="result-score-grid">
          <div class="metric primary-metric">
            <span>Điểm hệ 10</span>
            <strong>${escapeHtml(String(score10))}</strong>
            <small>Thang điểm 10</small>
          </div>
          <div class="metric">
            <span>Trả lời đúng</span>
            <strong>${correct}</strong>
            <small>Trên ${session.totalScored || total} câu tính điểm</small>
          </div>
          <div class="metric">
            <span>Trả lời sai</span>
            <strong>${wrong}</strong>
            <small>Cần xem lại lời giải</small>
          </div>
          <div class="metric">
            <span>Chưa làm</span>
            <strong>${unanswered}</strong>
            <small>Tổng ${total} câu</small>
          </div>
          ${violationMetricHtml}
        </div>
        <div class="result-actions">
          <button type="button" class="primary" id="reviewExamBtn">Xem lại bài làm & giải thích</button>
          <button type="button" class="secondary" id="resetExamBtn">${
            isFocus ? "Tập trung lại phiên mới" : "Làm lại đề này"
          }</button>
          <button type="button" class="ghost" id="finishExamBtn">${
            isFocus ? "Quay lại chương học" : "Quay lại danh sách đề"
          }</button>
        </div>
        ${
          byChapter.size > 1
            ? `<div class="chapter-breakdown"><h3>Phân tích theo chương</h3>${breakdownRows}</div>`
            : ""
        }
      </div>
    `;

    document.getElementById("reviewExamBtn").onclick = () => {
      session.reviewing = true;
      renderReviewScreen(score10);
    };
    document.getElementById("resetExamBtn").onclick = () => {
      if (isFocus && typeof session.focusMeta?.onRetry === "function") {
        session.focusMeta.onRetry();
      } else {
        resetCurrentExam();
      }
    };
    document.getElementById("finishExamBtn").onclick = () => close();
  }

  function renderReviewScreen(score10) {
    const items = session.questions
      .map((q, idx) => {
        const rec = session.answers[String(q.id)];
        const isCorrect = rec && isSelectionCorrect(q, rec.selected);
        return { q, idx, rec, isCorrect };
      })
      .filter((item) => (!reviewWrongOnly ? true : !item.isCorrect));

    const cardsHtml = items
      .map(({ q, idx, rec, isCorrect }) => {
        const userAns = rec ? rec.selected.join(", ") : "Chưa trả lời";
        const expected = q.answerLabels.length ? q.answerLabels.join(", ") : "Không có đáp án chuẩn";
        const statusCls = q.unscored ? "review" : isCorrect ? "correct" : "wrong";
        const optsHtml = q.options
          .map((opt) => {
            const wasSel = rec && rec.selected.includes(opt.key);
            const isExp = q.answerLabels.includes(opt.key);
            const cls = isExp ? "correct" : wasSel ? "wrong" : "";
            return `
              <div class="option ${cls}" style="cursor:default">
                <span class="option-key">${escapeHtml(opt.key)}</span>
                <span class="option-text">${escapeHtml(opt.text)}</span>
              </div>
            `;
          })
          .join("");

        return `
          <div class="continuous-item">
            <div class="question-meta">
              <div class="meta-pills">
                <span class="pill">Câu ${idx + 1}</span>
                <span>${escapeHtml(q.chapterName || "")}</span>
              </div>
              <span class="pill ${statusCls === "wrong" ? "review-pill" : ""}">${
                q.unscored ? "Không tính điểm" : isCorrect ? "Đúng" : "Sai / Chưa làm"
              }</span>
            </div>
            <h3 class="continuous-q-title">${escapeHtml(q.question)}</h3>
            ${
              q.images.length
                ? `<div class="question-images">${q.images
                    .map((s) => `<img src="${escapeHtml(s)}" alt="Hình minh họa">`)
                    .join("")}</div>`
                : ""
            }
            <div class="options">${optsHtml}</div>
            <div class="explanation ${statusCls}">
              <div class="answer-banner">Bạn chọn: ${escapeHtml(userAns)} · Đáp án đúng: ${escapeHtml(expected)}</div>
              <div class="explanation-body">${escapeHtml(q.explanation || "Chưa có lời giải.")}</div>
            </div>
          </div>
        `;
      })
      .join("");

    resultsEl.innerHTML = `
      <div class="result-summary-card">
        <div class="exam-center-head">
          <div>
            <span class="exam-kicker">XEM LẠI BÀI LÀM • ${escapeHtml(String(score10))}/10 ĐIỂM</span>
            <h2>${escapeHtml(session.title)}</h2>
          </div>
          <div class="result-actions" style="margin-top:0">
            <button type="button" class="secondary" id="toggleWrongOnlyBtn">${
              reviewWrongOnly ? "Hiện tất cả câu" : "Chỉ xem câu sai / chưa làm"
            }</button>
            <button type="button" class="ghost" id="backToSummaryBtn">Về bảng điểm</button>
          </div>
        </div>
        <div class="continuous-list">
          ${cardsHtml || `<div class="empty-state"><h3>Tuyệt vời! Bạn không làm sai câu nào.</h3></div>`}
        </div>
      </div>
    `;

    resultsEl.querySelectorAll(".question-images img").forEach((img) => {
      img.addEventListener("click", () => onZoomImage(img.src));
    });
    document.getElementById("toggleWrongOnlyBtn").onclick = () => {
      reviewWrongOnly = !reviewWrongOnly;
      renderReviewScreen(score10);
    };
    document.getElementById("backToSummaryBtn").onclick = () => {
      session.reviewing = false;
      renderResults();
    };
  }

  function resetCurrentExam() {
    if (!session) return;
    if (!window.confirm("Bạn muốn xóa kết quả bài thi này để làm lại từ đầu?")) return;
    if (session.kind === "preset") {
      resetPresetExamState(session.subjectId, session.id);
    } else if (session.kind === "year") {
      resetYearExamState(session.subjectId, session.id);
    }
    session.answers = {};
    session.submitted = false;
    session.reviewing = false;
    session.score10 = null;
    currentIdx = 0;
    pendingMulti.clear();
    startTimer(session.questions.length);
    renderSession();
  }

  return { open, close };
}
