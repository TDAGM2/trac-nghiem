// Quiz Workspace: Hero Stats, Filters, Single & Continuous Modes, Explanations, Right Question Grid
import { isSelectionCorrect } from "./dataLoader.js";
import { escapeHtml } from "./homeView.js";
import { getBookmarks, getSubjectAnswers, setQuestionAnswer, toggleBookmark } from "./state.js";
import { speakEnglish } from "./subjectExtrasView.js";

export function renderHeroStats(subject, bank) {
  const answers = getSubjectAnswers(subject.id);
  const total = bank.questions.length;
  let answered = 0;
  let scoredAnswered = 0;
  let correctCount = 0;
  let reviewCount = 0;

  for (const q of bank.questions) {
    if (q.needsReview) reviewCount += 1;
    const rec = answers[String(q.id)];
    if (rec) {
      answered += 1;
      if (!q.unscored && q.answerLabels.length) {
        scoredAnswered += 1;
        if (rec.correct) correctCount += 1;
      }
    }
  }

  const pct = total ? Math.round((answered / total) * 100) : 0;
  const accuracy = scoredAnswered ? `${Math.round((correctCount / scoredAnswered) * 100)}%` : "—";

  document.getElementById("heroSubjectMeta").textContent =
    subject.kicker || `NGÂN HÀNG ${subject.name.toUpperCase()} • ${bank.chapters.length} CHƯƠNG`;
  document.getElementById("heroProgress").textContent = `${pct}%`;
  document.getElementById("heroAnswered").textContent =
    `${answered.toLocaleString("vi-VN")} / ${total.toLocaleString("vi-VN")} câu đã làm`;
  document.getElementById("accuracyText").textContent = accuracy;
  document.getElementById("reviewText").textContent = reviewCount.toLocaleString("vi-VN");
}

export function getFilteredQuestions({ bank, chapterId, filter, bookmarkOnly, searchQuery, subjectId }) {
  const answers = getSubjectAnswers(subjectId);
  const bookmarks = getBookmarks(subjectId);
  const qText = (searchQuery || "").trim().toLowerCase();

  // If searching globally across the subject or filtering bookmarks with no matches in chapter, search active chapter unless search query is active
  let pool = qText
    ? bank.questions
    : bank.questions.filter((q) => String(q.chapter) === String(chapterId));

  if (bookmarkOnly) {
    // Allow seeing bookmarked questions in current chapter; if none in chapter, show all bookmarked in subject
    const inChapter = pool.filter((q) => bookmarks.has(String(q.id)));
    pool = inChapter.length ? inChapter : bank.questions.filter((q) => bookmarks.has(String(q.id)));
  }

  if (qText) {
    pool = pool.filter((q) => {
      if (q.question.toLowerCase().includes(qText)) return true;
      if (q.explanation.toLowerCase().includes(qText)) return true;
      if (q.chapterName.toLowerCase().includes(qText)) return true;
      return q.options.some((o) => o.text.toLowerCase().includes(qText));
    });
  }

  if (filter === "unanswered") {
    pool = pool.filter((q) => !answers[String(q.id)]);
  } else if (filter === "wrong") {
    pool = pool.filter((q) => {
      const rec = answers[String(q.id)];
      return rec && !rec.correct && !q.unscored;
    });
  } else if (filter === "review") {
    pool = pool.filter((q) => q.needsReview);
  }

  return pool;
}

