// Netflix-style 4-profile selection screen (person_1 .. person_4)
import { isFirebaseConfigured, PROFILE_DEFINITIONS } from "./firebaseSync.js";
import { escapeHtml } from "./homeView.js";
import { getCachedProfileSummary } from "./state.js";

const AVATAR_SVG = `
  <svg class="profile-avatar-face" viewBox="0 0 120 120" fill="none" aria-hidden="true">
    <circle cx="41" cy="48" r="7.5" fill="rgba(255,255,255,0.95)"/>
    <circle cx="79" cy="48" r="7.5" fill="rgba(255,255,255,0.95)"/>
    <path d="M36 74C44 86 76 86 84 74" stroke="rgba(255,255,255,0.95)" stroke-width="7.5" stroke-linecap="round"/>
  </svg>
`;

export function createProfileViewController({ onSelectProfile, onRenameProfile }) {
  let editingProfileId = null;
  let loadingProfileId = null;

  const screenEl = document.getElementById("profileScreen");
  const gridEl = document.getElementById("profileGrid");
  const hintEl = document.getElementById("profileScreenHint");

  function setLoadingProfile(profileId) {
    loadingProfileId = profileId;
    render();
  }

  function show() {
    editingProfileId = null;
    loadingProfileId = null;
    screenEl.hidden = false;
    document.getElementById("appShell").hidden = true;
    render();
  }

  function hide() {
    screenEl.hidden = true;
    document.getElementById("appShell").hidden = false;
  }

  function render() {
    if (hintEl) {
      hintEl.textContent = isFirebaseConfigured()
        ? "Dữ liệu học tập và tên hồ sơ được đồng bộ thời gian thực qua Firebase Firestore."
        : "Chế độ lưu cục bộ (hãy điền firebase-config.js để đồng bộ Cloud giữa nhiều thiết bị).";
    }

    gridEl.innerHTML = "";

    for (const def of PROFILE_DEFINITIONS) {
      const summary = getCachedProfileSummary(def.id);
      const isEditing = editingProfileId === def.id;
      const isLoading = loadingProfileId === def.id;

      const card = document.createElement("div");
      card.className = `profile-card ${isLoading ? "is-loading" : ""}`;
      card.dataset.profileId = def.id;

      const countText =
        summary.answeredCount > 0
          ? `${summary.answeredCount.toLocaleString("vi-VN")} câu đã làm`
          : "Hồ sơ trống";

      if (isEditing) {
        card.innerHTML = `
          <div class="profile-avatar-wrap" style="--avatar-bg: ${def.gradient}; --avatar-glow: ${def.glow};">
            <div class="profile-avatar">
              ${AVATAR_SVG}
            </div>
          </div>
          <form class="profile-rename-form">
            <input
              type="text"
              class="profile-rename-input"
              maxlength="32"
              value="${escapeHtml(summary.name)}"
              placeholder="${escapeHtml(def.defaultName)}"
              aria-label="Nhập tên mới cho ${escapeHtml(summary.name)}"
            >
            <div class="profile-rename-actions">
              <button type="submit" class="profile-rename-save">Lưu</button>
              <button type="button" class="profile-rename-cancel">Hủy</button>
            </div>
          </form>
        `;

        const form = card.querySelector(".profile-rename-form");
        const input = card.querySelector(".profile-rename-input");
        const cancelBtn = card.querySelector(".profile-rename-cancel");

        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          const nextName = input.value.trim() || def.defaultName;
          editingProfileId = null;
          await onRenameProfile(def.id, nextName);
          render();
        });

        cancelBtn.addEventListener("click", () => {
          editingProfileId = null;
          render();
        });

        input.addEventListener("keydown", (e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            editingProfileId = null;
            render();
          }
        });

        gridEl.appendChild(card);
        requestAnimationFrame(() => {
          input.focus();
          input.select();
        });
        continue;
      }

      card.innerHTML = `
        <button
          type="button"
          class="profile-card-trigger"
          ${loadingProfileId ? "disabled" : ""}
          aria-label="Mở hồ sơ ${escapeHtml(summary.name)}"
        >
          <span class="profile-avatar-wrap" style="--avatar-bg: ${def.gradient}; --avatar-glow: ${def.glow};">
            <span class="profile-avatar">
              ${AVATAR_SVG}
            </span>
            ${isLoading ? `<span class="profile-loading-ring" aria-hidden="true"></span>` : ""}
          </span>
          <strong class="profile-name">${escapeHtml(summary.name)}</strong>
          <small class="profile-meta">${isLoading ? "Đang tải dữ liệu…" : escapeHtml(countText)}</small>
        </button>
        <button
          type="button"
          class="profile-rename-btn"
          ${loadingProfileId ? "disabled" : ""}
          aria-label="Đổi tên ${escapeHtml(summary.name)}"
        >
          Đổi tên
        </button>
      `;

      card.querySelector(".profile-card-trigger").addEventListener("click", () => {
        if (loadingProfileId) return;
        onSelectProfile(def.id);
      });

      card.querySelector(".profile-rename-btn").addEventListener("click", (e) => {
        e.stopPropagation();
        if (loadingProfileId) return;
        editingProfileId = def.id;
        render();
      });

      gridEl.appendChild(card);
    }
  }

  return {
    show,
    hide,
    render,
    setLoadingProfile
  };
}
