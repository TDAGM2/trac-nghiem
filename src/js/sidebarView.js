// Left Sidebar: Subject picker, overall progress, 80-question exam link, year exams, chapter navigation
import { escapeHtml } from "./homeView.js";
import { getSubjectAnswers, getYearExamStore } from "./state.js";

export function renderSidebarSubjects(subjects, currentSubjectId, onSelectSubject) {
  const picker = document.getElementById("subjectPicker");
  picker.innerHTML = "";

  for (const subj of subjects) {
    const isActive = subj.status === "active";
    const isCurrent = subj.id === currentSubjectId;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `subject-option ${isCurrent ? "active" : ""}`;
    btn.disabled = !isActive;
    btn.innerHTML = `
      <span class="subject-symbol">${escapeHtml(subj.code || "M")}</span>
      <span>
        <strong>${escapeHtml(subj.name)}</strong>
        <small>${escapeHtml(subj.subtitle || "Đang chuẩn bị dữ liệu")}</small>
      </span>
      <b>${isCurrent ? "Đang học" : isActive ? "Mở" : "Sắp có"}</b>
    `;
    btn.addEventListener("click", () => {
      picker.hidden = true;
      document.getElementById("subjectMenuBtn").setAttribute("aria-expanded", "false");
      if (isActive) onSelectSubject(subj.id);
    });
    picker.appendChild(btn);
  }

  const current = subjects.find((s) => s.id === currentSubjectId);
  document.getElementById("subjectCurrentShort").textContent = current ? current.code : "Q";
  document.getElementById("subjectCurrentName").textContent = current ? current.name : "Trang chủ";
}

export function renderSidebarProgress(subject, bank) {
  const labelEl = document.getElementById("progressLabel");
  const textEl = document.getElementById("overallText");
  const barEl = document.getElementById("overallBar");

  if (!subject || !bank) {
    labelEl.textContent = "Quiz";
    textEl.textContent = "Chọn môn để bắt đầu";
    barEl.style.width = "0%";
    return;
  }

  const answers = getSubjectAnswers(subject.id);
  const total = bank.questions.length;
  const done = bank.questions.filter((q) => Boolean(answers[String(q.id)])).length;
  const pct = total ? Math.round((done / total) * 100) : 0;

  labelEl.textContent = `Tiến độ ${subject.name}`;
  textEl.textContent = `${done.toLocaleString("vi-VN")} / ${total.toLocaleString("vi-VN")} câu (${pct}%)`;
  barEl.style.width = `${pct}%`;
}