function buildExplanationHtml(question, record) {
  if (question.type === "true_false_checklist") {
    return {
      cls: record.correct ? "correct" : "review",
      banner: record.correct ? "Hoàn thành chính xác bảng kiểm Đúng / Sai!" : "Kết quả bảng kiểm Đúng / Sai",
      selectionNote: `Điểm mệnh đề: ${(record.selected || []).join(" · ")}`,
      body: question.explanation || "Chưa có lời giải chi tiết cho câu hỏi này."
    };
  }
  if (question.selfAssessment) {
    return {
      cls: "correct",
      banner: "Đáp án mẫu tự đối chiếu",
      selectionNote: "Tự đánh giá câu trả lời của bạn với đáp án giáo trình bên dưới.",
      body: question.explanation || "Chưa có đáp án mẫu."
    };
  }
  const isReview = question.unscored || !question.answerLabels.length;
  const cls = isReview ? "review" : record.correct ? "correct" : "wrong";
  const banner = isReview
    ? "Câu cần rà soát / không có đáp án chuẩn"
    : record.correct
      ? "Chính xác!"
      : `Chưa đúng — Đáp án đúng là ${question.answerLabels.join(", ")}`;
  const selectedStr = (record.selected || []).join(", ");
  const selectionNote = isReview
    ? `Bạn đã chọn: ${selectedStr || "—"}`
    : `Bạn chọn: ${selectedStr || "—"} · Đáp án đúng: ${question.answerLabels.join(", ")}`;

  return {
    cls,
    banner,
    selectionNote,
    body: question.explanation || "Chưa có lời giải chi tiết cho câu hỏi này."
  };
}

function renderTrueFalseChecklist({ container, question, subjectId, record, pendingMultiMap, onDone }) {
  const key = `tf-${question.id}`;
  const selections = pendingMultiMap.get(key) || {};
  const list = question.checklist || [];

  const wrap = document.createElement("div");
  wrap.className = "tf-checklist";

  list.forEach((item, idx) => {
    const row = document.createElement("div");
    row.className = "tf-row";
    const chosen = selections[item.id];
    const isSubmitted = Boolean(record);

    let statusCls = "";
    if (isSubmitted && typeof item.answer === "boolean") {
      if (chosen === item.answer) statusCls = "correct";
      else if (typeof chosen === "boolean") statusCls = "wrong";
    }
    if (statusCls) row.classList.add(statusCls);

    row.innerHTML = `
      <div class="tf-stmt">
        <span class="tf-num">${idx + 1}.</span>
        <span>${escapeHtml(item.statement)}</span>
      </div>
      <div class="tf-btns">
        <button type="button" class="tf-btn ${chosen === true ? "selected" : ""} ${isSubmitted && item.answer === true ? "correct" : ""}" data-val="true">Đúng</button>
        <button type="button" class="tf-btn ${chosen === false ? "selected" : ""} ${isSubmitted && item.answer === false ? "correct" : ""}" data-val="false">Sai</button>
      </div>
      ${
        isSubmitted && item.explanation
          ? `<div class="tf-note">${escapeHtml(item.explanation)}</div>`
          : ""
      }
    `;

    row.querySelectorAll(".tf-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const val = btn.dataset.val === "true";
        selections[item.id] = val;
        pendingMultiMap.set(key, selections);
        row.querySelectorAll(".tf-btn").forEach((b) =>
          b.classList.toggle("selected", (b.dataset.val === "true") === val)
        );
      });
    });

    wrap.appendChild(row);
  });

  const actionBar = document.createElement("div");
  actionBar.className = "multi-submit-bar";
  const checkBtn = document.createElement("button");
  checkBtn.type = "button";
  checkBtn.className = "primary";
  checkBtn.textContent = record ? "Chấm lại bảng kiểm Đúng / Sai" : "Kiểm tra đáp án Đúng / Sai";
  checkBtn.addEventListener("click", () => {
    const gradable = list.filter((it) => typeof it.answer === "boolean");
    let right = 0;
    for (const it of gradable) {
      if (selections[it.id] === it.answer) right += 1;
    }
    const allCorrect = gradable.length > 0 && right === gradable.length;
    setQuestionAnswer(subjectId, question.id, {
      selected: [`${right}/${gradable.length} đúng`],
      correct: allCorrect,
      unscored: gradable.length === 0
    });
    onDone();
  });
  actionBar.appendChild(checkBtn);
  wrap.appendChild(actionBar);
  container.appendChild(wrap);
}

let readingZoomPercent = 100;

