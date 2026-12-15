// Firebase Firestore Cloud Sync for MedQuiz 4-Profile System
import { firebaseConfig } from "../../firebase-config.js";

const FIREBASE_APP_CDN = "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
const FIRESTORE_CDN = "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

export const PROFILES_COLLECTION = "profiles";
export const DELETE_FIELD_SENTINEL = Object.freeze({ __medQuizDeleteField: true });

export const PROFILE_DEFINITIONS = [
  {
    id: "person_1",
    defaultName: "Person 1",
    shortCode: "P1",
    color: "#E50914",
    gradient: "linear-gradient(135deg, #ef233c 0%, #b20710 100%)",
    glow: "rgba(229, 9, 20, 0.45)"
  },
  {
    id: "person_2",
    defaultName: "Person 2",
    shortCode: "P2",
    color: "#0084FF",
    gradient: "linear-gradient(135deg, #2196f3 0%, #0052cc 100%)",
    glow: "rgba(0, 132, 255, 0.45)"
  },
  {
    id: "person_3",
    defaultName: "Person 3",
    shortCode: "P3",
    color: "#1DB954",
    gradient: "linear-gradient(135deg, #22c55e 0%, #0f8a3c 100%)",
    glow: "rgba(29, 185, 84, 0.45)"
  },
  {
    id: "person_4",
    defaultName: "Person 4",
    shortCode: "P4",
    color: "#F59E0B",
    gradient: "linear-gradient(135deg, #f59e0b 0%, #c26100 100%)",
    glow: "rgba(245, 158, 11, 0.45)"
  }
];

export function getProfileDefinition(profileId) {
  return PROFILE_DEFINITIONS.find((p) => p.id === profileId) || PROFILE_DEFINITIONS[0];
}

export function isFirebaseConfigured() {
  if (!firebaseConfig || typeof firebaseConfig !== "object") return false;
  const apiKey = String(firebaseConfig.apiKey || "").trim();
  const projectId = String(firebaseConfig.projectId || "").trim();
  const appId = String(firebaseConfig.appId || "").trim();
  return Boolean(apiKey && projectId && appId);
}

let sdkPromise = null;
let firestoreApi = null;
let dbInstance = null;

async function ensureFirestore() {
  if (!isFirebaseConfigured()) return null;
  if (dbInstance && firestoreApi) return { db: dbInstance, fs: firestoreApi };

  if (!sdkPromise) {
    sdkPromise = Promise.all([import(FIREBASE_APP_CDN), import(FIRESTORE_CDN)])
      .then(([appMod, fsMod]) => {
        const app = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(firebaseConfig);
        dbInstance = fsMod.getFirestore(app);
        firestoreApi = fsMod;
        return { db: dbInstance, fs: firestoreApi };
      })
      .catch((err) => {
        sdkPromise = null;
        throw err;
      });
  }
  return sdkPromise;
}

function convertPatchForFirestore(node, fs) {
  if (node === DELETE_FIELD_SENTINEL) {
    return fs.deleteField();
  }
  if (Array.isArray(node)) {
    return node.map((item) => convertPatchForFirestore(item, fs));
  }
  if (node && typeof node === "object") {
    const out = {};
    for (const [key, val] of Object.entries(node)) {
      if (val === undefined) continue;
      out[key] = convertPatchForFirestore(val, fs);
    }
    return out;
  }
  return node;
}