export function renderSidebarChapters({
  subject,
  bank,
  yearExams,
  practiceData,
  vocabData,
  activeChapterId,
  inExamCenter,
  inExtraView,
  onSelectChapter,
  onOpenExamCenter,
  onOpenYearExam,
  onOpenExtraTool,
  onOpenFocus
}) {
  const examBtn = document.getElementById("examNavBtn");
  const extraBtn = document.getElementById("extraToolBtn");
  const focusBtn = document.getElementById("focusNavBtn");
  const resetBtn = document.getElementById("resetSubjectBtn");
  const yearMenu = document.getElementById("yearExamMenu");
  const yearList = document.getElementById("yearExamSidebarList");
  const chapterList = document.getElementById("chapterList");

  if (!subject || !bank) {
    examBtn.hidden = true;
    if (extraBtn) extraBtn.hidden = true;
    if (focusBtn) focusBtn.hidden = true;
    resetBtn.hidden = true;
    yearMenu.hidden = true;
    chapterList.innerHTML = `
      <button class="chapter-btn active" type="button">
        <span class="chapter-index">⌂</span>
        <span class="chapter-name">Thư viện môn học</span>
      </button>
    `;
    return;
  }

  // 80-question exam nav button
  const examEnabled = subject.examConfig?.enabled !== false && bank.questions.length >= 10;
  examBtn.hidden = !examEnabled;
  if (examEnabled) {
    const qCount = Math.min(subject.examConfig?.questionCount || 80, bank.questions.length);
    document.getElementById("examNavBadge").textContent = String(qCount);
    document.getElementById("examNavTitle").textContent =
      subject.examConfig?.title || "Đề thi kết thúc học phần";
    examBtn.classList.toggle("active", Boolean(inExamCenter));
    examBtn.onclick = () => onOpenExamCenter("presets");
  }

  // Focus Mode button
  if (focusBtn) {
    focusBtn.hidden = !bank.chapters.length;
    focusBtn.onclick = () => onOpenFocus?.();
  }

  // Year exams menu in sidebar
  if (Array.isArray(yearExams) && yearExams.length) {
    yearMenu.hidden = false;
    document.getElementById("yearExamMenuTitle").textContent = `${yearExams.length} đề chính thức`;
    const yearStore = getYearExamStore(subject.id);
    yearList.innerHTML = "";
    for (const ex of yearExams) {
      const saved = yearStore[String(ex.id)];
      const answeredCount = saved && saved.answers ? Object.keys(saved.answers).length : 0;
      const statusLabel = saved?.submitted
        ? `${saved.score10}/10`
        : answeredCount > 0
          ? `${answeredCount}/${ex.questions.length}`
          : `${ex.questions.length} câu`;

      const item = document.createElement("button");
      item.type = "button";
      item.className = "year-exam-item";
      item.innerHTML = `
        <span title="${escapeHtml(ex.title)}">${escapeHtml(ex.title)}</span>
        <small>${escapeHtml(statusLabel)}</small>
      `;
      item.addEventListener("click", () => onOpenYearExam(ex));
      yearList.appendChild(item);
    }
  } else {
    yearMenu.hidden = true;
  }

  // Optional subject-specific tool button (DDCB Practice Checklists / TACN Flashcards)
  if (extraBtn) {
    if (practiceData && Array.isArray(practiceData.lessons) && practiceData.lessons.length) {
      extraBtn.hidden = false;
      document.getElementById("extraToolBadge").textContent = "TH";
      document.getElementById("extraToolKicker").textContent = "THỰC HÀNH ĐIỀU DƯỠNG";
      document.getElementById("extraToolTitle").textContent =
        `Checklist thực hành (${practiceData.checklistCount || practiceData.lessons.length})`;
      extraBtn.classList.toggle("active", inExtraView === "practice");
      extraBtn.onclick = () => onOpenExtraTool?.("practice");
    } else if (vocabData && Array.isArray(vocabData.units) && vocabData.units.length) {
      const totalWords = vocabData.units.reduce((s, u) => s + (u.cards || []).length, 0);
      extraBtn.hidden = false;
      document.getElementById("extraToolBadge").textContent = "FC";
      document.getElementById("extraToolKicker").textContent = "HỌC TỪ VỰNG + PHÁT ÂM";
      document.getElementById("extraToolTitle").textContent =
        `Flashcards (${totalWords.toLocaleString("vi-VN")} từ)`;
      extraBtn.classList.toggle("active", inExtraView === "vocab");
      extraBtn.onclick = () => onOpenExtraTool?.("vocab");
    } else {
      extraBtn.hidden = true;
    }
  }

  resetBtn.hidden = false;

  // Render chapters grouped by bank/group
  const answers = getSubjectAnswers(subject.id);
  const chapterMap = new Map(bank.chapters.map((ch) => [String(ch.id), ch]));
  chapterList.innerHTML = "";

  const groups = bank.groups && bank.groups.length
    ? bank.groups
    : [{ id: "all", name: "Danh sách chương", chapterIds: bank.chapters.map((c) => c.id) }];

  for (const group of groups) {
    const groupChapters = (group.chapterIds || [])
      .map((cid) => chapterMap.get(String(cid)))
      .filter(Boolean);
    if (!groupChapters.length) continue;

    if (groups.length > 1 || group.name) {
      const heading = document.createElement("div");
      heading.className = "chapter-group-title";
      const groupQCount = groupChapters.reduce((sum, ch) => sum + (ch.count || 0), 0);
      heading.innerHTML = `
        <span>${escapeHtml(group.name)}</span>
        <span>${groupChapters.length} chương · ${groupQCount}</span>
      `;
      chapterList.appendChild(heading);
    }

    groupChapters.forEach((ch, idx) => {
      const chQuestions = bank.questions.filter((q) => String(q.chapter) === String(ch.id));
      const done = chQuestions.filter((q) => Boolean(answers[String(q.id)])).length;
      const total = chQuestions.length;
      const isSelected = !inExamCenter && !inExtraView && String(ch.id) === String(activeChapterId);
      const isDone = total > 0 && done === total;
      const displayNum = ch.sourceChapter || idx + 1;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `chapter-btn ${isSelected ? "active" : ""} ${isDone ? "completed" : ""}`;
      btn.innerHTML = `
        <span class="chapter-index">${escapeHtml(String(displayNum))}</span>
        <span class="chapter-name">${escapeHtml(ch.name)}</span>
        <span class="chapter-stat">${done}/${total}</span>
      `;
      btn.addEventListener("click", () => onSelectChapter(ch.id));
      chapterList.appendChild(btn);
    });
  }
}