function isReadingPassageImage(src) {
  return typeof src === "string" && src.includes("/tacn/images/");
}

function resolveReadingPassage({ bank, chapterId, filteredQuestions }) {
  const chapter = bank?.chapters?.find((c) => String(c.id) === String(chapterId));
  if (!chapter || chapter.bank !== "reading") return null;

  // Avoid showing a mismatched passage when global search or bookmark fallback mixes chapters
  if (
    filteredQuestions.length &&
    filteredQuestions.some((q) => String(q.chapter) !== String(chapterId))
  ) {
    return null;
  }

  const chapterQuestions = (bank.questions || []).filter(
    (q) => String(q.chapter) === String(chapterId)
  );
  const uniqueImages = [];
  for (const q of chapterQuestions) {
    for (const src of q.images || []) {
      if (src && !uniqueImages.includes(src)) uniqueImages.push(src);
    }
  }
  if (!uniqueImages.length) return null;

  const rawName = String(chapter.name || "").trim();
  const dashParts = rawName.split(/\s*[—–]\s*/);
  const colonParts = rawName.split(/\s*:\s*/);
  const passageTitle =
    dashParts.length > 1
      ? dashParts.slice(1).join(" — ").trim()
      : colonParts.length > 1
        ? colonParts.slice(1).join(": ").trim()
        : rawName;
  const unitLabel = colonParts.length > 1 ? colonParts[0].trim().toUpperCase() : "READING";

  return {
    key: `${String(chapterId)}::${uniqueImages.join("|")}`,
    kicker: `BÀI ĐỌC GỐC · ${unitLabel}`,
    title: passageTitle,
    fullTitle: rawName,
    images: uniqueImages
  };
}

function applyReadingZoom(bodyEl) {
  const resetBtn = document.getElementById("readingZoomReset");
  if (resetBtn) resetBtn.textContent = `${readingZoomPercent}%`;
  const zoomOutBtn = document.getElementById("readingZoomOut");
  const zoomInBtn = document.getElementById("readingZoomIn");
  if (zoomOutBtn) zoomOutBtn.disabled = readingZoomPercent <= 80;
  if (zoomInBtn) zoomInBtn.disabled = readingZoomPercent >= 220;

  if (!bodyEl) return;
  bodyEl.querySelectorAll("img").forEach((img) => {
    img.style.width = `${readingZoomPercent}%`;
    img.style.maxWidth = "none";
    img.style.height = "auto";
  });
}

function renderReadingPassagePane({ passage, onZoomImage }) {
  const layoutEl = document.getElementById("quizLayout");
  const pane = document.getElementById("readingPassagePane");
  if (!pane || !layoutEl) return;

  if (!passage) {
    pane.hidden = true;
    pane.dataset.passageKey = "";
    layoutEl.classList.remove("reading-split");
    return;
  }

  layoutEl.classList.add("reading-split");
  pane.hidden = false;

  const kickerEl = document.getElementById("readingPassageKicker");
  const titleEl = document.getElementById("readingPassageTitle");
  const bodyEl = document.getElementById("readingPassageBody");
  if (kickerEl) kickerEl.textContent = passage.kicker;
  if (titleEl) {
    titleEl.textContent = passage.title;
    titleEl.title = passage.fullTitle;
  }

  // Only rebuild images when switching to a different reading passage so scroll position never resets
  if (pane.dataset.passageKey !== passage.key) {
    pane.dataset.passageKey = passage.key;
    readingZoomPercent = 100;
    bodyEl.innerHTML = "";
    for (const src of passage.images) {
      const img = document.createElement("img");
      img.src = src;
      img.alt = `Bài đọc gốc: ${passage.title}`;
      img.className = "reading-passage-img";
      img.decoding = "async";
      img.title = "Bấm để phóng to toàn màn hình";
      img.addEventListener("click", () => onZoomImage(src));
      bodyEl.appendChild(img);
    }
    bodyEl.scrollTop = 0;
  }

  applyReadingZoom(bodyEl);

  const zoomOutBtn = document.getElementById("readingZoomOut");
  const zoomResetBtn = document.getElementById("readingZoomReset");
  const zoomInBtn = document.getElementById("readingZoomIn");
  const zoomFullBtn = document.getElementById("readingZoomFull");

  if (zoomOutBtn) {
    zoomOutBtn.onclick = () => {
      readingZoomPercent = Math.max(80, readingZoomPercent - 20);
      applyReadingZoom(bodyEl);
    };
  }
  if (zoomResetBtn) {
    zoomResetBtn.onclick = () => {
      readingZoomPercent = 100;
      applyReadingZoom(bodyEl);
      bodyEl.scrollLeft = 0;
    };
  }
  if (zoomInBtn) {
    zoomInBtn.onclick = () => {
      readingZoomPercent = Math.min(220, readingZoomPercent + 20);
      applyReadingZoom(bodyEl);
    };
  }
  if (zoomFullBtn) {
    zoomFullBtn.onclick = () => {
      if (passage.images[0]) onZoomImage(passage.images[0]);
    };
  }
}