export function createCloudSyncManager({ onStatusChange, onProfileSnapshot, onProfilesListUpdate }) {
  let activeUnsubscribe = null;
  let listUnsubscribe = null;
  let pendingWriteCount = 0;
  let writeQueue = Promise.resolve();
  let currentStatus = isFirebaseConfigured()
    ? { state: "idle", text: "Sẵn sàng đồng bộ" }
    : { state: "local", text: "Lưu cục bộ (chưa gắn Firebase)" };

  function emitStatus(state, text) {
    currentStatus = { state, text };
    onStatusChange?.(currentStatus);
  }

  function getStatus() {
    return currentStatus;
  }

  async function subscribeProfilesList() {
    unsubscribeProfilesList();
    if (!isFirebaseConfigured()) {
      emitStatus("local", "Lưu cục bộ (chưa gắn Firebase)");
      return false;
    }

    try {
      emitStatus("syncing", "Đang đồng bộ...");
      const ctx = await ensureFirestore();
      if (!ctx) return false;
      const { db, fs } = ctx;
      const colRef = fs.collection(db, PROFILES_COLLECTION);
      listUnsubscribe = fs.onSnapshot(
        colRef,
        (snapshot) => {
          const map = {};
          snapshot.forEach((docSnap) => {
            map[docSnap.id] = docSnap.data();
          });
          onProfilesListUpdate?.(map);
          if (pendingWriteCount === 0) {
            emitStatus("saved", "Đã lưu lên Cloud");
          }
        },
        (err) => {
          console.warn("Firestore profiles list listener warning:", err);
          emitStatus("error", "Không kết nối được Cloud");
        }
      );
      return true;
    } catch (err) {
      console.warn("Failed to initialize Firestore:", err);
      emitStatus("error", "Không kết nối được Cloud");
      return false;
    }
  }

  function unsubscribeProfilesList() {
    if (typeof listUnsubscribe === "function") {
      listUnsubscribe();
      listUnsubscribe = null;
    }
  }

  function unsubscribeActiveProfile() {
    if (typeof activeUnsubscribe === "function") {
      activeUnsubscribe();
      activeUnsubscribe = null;
    }
  }

  async function openProfile(profileId) {
    unsubscribeActiveProfile();
    const def = getProfileDefinition(profileId);

    if (!isFirebaseConfigured()) {
      emitStatus("local", "Lưu cục bộ (chưa gắn Firebase)");
      return { fromCloud: false, data: null };
    }

    try {
      emitStatus("syncing", "Đang đồng bộ...");
      const ctx = await ensureFirestore();
      if (!ctx) {
        emitStatus("local", "Lưu cục bộ (chưa gắn Firebase)");
        return { fromCloud: false, data: null };
      }

      const { db, fs } = ctx;
      const docRef = fs.doc(db, PROFILES_COLLECTION, profileId);
      const snap = await fs.getDoc(docRef);

      let initialData = null;
      if (snap.exists()) {
        initialData = snap.data();
      } else {
        // Auto-create empty document on Firestore if this person hasn't been used yet
        initialData = {
          id: profileId,
          name: def.defaultName,
          answers: {},
          bookmarks: {},
          presets: {},
          yearExams: {},
          lastChapters: {},
          customSubjects: [],
          preferences: {},
          createdAt: Date.now(),
          updatedAt: Date.now()
        };
        await fs.setDoc(docRef, initialData, { merge: true });
      }

      activeUnsubscribe = fs.onSnapshot(
        docRef,
        (docSnap) => {
          if (!docSnap.exists()) return;
          if (docSnap.metadata.hasPendingWrites || pendingWriteCount > 0) return;
          onProfileSnapshot?.(profileId, docSnap.data());
        },
        (err) => {
          console.warn("Firestore active profile snapshot warning:", err);
          emitStatus("error", "Mất kết nối Cloud");
        }
      );

      emitStatus("saved", "Đã lưu lên Cloud");
      return { fromCloud: true, data: initialData };
    } catch (err) {
      console.warn("Error opening profile on Firestore:", err);
      emitStatus("error", "Lỗi đồng bộ Cloud");
      return { fromCloud: false, data: null };
    }
  }

  function writeProfilePatch(profileId, patch) {
    if (!profileId) return Promise.resolve(false);
    if (!isFirebaseConfigured()) {
      emitStatus("local", "Lưu cục bộ (chưa gắn Firebase)");
      return Promise.resolve(false);
    }

    pendingWriteCount += 1;
    emitStatus("syncing", "Đang đồng bộ...");

    writeQueue = writeQueue
      .then(async () => {
        const ctx = await ensureFirestore();
        if (!ctx) return false;
        const { db, fs } = ctx;
        const docRef = fs.doc(db, PROFILES_COLLECTION, profileId);
        const firestorePatch = convertPatchForFirestore(
          {
            id: profileId,
            ...patch,
            updatedAt: Date.now()
          },
          fs
        );
        await fs.setDoc(docRef, firestorePatch, { merge: true });
        return true;
      })
      .catch((err) => {
        console.warn("Firestore write failed:", err);
        emitStatus("error", "Lỗi đồng bộ Cloud");
        return false;
      })
      .finally(() => {
        pendingWriteCount = Math.max(0, pendingWriteCount - 1);
        if (pendingWriteCount === 0 && currentStatus.state !== "error") {
          emitStatus("saved", "Đã lưu lên Cloud");
        }
      });

    return writeQueue;
  }

  async function renameProfile(profileId, newName) {
    const def = getProfileDefinition(profileId);
    const cleanName = String(newName || "").trim().slice(0, 32) || def.defaultName;
    if (!isFirebaseConfigured()) {
      return { name: cleanName, synced: false };
    }
    const ok = await writeProfilePatch(profileId, { name: cleanName });
    return { name: cleanName, synced: ok };
  }

  return {
    getStatus,
    subscribeProfilesList,
    unsubscribeProfilesList,
    unsubscribeActiveProfile,
    openProfile,
    writeProfilePatch,
    renameProfile
  };
}
