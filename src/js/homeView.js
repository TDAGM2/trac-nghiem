// Home Library view: Subject Cards
import { getSubjectAnswers } from "./state.js";

const REALMS = [
  {
    cls: "realm-human",
    name: "Nhân Giới",
    stages: [
      { index: 1, name: "Luyện Khí", target: 500 },
      { index: 2, name: "Trúc Cơ", target: 1000 },
      { index: 3, name: "Kết Đan", target: 2000 },
      { index: 4, name: "Nguyên Anh", target: 3000 },
      { index: 5, name: "Hóa Thần", target: 4000 }
    ]
  },
  {
    cls: "realm-spirit",
    name: "Linh Giới",
    stages: [
      { index: 6, name: "Luyện Hư", target: 5000 },
      { index: 7, name: "Hợp Thể", target: 6000 },
      { index: 8, name: "Đại Thừa", target: 7000 }
    ]
  },
  {
    cls: "realm-immortal",
    name: "Tiên Giới",
    stages: [
      { index: 9, name: "Chân Tiên", target: 8000 },
      { index: 10, name: "Kim Tiên", target: 9000 },
      { index: 11, name: "Thái Ất", target: 10000 },
      { index: 12, name: "Đại La", target: 11000 },
      { index: 13, name: "Đạo Tổ", target: 12000 }
    ]
  }
];

const ALL_STAGES = REALMS.flatMap((r) => r.stages);

function fmtNum(n) {
  return Number(n || 0).toLocaleString("vi-VN");
}

export function renderCultivationProgress(subjectIds) {
  const totalAnswered = getTotalAnsweredCount(subjectIds);
  const reached = ALL_STAGES.filter((s) => totalAnswered >= s.target);
  const currentStage = reached.length ? reached[reached.length - 1] : null;
  const nextStage = ALL_STAGES.find((s) => totalAnswered < s.target) || null;

  const titleEl = document.getElementById("cultivationTitle");
  const totalEl = document.getElementById("cultivationTotal");
  const meterEl = document.getElementById("cultivationMeter");
  const barEl = document.getElementById("cultivationBar");
  const hintEl = document.getElementById("cultivationHint");
  const realmsEl = document.getElementById("cultivationRealms");

  if (currentStage && nextStage) {
    titleEl.textContent = `${currentStage.name} • Hướng đến ${nextStage.name}`;
  } else if (currentStage && !nextStage) {
    titleEl.textContent = `Đạo Tổ • Đỉnh cao tri thức`;
  } else {
    titleEl.textContent = `Khởi đầu • Hướng đến ${ALL_STAGES[0].name}`;
  }

  totalEl.innerHTML = `${fmtNum(totalAnswered)} <small>câu đã làm</small>`;

  let pct = 100;
  if (nextStage) {
    const prevTarget = currentStage ? currentStage.target : 0;
    const span = Math.max(1, nextStage.target - prevTarget);
    pct = Math.min(100, Math.max(0, Math.round(((totalAnswered - prevTarget) / span) * 100)));
    const remaining = Math.max(0, nextStage.target - totalAnswered);
    hintEl.innerHTML = `Còn <strong>${fmtNum(remaining)} câu</strong> để đạt <b>${nextStage.name}</b> · mốc ${fmtNum(nextStage.target)}`;
  } else {
    hintEl.innerHTML = `Đã chinh phục toàn bộ <strong>13 cảnh giới</strong> · hơn ${fmtNum(12000)} câu hỏi!`;
  }

  barEl.style.width = `${pct}%`;
  meterEl.setAttribute("aria-valuenow", String(pct));

  realmsEl.innerHTML = REALMS.map((realm) => {
    const items = realm.stages
      .map((st) => {
        let stateClass = "locked";
        if (totalAnswered >= st.target) stateClass = "reached";
        else if (nextStage && nextStage.index === st.index) stateClass = "next";
        return `
          <span class="${stateClass}" title="${st.name} · ${fmtNum(st.target)} câu">
            <i>${st.index}</i>
            <b>${st.name}</b>
            <small>${fmtNum(st.target)}</small>
          </span>
        `;
      })
      .join("");
    return `
      <section class="${realm.cls}">
        <h4>${realm.name}</h4>
        <div>${items}</div>
      </section>
    `;
  }).join("");
}