function renderImagesInto(container, images, onZoomImage) {
  container.innerHTML = "";
  if (!images || !images.length) {
    container.hidden = true;
    return;
  }
  container.hidden = false;
  for (const src of images) {
    const img = document.createElement("img");
    img.src = src;
    img.alt = "Hình minh họa câu hỏi";
    img.loading = "lazy";
    if (isReadingPassageImage(src)) {
      img.classList.add("reading-passage-img");
    }
    img.addEventListener("click", () => onZoomImage(src));
    container.appendChild(img);
  }
}

export function renderQuizView(ctx) {
  const {
    subject,
    bank,
    chapterId,
    filteredQuestions,
    currentIndex,
    chapterMode,
    explanationCollapsed,
    pendingMultiMap,
    onSelectIndex,
    onAnswerChanged,
    onBookmarkChanged,
    onToggleExplanationCollapse,
    onZoomImage,
    onShowToast
  } = ctx;

  const answers = getSubjectAnswers(subject.id);
  const bookmarks = getBookmarks(subject.id);
  const readingPassage = resolveReadingPassage({ bank, chapterId, filteredQuestions });
  const sharedImageSet = new Set(readingPassage ? readingPassage.images : []);

  renderReadingPassagePane({ passage: readingPassage, onZoomImage });

  // Result count
  document.getElementById("resultCount").textContent =
    `${filteredQuestions.length.toLocaleString("vi-VN")} câu`;

  // Sync mode segmented buttons
  document.querySelectorAll("#chapterMode button[data-chapter-mode]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.chapterMode === chapterMode);
  });

  // Render Right Question Grid Navigator
  renderQuestionNavigator({
    filteredQuestions,
    answers,
    bookmarks,
    currentIndex,
    chapterMode,
    isReadingSplit: Boolean(readingPassage),
    onSelectIndex
  });

  const singleMeta = document.getElementById("singleQuestionMeta");
  const singleContainer = document.getElementById("singleQuestionContainer");
  const continuousContainer = document.getElementById("continuousQuestionContainer");

  // Empty state
  if (!filteredQuestions.length) {
    singleMeta.hidden = true;
    singleContainer.hidden = true;
    continuousContainer.hidden = false;
    continuousContainer.innerHTML = `
      <div class="empty-state">
        <h3>Không có câu hỏi phù hợp bộ lọc</h3>
        <p>Thử chuyển sang tab "Tất cả", xóa từ khóa tìm kiếm hoặc tắt lọc câu đánh dấu sao.</p>
      </div>
    `;
    return;
  }

  if (chapterMode === "continuous") {
    singleMeta.hidden = true;
    singleContainer.hidden = true;
    continuousContainer.hidden = false;
    renderContinuousList({
      container: continuousContainer,
      subject,
      filteredQuestions,
      answers,
      bookmarks,
      currentIndex,
      pendingMultiMap,
      sharedImageSet,
      onAnswerChanged,
      onBookmarkChanged,
      onZoomImage,
      onShowToast
    });
    return;
  }

  // Single-question mode
  singleMeta.hidden = false;
  singleContainer.hidden = false;
  continuousContainer.hidden = true;

  const safeIndex = Math.min(Math.max(0, currentIndex), filteredQuestions.length - 1);
  const question = filteredQuestions[safeIndex];
  const record = answers[String(question.id)] || null;
  const isStarred = bookmarks.has(String(question.id));

  document.getElementById("questionNumber").textContent = `Câu ${safeIndex + 1}`;
  document.getElementById("questionPosition").textContent =
    `${safeIndex + 1} / ${filteredQuestions.length}`;

  const sourcePill = document.getElementById("questionSourcePill");
  if (question.needsReview) {
    sourcePill.hidden = false;
    sourcePill.className = "pill review-pill";
    sourcePill.textContent = "Cần rà soát";
  } else if (question.multiSelect) {
    sourcePill.hidden = false;
    sourcePill.className = "pill subtle-pill";
    sourcePill.textContent = "Chọn nhiều đáp án";
  } else if (question.sourceId) {
    sourcePill.hidden = false;
    sourcePill.className = "pill subtle-pill";
    sourcePill.textContent = question.sourceId;
  } else {
    sourcePill.hidden = true;
  }

  const bookmarkBtn = document.getElementById("bookmarkBtn");
  const stickyBookmarkBtn = document.getElementById("stickyBookmarkBtn");
  const handleToggleBookmark = () => {
    const res = toggleBookmark(subject.id, question.id);
    onShowToast(res.added ? "Đã đánh dấu sao câu hỏi" : "Đã bỏ đánh dấu sao");
    onBookmarkChanged();
  };

  bookmarkBtn.textContent = isStarred ? "★" : "☆";
  bookmarkBtn.classList.toggle("active", isStarred);
  bookmarkBtn.setAttribute("aria-pressed", String(isStarred));
  bookmarkBtn.onclick = handleToggleBookmark;

  if (stickyBookmarkBtn) {
    stickyBookmarkBtn.textContent = isStarred ? "★ Đã đánh dấu" : "☆ Đánh dấu";
    stickyBookmarkBtn.classList.toggle("active", isStarred);
    stickyBookmarkBtn.setAttribute("aria-pressed", String(isStarred));
    stickyBookmarkBtn.onclick = handleToggleBookmark;
  }

  const questionHeading = document.getElementById("questionText");
  questionHeading.textContent = question.question;
  if (question.audioWord) {
    const speakBtn = document.createElement("button");
    speakBtn.type = "button";
    speakBtn.className = "audio-btn question-audio-btn";
    speakBtn.textContent = "🔊 Phát âm";
    speakBtn.title = `Nghe phát âm: ${question.audioWord}`;
    speakBtn.addEventListener("click", () => speakEnglish(question.audioWord));
    questionHeading.appendChild(speakBtn);
  }
  const inlineImages = (question.images || []).filter((src) => !sharedImageSet.has(src));
  renderImagesInto(document.getElementById("questionImages"), inlineImages, onZoomImage);

  // Options
  const optionsEl = document.getElementById("options");
  const multiBar = document.getElementById("multiSubmitBar");
  const multiSubmitBtn = document.getElementById("multiSubmitBtn");
  optionsEl.innerHTML = "";

  const pendingSet = pendingMultiMap.get(String(question.id)) || new Set();

  if (question.type === "true_false_checklist" && question.checklist?.length) {
    multiBar.hidden = true;
    renderTrueFalseChecklist({
      container: optionsEl,
      question,
      subjectId: subject.id,
      record,
      pendingMultiMap,
      onDone: () => onAnswerChanged()
    });
  } else {
  for (const opt of question.options) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "option";

    if (record) {
      const wasSelected = (record.selected || []).includes(opt.key);
      const isExpected = question.answerLabels.includes(opt.key);
      if (question.unscored || !question.answerLabels.length) {
        if (wasSelected) btn.classList.add("selected");
      } else {
        if (isExpected) btn.classList.add("correct");
        else if (wasSelected) btn.classList.add("wrong");
      }
    } else if (question.multiSelect && pendingSet.has(opt.key)) {
      btn.classList.add("selected");
    }

    btn.innerHTML = `
      <span class="option-key">${escapeHtml(opt.key)}</span>
      <span class="option-text">${escapeHtml(opt.text)}</span>
    `;

    btn.addEventListener("click", () => {
      if (question.multiSelect && !record) {
        if (pendingSet.has(opt.key)) pendingSet.delete(opt.key);
        else pendingSet.add(opt.key);
        pendingMultiMap.set(String(question.id), pendingSet);
        btn.classList.toggle("selected", pendingSet.has(opt.key));
        multiSubmitBtn.disabled = pendingSet.size === 0;
        return;
      }
      if (!question.multiSelect) {
        const selected = [opt.key];
        const correct = isSelectionCorrect(question, selected);
        setQuestionAnswer(subject.id, question.id, {
          selected,
          correct,
          unscored: question.unscored
        });
        onAnswerChanged();
      }
    });

    optionsEl.appendChild(btn);
  }

  if (question.multiSelect && !record) {
    multiBar.hidden = false;
    multiSubmitBtn.disabled = pendingSet.size === 0;
    multiSubmitBtn.onclick = () => {
      const selected = Array.from(pendingSet).sort();
      if (!selected.length) return;
      const correct = isSelectionCorrect(question, selected);
      setQuestionAnswer(subject.id, question.id, {
        selected,
        correct,
        unscored: question.unscored
      });
      pendingMultiMap.delete(String(question.id));
      onAnswerChanged();
    };
  } else {
    multiBar.hidden = true;
  }
  }

  // Explanation box
  const expEl = document.getElementById("explanation");
  if (record) {
    const exp = buildExplanationHtml(question, record);
    expEl.hidden = false;
    expEl.className = `explanation ${exp.cls}`;
    document.getElementById("answerBanner").textContent = exp.banner;
    document.getElementById("answerSelection").textContent = exp.selectionNote;
    const expText = document.getElementById("explanationText");
    expText.textContent = exp.body;
    expText.hidden = explanationCollapsed;
    const collapseBtn = document.getElementById("collapseExplanation");
    collapseBtn.textContent = explanationCollapsed ? "Xem giải thích" : "Thu gọn giải thích";
    collapseBtn.setAttribute("aria-expanded", String(!explanationCollapsed));
    collapseBtn.onclick = () => onToggleExplanationCollapse();
  } else {
    expEl.hidden = true;
  }

  // Prev / Next buttons
  const prevBtn = document.getElementById("prevBtn");
  const nextBtn = document.getElementById("nextBtn");
  prevBtn.disabled = safeIndex <= 0;
  nextBtn.disabled = safeIndex >= filteredQuestions.length - 1;
  prevBtn.onclick = () => {
    if (safeIndex > 0) {
      onSelectIndex(safeIndex - 1);
      if (readingPassage) {
        const cardEl = document.getElementById("quizCard");
        if (cardEl) cardEl.scrollTop = 0;
      }
    }
  };
  nextBtn.onclick = () => {
    if (safeIndex < filteredQuestions.length - 1) {
      onSelectIndex(safeIndex + 1);
      if (readingPassage) {
        const cardEl = document.getElementById("quizCard");
        if (cardEl) cardEl.scrollTop = 0;
      }
    }
  };
}

