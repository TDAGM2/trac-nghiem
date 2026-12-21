// Optional subject views: DDCB Practice Checklists & TACN Flashcards / Vocabulary Table
import { escapeHtml } from "./homeView.js";

export function speakEnglish(word) {
  if (!word || typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(String(word));
    utter.lang = "en-US";
    utter.rate = 0.94;
    window.speechSynthesis.speak(utter);
  } catch {}
}

// ============================================================
// DDCB: Clinical Practice Checklists (6 lessons, 41 checklists)
// ============================================================
const practiceUiState = {
  lessonId: null,
  checklistId: null
};

function loadPracticeChecked(subjectId) {
  try {
    return JSON.parse(localStorage.getItem(`medQuiz.practice.${subjectId}`) || "{}");
  } catch {
    return {};
  }
}

function savePracticeChecked(subjectId, map) {
  try {
    localStorage.setItem(`medQuiz.practice.${subjectId}`, JSON.stringify(map));
  } catch {}
}

export function renderPracticeChecklistView({ container, practiceData, subjectId, onBackToQuiz }) {
  if (!practiceData || !Array.isArray(practiceData.lessons) || !practiceData.lessons.length) {
    container.innerHTML = `<div class="empty-state"><h3>Chưa có dữ liệu checklist thực hành.</h3></div>`;
    return;
  }

  const lessons = practiceData.lessons;
  if (!practiceUiState.lessonId || !lessons.some((l) => String(l.id) === String(practiceUiState.lessonId))) {
    practiceUiState.lessonId = lessons[0].id;
  }
  const activeLesson = lessons.find((l) => String(l.id) === String(practiceUiState.lessonId)) || lessons[0];
  const checklists = activeLesson.checklists || [];
  if (!practiceUiState.checklistId || !checklists.some((c) => String(c.id) === String(practiceUiState.checklistId))) {
    practiceUiState.checklistId = checklists[0]?.id ?? null;
  }
  const activeChecklist = checklists.find((c) => String(c.id) === String(practiceUiState.checklistId)) || checklists[0];

  const checkedMap = loadPracticeChecked(subjectId);
  const steps = activeChecklist?.steps || [];
  const doneCount = steps.filter((s) => Boolean(checkedMap[s.id])).length;
  const pct = steps.length ? Math.round((doneCount / steps.length) * 100) : 0;

  container.innerHTML = `
    <div class="exam-center-head">
      <div>
        <span class="exam-kicker">ĐIỀU DƯỠNG CƠ BẢN • THỰC HÀNH LÂM SÀNG</span>
        <h2>${escapeHtml(practiceData.title || "Checklist thực hành")} (${practiceData.checklistCount || checklists.length} quy trình)</h2>
        <p>Chọn bài học và bảng kiểm quy trình, đánh dấu từng bước khi ôn tập thực hành.</p>
      </div>
      <div class="exam-center-actions">
        <button class="secondary" type="button" id="practiceBackBtn">← Quay lại trắc nghiệm</button>
      </div>
    </div>

    <div class="practice-controls">
      <label class="practice-field">
        <span>Bài học</span>
        <select id="practiceLessonSelect">
          ${lessons
            .map(
              (l) =>
                `<option value="${escapeHtml(String(l.id))}" ${String(l.id) === String(activeLesson.id) ? "selected" : ""}>Bài ${escapeHtml(String(l.id))}: ${escapeHtml(l.title)}</option>`
            )
            .join("")}
        </select>
      </label>
      <label class="practice-field">
        <span>Quy trình / Bảng kiểm (${checklists.length})</span>
        <select id="practiceChecklistSelect">
          ${checklists
            .map(
              (c) =>
                `<option value="${escapeHtml(String(c.id))}" ${String(c.id) === String(activeChecklist?.id) ? "selected" : ""}>${escapeHtml(String(c.id))} — ${escapeHtml(c.title)} (${(c.steps || []).length} bước)</option>`
            )
            .join("")}
        </select>
      </label>
    </div>

    ${
      activeChecklist
        ? `
      <div class="practice-card">
        <div class="practice-card-head">
          <div>
            <h3>${escapeHtml(activeChecklist.title)}</h3>
            ${activeChecklist.source ? `<p class="practice-source">${escapeHtml(activeChecklist.source)}</p>` : ""}
          </div>
          <div class="practice-card-meta">
            <strong>${doneCount} / ${steps.length} bước (${pct}%)</strong>
            <button type="button" class="ghost danger" id="practiceResetBtn">Bỏ tích bảng này</button>
          </div>
        </div>
        <div class="practice-progress"><i style="width:${pct}%"></i></div>
        <div class="practice-steps" id="practiceStepsList">
          ${steps
            .map((step) => {
              const isChecked = Boolean(checkedMap[step.id]);
              return `
                <label class="practice-step ${isChecked ? "done" : ""}">
                  <input type="checkbox" data-step-id="${escapeHtml(step.id)}" ${isChecked ? "checked" : ""}>
                  <span class="practice-step-num">${escapeHtml(String(step.number || ""))}</span>
                  <span class="practice-step-text">${escapeHtml(step.text)}</span>
                </label>
              `;
            })
            .join("")}
        </div>
      </div>
    `
        : ""
    }
  `;

  container.querySelector("#practiceBackBtn")?.addEventListener("click", onBackToQuiz);
  container.querySelector("#practiceLessonSelect")?.addEventListener("change", (e) => {
    practiceUiState.lessonId = e.target.value;
    practiceUiState.checklistId = null;
    renderPracticeChecklistView({ container, practiceData, subjectId, onBackToQuiz });
  });
  container.querySelector("#practiceChecklistSelect")?.addEventListener("change", (e) => {
    practiceUiState.checklistId = e.target.value;
    renderPracticeChecklistView({ container, practiceData, subjectId, onBackToQuiz });
  });
  container.querySelector("#practiceResetBtn")?.addEventListener("click", () => {
    const map = loadPracticeChecked(subjectId);
    for (const s of steps) delete map[s.id];
    savePracticeChecked(subjectId, map);
    renderPracticeChecklistView({ container, practiceData, subjectId, onBackToQuiz });
  });
  container.querySelectorAll("#practiceStepsList input[type=checkbox]").forEach((cb) => {
    cb.addEventListener("change", () => {
      const map = loadPracticeChecked(subjectId);
      if (cb.checked) map[cb.dataset.stepId] = true;
      else delete map[cb.dataset.stepId];
      savePracticeChecked(subjectId, map);
      renderPracticeChecklistView({ container, practiceData, subjectId, onBackToQuiz });
    });
  });
}