export function renderHomeDashboard(subjects) {
  const dashEl = document.getElementById("homeDashboard");
  if (!dashEl) return;

  const activeSubjects = subjects.filter((s) => s.status === "active");
  let totalAnswered = 0;
  let scoredAnswered = 0;
  let correctCount = 0;
  let wrongCount = 0;

  for (const subj of activeSubjects) {
    const answers = getSubjectAnswers(subj.id);
    for (const rec of Object.values(answers)) {
      if (!rec) continue;
      totalAnswered += 1;
      if (!rec.unscored) {
        scoredAnswered += 1;
        if (rec.correct) correctCount += 1;
        else wrongCount += 1;
      }
    }
  }

  const accuracy = scoredAnswered ? Math.round((correctCount / scoredAnswered) * 100) : 0;
  // Estimate total active questions from subtitle if available (e.g. "2.132 câu • ...")
  let totalAvailable = 0;
  for (const subj of activeSubjects) {
    const match = String(subj.subtitle || "").match(/([\d.]+)\s*câu/i);
    if (match) {
      totalAvailable += Number(match[1].replace(/\./g, "")) || 0;
    }
  }
  const progressPct = totalAvailable
    ? Math.min(100, Math.round((totalAnswered / totalAvailable) * 100))
    : 0;

  dashEl.innerHTML = `
    <div class="home-dash-top">
      <div class="home-dash-copy">
        <span>TỔNG QUAN ÔN TẬP</span>
        <strong>${fmtNum(totalAnswered)} câu đã hoàn thành${totalAvailable ? ` / ${fmtNum(totalAvailable)} câu` : ""}</strong>
      </div>
      <span class="home-dash-pct">${progressPct}%</span>
    </div>
    <div class="home-dash-bar" role="progressbar" aria-label="Tiến độ tổng quan" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progressPct}">
      <i style="width: ${progressPct}%;"></i>
    </div>
    <div class="home-dash-stats">
      <div class="home-stat-chip">
        <span>Đã làm</span>
        <strong>${fmtNum(totalAnswered)}</strong>
      </div>
      <div class="home-stat-chip is-success">
        <span>Tỷ lệ đúng</span>
        <strong>${scoredAnswered ? `${accuracy}%` : "—"}</strong>
      </div>
      <div class="home-stat-chip is-danger">
        <span>Cần ôn lại (sai)</span>
        <strong>${fmtNum(wrongCount)}</strong>
      </div>
    </div>
  `;
}

export function renderHomeLibrary(subjects, onSelectSubject) {
  const activeCount = subjects.filter((s) => s.status === "active").length;
  const badgeEl = document.getElementById("liveSubjectBadge");
  badgeEl.textContent = `${activeCount} môn đang hoạt động`;

  renderHomeDashboard(subjects);

  const container = document.getElementById("subjectCards");
  container.innerHTML = "";

  for (const subj of subjects) {
    const isActive = subj.status === "active";
    const answers = isActive ? getSubjectAnswers(subj.id) : {};
    const answeredCount = Object.keys(answers).length;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `subject-card ${subj.color || "cyan"} ${isActive ? "active" : "locked"}`;
    if (!isActive) {
      btn.setAttribute("aria-disabled", "true");
    }

    const statusText = isActive
      ? answeredCount > 0
        ? `ĐÃ LÀM ${fmtNum(answeredCount)}`
        : "BẮT ĐẦU"
      : "SẮP CÓ";

    btn.innerHTML = `
      <span class="subject-symbol">${escapeHtml(subj.code || subj.name.slice(0, 2).toUpperCase())}</span>
      <span>
        <strong>${escapeHtml(subj.name)}</strong>
        <small>${escapeHtml(subj.subtitle || (isActive ? "Sẵn sàng luyện tập" : "Đang chuẩn bị dữ liệu"))}</small>
      </span>
      <b>${statusText}</b>
    `;

    btn.addEventListener("click", () => {
      onSelectSubject(subj.id);
    });

    container.appendChild(btn);
  }
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
