// Dynamic data loader: separates data/ JSON files completely from UI source code
import { getCustomSubjects } from "./state.js";

const subjectCache = new Map();
const yearExamsCache = new Map();
const practiceCache = new Map();
const vocabularyCache = new Map();

export async function loadSubjectsRegistry() {
  const response = await fetch("data/subjects.json", { cache: "no-store" });
  if (!response.ok) {
    throw new Error("Không thể tải tệp cấu hình data/subjects.json");
  }
  const config = await response.json();
  const baseSubjects = Array.isArray(config.subjects) ? config.subjects : [];
  const customSubjects = getCustomSubjects();
  const merged = [...baseSubjects];

  for (const custom of customSubjects) {
    const idx = merged.findIndex((s) => s.id === custom.id);
    if (idx >= 0) {
      merged[idx] = { ...merged[idx], ...custom, status: "active" };
    } else {
      merged.push({ ...custom, status: "active" });
    }
  }

  return {
    ...config,
    subjects: merged
  };
}

export function normalizeQuestion(raw, fallbackIndex = 0) {
  const options = Array.isArray(raw.options)
    ? raw.options.map((opt, idx) => ({
        key: String(opt.key || String.fromCharCode(65 + idx)).trim().toUpperCase(),
        text: String(opt.text ?? "").trim()
      }))
    : [];

  let answerLabels = [];
  if (Array.isArray(raw.answerLabels) && raw.answerLabels.length) {
    answerLabels = raw.answerLabels.map((k) => String(k).trim().toUpperCase()).filter(Boolean);
  } else if (typeof raw.answer === "string" && raw.answer.trim()) {
    answerLabels = raw.answer
      .split(/[,;/\s]+/)
      .map((k) => k.trim().toUpperCase())
      .filter(Boolean);
  }

  const images = [];
  if (Array.isArray(raw.images)) {
    for (const img of raw.images) {
      if (typeof img === "string" && img.trim()) images.push(img.trim());
    }
  } else if (typeof raw.image === "string" && raw.image.trim()) {
    images.push(raw.image.trim());
  }

  const multiSelect = Boolean(raw.multiSelect) || answerLabels.length > 1;
  const needsReview = Boolean(raw.needsReview) || (!answerLabels.length && !raw.unscored);

  return {
    id: raw.id ?? fallbackIndex + 1,
    number: raw.number ?? fallbackIndex + 1,
    sourceId: raw.sourceId || "",
    chapter: raw.chapter ?? 1,
    chapterName: raw.chapterName || `Chương ${raw.chapter ?? 1}`,
    type: raw.type || "multiple_choice",
    selfAssessment: Boolean(raw.selfAssessment),
    audioWord: raw.audioWord || "",
    checklist: Array.isArray(raw.checklist) ? raw.checklist : [],
    question: String(raw.question ?? "").trim(),
    options,
    answer: answerLabels.length ? answerLabels.join(",") : null,
    answerLabels,
    multiSelect,
    needsReview,
    isSupplemental: Boolean(raw.isSupplemental),
    unscored: Boolean(raw.unscored) || !answerLabels.length,
    explanation: String(raw.explanation ?? "").trim(),
    images
  };
}

export function normalizeQuestionBank(raw, subjectMeta = {}) {
  const rawQuestions = Array.isArray(raw.questions) ? raw.questions : Array.isArray(raw) ? raw : [];
  const questions = rawQuestions.map((q, idx) => normalizeQuestion(q, idx));

  // Ensure every question has a unique ID within the bank so answering 1 question never marks others
  const seenIds = new Set();
  for (let i = 0; i < questions.length; i += 1) {
    const q = questions[i];
    let idKey = String(q.id);
    if (seenIds.has(idKey)) {
      if (q.sourceId && !seenIds.has(String(q.sourceId))) {
        idKey = String(q.sourceId);
      } else {
        idKey = `ch${q.chapter}-${idKey}-${i + 1}`;
      }
      q.id = idKey;
    }
    seenIds.add(idKey);
  }

  // Build or normalize chapters
  let chapters = Array.isArray(raw.chapters) && raw.chapters.length
    ? raw.chapters.map((ch) => ({
        id: ch.id,
        name: ch.name || `Chương ${ch.id}`,
        count: ch.count ?? questions.filter((q) => String(q.chapter) === String(ch.id)).length,
        bank: ch.bank || "default",
        sourceChapter: ch.sourceChapter ?? null
      }))
    : [];

  if (!chapters.length) {
    const map = new Map();
    for (const q of questions) {
      const cid = q.chapter;
      if (!map.has(cid)) {
        map.set(cid, { id: cid, name: q.chapterName || `Chương ${cid}`, count: 0, bank: "default" });
      }
      map.get(cid).count += 1;
    }
    chapters = Array.from(map.values());
  }

  const groups = Array.isArray(raw.groups) && raw.groups.length
    ? raw.groups
    : [
        {
          id: "default",
          name: subjectMeta.name ? `Các chương ${subjectMeta.name}` : "Danh sách chương",
          chapterIds: chapters.map((c) => c.id)
        }
      ];

  return {
    title: raw.title || subjectMeta.name || "Ngân hàng câu hỏi",
    source: raw.source || "",
    chapters,
    groups,
    questions
  };
}