// ============================================================
// TACN: Medical English Flashcards + Vocabulary Table (1,012 words)
// ============================================================
const vocabUiState = {
  mode: "flashcards", // "flashcards" | "table"
  unitId: "all",
  search: "",
  randomOrder: false,
  cardIndex: 0,
  flipped: false,
  shuffledOrder: []
};

function getFilteredCards(vocabData) {
  const units = vocabData.units || [];
  let cards = [];
  for (const u of units) {
    if (vocabUiState.unitId !== "all" && String(u.id) !== String(vocabUiState.unitId)) continue;
    for (const c of u.cards || []) {
      cards.push({ ...c, unitId: u.id, unitName: u.name });
    }
  }
  const q = vocabUiState.search.trim().toLowerCase();
  if (q) {
    cards = cards.filter(
      (c) =>
        (c.word || "").toLowerCase().includes(q) ||
        (c.meaning || "").toLowerCase().includes(q) ||
        (c.definition || "").toLowerCase().includes(q)
    );
  }
  if (vocabUiState.randomOrder && cards.length > 1) {
    if (vocabUiState.shuffledOrder.length !== cards.length) {
      const arr = cards.map((_, i) => i);
      for (let i = arr.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      vocabUiState.shuffledOrder = arr;
    }
    cards = vocabUiState.shuffledOrder.map((i) => cards[i]).filter(Boolean);
  }
  return cards;
}

export function renderVocabularyFlashcardsView({ container, vocabData, onBackToQuiz }) {
  if (!vocabData || !Array.isArray(vocabData.units)) {
    container.innerHTML = `<div class="empty-state"><h3>Chưa có dữ liệu từ vựng TACN.</h3></div>`;
    return;
  }

  const units = vocabData.units;
  const totalWords = units.reduce((sum, u) => sum + (u.cards || []).length, 0);
  const cards = getFilteredCards(vocabData);
  if (vocabUiState.cardIndex >= cards.length) {
    vocabUiState.cardIndex = Math.max(0, cards.length - 1);
  }
  const currentCard = cards[vocabUiState.cardIndex] || null;

  container.innerHTML = `
    <div class="exam-center-head">
      <div>
        <span class="exam-kicker">TIẾNG ANH CHUYÊN NGÀNH • ${totalWords.toLocaleString("vi-VN")} TỪ VỰNG</span>
        <h2>Flashcards & Tra cứu Từ vựng TACN</h2>
        <p>Lật thẻ để học nghĩa tiếng Việt, định nghĩa tiếng Anh và bấm loa để nghe phát âm chuẩn.</p>
      </div>
      <div class="exam-center-actions">
        <button class="secondary" type="button" id="vocabBackBtn">← Làm trắc nghiệm TACN</button>
      </div>
    </div>

    <div class="exam-center-tabs" id="vocabModeTabs">
      <button type="button" class="${vocabUiState.mode === "flashcards" ? "active" : ""}" data-vmode="flashcards">Flashcards</button>
      <button type="button" class="${vocabUiState.mode === "table" ? "active" : ""}" data-vmode="table">Danh sách từ vựng (${cards.length})</button>
    </div>

    <div class="practice-controls vocab-controls">
      <label class="practice-field">
        <span>Chọn Unit</span>
        <select id="vocabUnitSelect">
          <option value="all" ${vocabUiState.unitId === "all" ? "selected" : ""}>Tất cả 15 Unit (${totalWords} từ)</option>
          ${units
            .map(
              (u) =>
                `<option value="${escapeHtml(String(u.id))}" ${String(u.id) === String(vocabUiState.unitId) ? "selected" : ""}>Unit ${u.id}: ${escapeHtml(u.name)} (${(u.cards || []).length} từ)</option>`
            )
            .join("")}
        </select>
      </label>
      <label class="practice-field">
        <span>Tìm từ vựng / nghĩa</span>
        <input type="search" id="vocabSearchInput" placeholder="Nhập từ tiếng Anh hoặc tiếng Việt…" value="${escapeHtml(vocabUiState.search)}">
      </label>
      ${
        vocabUiState.mode === "flashcards"
          ? `
        <label class="vocab-shuffle-toggle">
          <input type="checkbox" id="vocabShuffleChk" ${vocabUiState.randomOrder ? "checked" : ""}>
          <span>Trộn ngẫu nhiên</span>
        </label>
      `
          : ""
      }
    </div>

    ${
      vocabUiState.mode === "flashcards"
        ? currentCard
          ? `
        <div class="flashcard-stage">
          <div class="flashcard-meta">
            <span class="pill">Thẻ ${vocabUiState.cardIndex + 1} / ${cards.length}</span>
            <span class="pill subtle-pill">Unit ${currentCard.unitId} · ${escapeHtml(currentCard.section || "Vocab")}</span>
            <button type="button" class="audio-btn" id="flashcardSpeakBtn" title="Nghe phát âm">🔊 Phát âm</button>
          </div>
          <div class="flashcard ${vocabUiState.flipped ? "flipped" : ""}" id="flashcardBox" role="button" tabindex="0" aria-label="Bấm để lật thẻ">
            ${
              !vocabUiState.flipped
                ? `
              <div class="flashcard-face">
                <span class="flashcard-hint">MẶT TRƯỚC · BẤM ĐỂ XEM NGHĨA</span>
                <h3>${escapeHtml(currentCard.word)}</h3>
                ${currentCard.ipa ? `<p class="flashcard-ipa">${escapeHtml(currentCard.ipa)}</p>` : ""}
              </div>
            `
                : `
              <div class="flashcard-face flashcard-back">
                <span class="flashcard-hint">MẶT SAU · BẤM ĐỂ LẬT LẠI</span>
                <h3>${escapeHtml(currentCard.meaning)}</h3>
                <p class="flashcard-word-small"><strong>${escapeHtml(currentCard.word)}</strong> ${escapeHtml(currentCard.ipa || "")}</p>
                ${currentCard.definition ? `<p class="flashcard-def">${escapeHtml(currentCard.definition)}</p>` : ""}
              </div>
            `
            }
          </div>
          <div class="nav-actions">
            <button type="button" class="secondary" id="vocabPrevBtn" ${vocabUiState.cardIndex <= 0 ? "disabled" : ""}>← Thẻ trước</button>
            <button type="button" class="ghost" id="vocabFlipBtn">Lật thẻ</button>
            <button type="button" class="primary" id="vocabNextBtn" ${vocabUiState.cardIndex >= cards.length - 1 ? "disabled" : ""}>Thẻ tiếp →</button>
          </div>
        </div>
      `
          : `<div class="empty-state"><h3>Không tìm thấy từ vựng phù hợp.</h3></div>`
        : `
      <div class="vocab-table-wrap">
        ${
          cards.length
            ? `
          <table class="vocab-table">
            <thead>
              <tr>
                <th>Từ vựng</th>
                <th>Phiên âm</th>
                <th>Nghĩa tiếng Việt</th>
                <th>Định nghĩa</th>
                <th>Unit</th>
              </tr>
            </thead>
            <tbody>
              ${cards
                .slice(0, 300)
                .map(
                  (c) => `
                <tr>
                  <td>
                    <button type="button" class="audio-inline-btn" data-word="${escapeHtml(c.word)}" title="Phát âm">🔊</button>
                    <strong>${escapeHtml(c.word)}</strong>
                  </td>
                  <td class="vocab-ipa-cell">${escapeHtml(c.ipa || "")}</td>
                  <td><strong>${escapeHtml(c.meaning || "")}</strong></td>
                  <td class="vocab-def-cell">${escapeHtml(c.definition || "")}</td>
                  <td><span class="pill subtle-pill">U${c.unitId}</span></td>
                </tr>
              `
                )
                .join("")}
            </tbody>
          </table>
          ${cards.length > 300 ? `<p class="vocab-more-note">Đang hiển thị 300 / ${cards.length} từ đầu tiên — chọn từng Unit hoặc gõ từ khóa để lọc nhanh.</p>` : ""}
        `
            : `<div class="empty-state"><h3>Không tìm thấy từ vựng phù hợp.</h3></div>`
        }
      </div>
    `
    }
  `;

  container.querySelector("#vocabBackBtn")?.addEventListener("click", onBackToQuiz);
  container.querySelectorAll("#vocabModeTabs button").forEach((b) => {
    b.addEventListener("click", () => {
      vocabUiState.mode = b.dataset.vmode;
      renderVocabularyFlashcardsView({ container, vocabData, onBackToQuiz });
    });
  });
  container.querySelector("#vocabUnitSelect")?.addEventListener("change", (e) => {
    vocabUiState.unitId = e.target.value;
    vocabUiState.cardIndex = 0;
    vocabUiState.flipped = false;
    vocabUiState.shuffledOrder = [];
    renderVocabularyFlashcardsView({ container, vocabData, onBackToQuiz });
  });
  const searchInput = container.querySelector("#vocabSearchInput");
  searchInput?.addEventListener("input", () => {
    const pos = searchInput.selectionStart;
    vocabUiState.search = searchInput.value;
    vocabUiState.cardIndex = 0;
    vocabUiState.flipped = false;
    vocabUiState.shuffledOrder = [];
    renderVocabularyFlashcardsView({ container, vocabData, onBackToQuiz });
    const nextInput = container.querySelector("#vocabSearchInput");
    if (nextInput) {
      nextInput.focus();
      try {
        nextInput.setSelectionRange(pos, pos);
      } catch {}
    }
  });
  container.querySelector("#vocabShuffleChk")?.addEventListener("change", (e) => {
    vocabUiState.randomOrder = e.target.checked;
    vocabUiState.cardIndex = 0;
    vocabUiState.flipped = false;
    vocabUiState.shuffledOrder = [];
    renderVocabularyFlashcardsView({ container, vocabData, onBackToQuiz });
  });

  // Flashcard controls
  const toggleFlip = () => {
    vocabUiState.flipped = !vocabUiState.flipped;
    renderVocabularyFlashcardsView({ container, vocabData, onBackToQuiz });
  };
  const cardBox = container.querySelector("#flashcardBox");
  cardBox?.addEventListener("click", toggleFlip);
  cardBox?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggleFlip();
    }
  });
  container.querySelector("#vocabFlipBtn")?.addEventListener("click", toggleFlip);
  container.querySelector("#flashcardSpeakBtn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    if (currentCard) speakEnglish(currentCard.word);
  });
  container.querySelector("#vocabPrevBtn")?.addEventListener("click", () => {
    if (vocabUiState.cardIndex > 0) {
      vocabUiState.cardIndex -= 1;
      vocabUiState.flipped = false;
      renderVocabularyFlashcardsView({ container, vocabData, onBackToQuiz });
    }
  });
  container.querySelector("#vocabNextBtn")?.addEventListener("click", () => {
    if (vocabUiState.cardIndex < cards.length - 1) {
      vocabUiState.cardIndex += 1;
      vocabUiState.flipped = false;
      renderVocabularyFlashcardsView({ container, vocabData, onBackToQuiz });
    }
  });

  // Table audio buttons
  container.querySelectorAll(".audio-inline-btn").forEach((btn) => {
    btn.addEventListener("click", () => speakEnglish(btn.dataset.word));
  });
}