function renderContinuousList({
  container,
  subject,
  filteredQuestions,
  answers,
  bookmarks,
  currentIndex,
  pendingMultiMap,
  sharedImageSet,
  onAnswerChanged,
  onBookmarkChanged,
  onZoomImage,
  onShowToast
}) {
  container.innerHTML = "";
  const frag = document.createDocumentFragment();

  filteredQuestions.forEach((question, idx) => {
    const record = answers[String(question.id)] || null;
    const isStarred = bookmarks.has(String(question.id));
    const pendingSet = pendingMultiMap.get(String(question.id)) || new Set();

    const card = document.createElement("div");
    card.className = `continuous-item ${idx === currentIndex ? "current-focus" : ""}`;
    card.id = `continuous-q-${idx}`;

    const meta = document.createElement("div");
    meta.className = "question-meta";
    meta.innerHTML = `
      <div class="meta-pills">
        <span class="pill">Câu ${idx + 1}</span>
        <span>${idx + 1} / ${filteredQuestions.length}</span>
        ${question.multiSelect ? `<span class="pill subtle-pill">Chọn nhiều đáp án</span>` : ""}
        ${question.needsReview ? `<span class="pill review-pill">Cần rà soát</span>` : ""}
      </div>
    `;
    const starBtn = document.createElement("button");
    starBtn.type = "button";
    starBtn.className = `bookmark ${isStarred ? "active" : ""}`;
    starBtn.textContent = isStarred ? "★" : "☆";
    starBtn.title = "Đánh dấu câu này";
    starBtn.addEventListener("click", () => {
      const res = toggleBookmark(subject.id, question.id);
      onShowToast(res.added ? "Đã đánh dấu sao câu hỏi" : "Đã bỏ đánh dấu sao");
      onBookmarkChanged();
    });
    meta.appendChild(starBtn);
    card.appendChild(meta);

    const title = document.createElement("h3");
    title.className = "continuous-q-title";
    title.textContent = question.question;
    if (question.audioWord) {
      const speakBtn = document.createElement("button");
      speakBtn.type = "button";
      speakBtn.className = "audio-btn question-audio-btn";
      speakBtn.textContent = "🔊 Phát âm";
      speakBtn.addEventListener("click", () => speakEnglish(question.audioWord));
      title.appendChild(speakBtn);
    }
    card.appendChild(title);

    const inlineImages = (question.images || []).filter(
      (src) => !sharedImageSet || !sharedImageSet.has(src)
    );
    if (inlineImages.length) {
      const imgWrap = document.createElement("div");
      imgWrap.className = "question-images";
      renderImagesInto(imgWrap, inlineImages, onZoomImage);
      card.appendChild(imgWrap);
    }

    const optsWrap = document.createElement("div");
    optsWrap.className = "options";
    let multiBtn = null;

    if (question.type === "true_false_checklist" && question.checklist?.length) {
      renderTrueFalseChecklist({
        container: optsWrap,
        question,
        subjectId: subject.id,
        record,
        pendingMultiMap,
        onDone: () => onAnswerChanged(idx)
      });
    } else {
    for (const opt of question.options) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "option";
      if (record) {
        const wasSelected = (record.selected || []).includes(opt.key);
        const isExpected = question.answerLabels.includes(opt.key);
        if (question.unscored || !question.answerLabels.length) {
          if (wasSelected) btn.classList.add("selected");
        } else {
          if (isExpected) btn.classList.add("correct");
          else if (wasSelected) btn.classList.add("wrong");
        }
      } else if (question.multiSelect && pendingSet.has(opt.key)) {
        btn.classList.add("selected");
      }

      btn.innerHTML = `
        <span class="option-key">${escapeHtml(opt.key)}</span>
        <span class="option-text">${escapeHtml(opt.text)}</span>
      `;
      btn.addEventListener("click", () => {
        if (question.multiSelect && !record) {
          if (pendingSet.has(opt.key)) pendingSet.delete(opt.key);
          else pendingSet.add(opt.key);
          pendingMultiMap.set(String(question.id), pendingSet);
          btn.classList.toggle("selected", pendingSet.has(opt.key));
          if (multiBtn) multiBtn.disabled = pendingSet.size === 0;
          return;
        }
        if (!question.multiSelect) {
          const selected = [opt.key];
          const correct = isSelectionCorrect(question, selected);
          setQuestionAnswer(subject.id, question.id, {
            selected,
            correct,
            unscored: question.unscored
          });
          onAnswerChanged(idx);
        }
      });
      optsWrap.appendChild(btn);
    }
    }
    card.appendChild(optsWrap);

    if (question.multiSelect && !record) {
      const bar = document.createElement("div");
      bar.className = "multi-submit-bar";
      multiBtn = document.createElement("button");
      multiBtn.type = "button";
      multiBtn.className = "primary";
      multiBtn.textContent = "Kiểm tra đáp án đã chọn";
      multiBtn.disabled = pendingSet.size === 0;
      multiBtn.addEventListener("click", () => {
        const selected = Array.from(pendingSet).sort();
        if (!selected.length) return;
        const correct = isSelectionCorrect(question, selected);
        setQuestionAnswer(subject.id, question.id, {
          selected,
          correct,
          unscored: question.unscored
        });
        pendingMultiMap.delete(String(question.id));
        onAnswerChanged(idx);
      });
      bar.appendChild(multiBtn);
      card.appendChild(bar);
    }

    if (record) {
      const exp = buildExplanationHtml(question, record);
      const expEl = document.createElement("div");
      expEl.className = `explanation ${exp.cls}`;
      expEl.innerHTML = `
        <div class="explanation-top">
          <div class="answer-banner">${escapeHtml(exp.banner)}</div>
          <button type="button" class="collapse-exp-btn" aria-expanded="true">Thu gọn</button>
        </div>
        <p class="answer-selection">${escapeHtml(exp.selectionNote)}</p>
        <div class="explanation-body">${escapeHtml(exp.body)}</div>
      `;
      const toggleBtn = expEl.querySelector(".collapse-exp-btn");
      const bodyEl = expEl.querySelector(".explanation-body");
      toggleBtn.addEventListener("click", () => {
        const nextHidden = !bodyEl.hidden;
        bodyEl.hidden = nextHidden;
        toggleBtn.textContent = nextHidden ? "Xem giải thích" : "Thu gọn";
        toggleBtn.setAttribute("aria-expanded", String(!nextHidden));
      });
      card.appendChild(expEl);
    }

    frag.appendChild(card);
  });

  container.appendChild(frag);
}