export async function loadSubjectBank(subject) {
  if (subjectCache.has(subject.id)) {
    return subjectCache.get(subject.id);
  }

  let raw;
  if (subject.inlineData) {
    raw = subject.inlineData;
  } else if (subject.dataFile) {
    const res = await fetch(subject.dataFile, { cache: "no-store" });
    if (!res.ok) {
      throw new Error(`Không thể tải dữ liệu môn ${subject.name} (${subject.dataFile})`);
    }
    raw = await res.json();
  } else {
    throw new Error(`Môn ${subject.name} chưa có tệp dữ liệu JSON.`);
  }

  const bank = normalizeQuestionBank(raw, subject);

  if (subject.supplementalFile) {
    try {
      const suppRes = await fetch(subject.supplementalFile, { cache: "no-store" });
      if (suppRes.ok) {
        const suppRaw = await suppRes.json();
        const suppBank = normalizeQuestionBank(suppRaw, {
          name: suppRaw.title || "Câu hỏi bổ sung"
        });
        const suppQuestions = suppBank.questions.map((q) => ({
          ...q,
          isSupplemental: true
        }));
        const suppGroups = suppBank.groups.map((g) => ({
          ...g,
          id: g.id || "supplemental",
          name: g.name || "Câu hỏi bổ sung"
        }));
        bank.chapters = [...bank.chapters, ...suppBank.chapters];
        bank.groups = [...bank.groups, ...suppGroups];
        bank.questions = [...bank.questions, ...suppQuestions];
      }
    } catch (err) {
      console.warn("Không thể tải tệp bổ sung:", subject.supplementalFile, err);
    }
  }

  subjectCache.set(subject.id, bank);
  return bank;
}

export async function loadSubjectYearExams(subject) {
  if (!subject.yearExamsFile && !subject.inlineYearExams) {
    return [];
  }
  if (yearExamsCache.has(subject.id)) {
    return yearExamsCache.get(subject.id);
  }

  let raw;
  if (subject.inlineYearExams) {
    raw = subject.inlineYearExams;
  } else {
    const res = await fetch(subject.yearExamsFile, { cache: "no-store" });
    if (!res.ok) return [];
    raw = await res.json();
  }

  const exams = (Array.isArray(raw.exams) ? raw.exams : []).map((ex, idx) => ({
    id: ex.id ?? idx + 1,
    code: ex.code || String(idx + 1).padStart(2, "0"),
    title: ex.title || `Đề thi #${idx + 1}`,
    year: ex.year || "",
    questions: (Array.isArray(ex.questions) ? ex.questions : []).map((q, qIdx) =>
      normalizeQuestion(
        {
          ...q,
          chapter: ex.id ?? idx + 1,
          chapterName: ex.title || `Đề ${ex.code || idx + 1}`
        },
        qIdx
      )
    )
  }));

  yearExamsCache.set(subject.id, exams);
  return exams;
}

export async function loadSubjectPractice(subject) {
  if (!subject.practiceFile) return null;
  if (practiceCache.has(subject.id)) return practiceCache.get(subject.id);
  try {
    const res = await fetch(subject.practiceFile, { cache: "no-store" });
    if (!res.ok) return null;
    const data = await res.json();
    practiceCache.set(subject.id, data);
    return data;
  } catch {
    return null;
  }
}

export async function loadSubjectVocabulary(subject) {
  if (!subject.vocabularyFile) return null;
  if (vocabularyCache.has(subject.id)) return vocabularyCache.get(subject.id);
  try {
    const res = await fetch(subject.vocabularyFile, { cache: "no-store" });
    if (!res.ok) return null;
    const data = await res.json();
    vocabularyCache.set(subject.id, data);
    return data;
  } catch {
    return null;
  }
}

export function isSelectionCorrect(question, selectedKeys) {
  if (!question.answerLabels || !question.answerLabels.length) {
    return false;
  }
  const chosen = [...new Set((selectedKeys || []).map((k) => String(k).toUpperCase()))].sort();
  const expected = [...new Set(question.answerLabels.map((k) => String(k).toUpperCase()))].sort();
  return chosen.length === expected.length && chosen.every((k, i) => k === expected[i]);
}