export function renderQuestionNavigator({
  filteredQuestions,
  answers,
  bookmarks,
  currentIndex,
  chapterMode,
  isReadingSplit = false,
  onSelectIndex
}) {
  const grid = document.getElementById("questionGrid");
  const progressEl = document.getElementById("chapterProgress");

  const doneCount = filteredQuestions.filter((q) => Boolean(answers[String(q.id)])).length;
  progressEl.textContent = `${doneCount} / ${filteredQuestions.length}`;

  grid.innerHTML = "";
  const frag = document.createDocumentFragment();

  filteredQuestions.forEach((q, idx) => {
    const rec = answers[String(q.id)];
    const starred = bookmarks.has(String(q.id));
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "grid-btn";
    btn.textContent = String(idx + 1);
    btn.title = `Câu ${idx + 1}${starred ? " (Đã đánh dấu sao)" : ""}`;

    if (rec) {
      if (q.unscored || !q.answerLabels.length) btn.classList.add("answered");
      else btn.classList.add(rec.correct ? "done" : "wrong");
    }
    if (idx === currentIndex) btn.classList.add("current");
    if (starred) btn.classList.add("bookmarked");

    btn.addEventListener("click", () => {
      onSelectIndex(idx);
      if (chapterMode === "continuous") {
        const target = document.getElementById(`continuous-q-${idx}`);
        if (target) {
          target.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      } else if (isReadingSplit) {
        const cardEl = document.getElementById("quizCard");
        if (cardEl) cardEl.scrollTop = 0;
        const layoutEl = document.getElementById("quizLayout");
        if (layoutEl && layoutEl.getBoundingClientRect().top < 0) {
          layoutEl.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }
    });

    frag.appendChild(btn);
  });

  grid.appendChild(frag);
}
