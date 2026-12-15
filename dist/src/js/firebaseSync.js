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

function formatFirebaseError(err) {
  const code = err?.code ? String(err.code) : "network-or-sdk-error";
  const message = err?.message ? String(err.message) : String(err || "Unknown Firebase error");
  return { code, message };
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
        try {
          dbInstance = fsMod.initializeFirestore(app, {
            experimentalAutoDetectLongPolling: true
          });
        } catch {
          dbInstance = fsMod.getFirestore(app);
        }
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

export function createCloudSyncManager({
  onStatusChange,
  onProfileSnapshot,
  onProfilesListUpdate
}) {
  let activeUnsubscribe = null;
  let listUnsubscribers = [];
  let pendingWriteCount = 0;
  let writeQueue = Promise.resolve();
  let currentStatus = isFirebaseConfigured()
    ? { state: "idle", text: "Sẵn sàng đồng bộ", errorCode: "", errorMessage: "" }
    : {
        state: "local",
        text: "Lưu cục bộ (chưa gắn Firebase)",
        errorCode: "",
        errorMessage: ""
      };

  function emitStatus(state, text, errorInfo = null) {
    currentStatus = {
      state,
      text,
      errorCode: errorInfo?.code || "",
      errorMessage: errorInfo?.message || ""
    };
    onStatusChange?.(currentStatus);
  }

  function reportError(context, err) {
    const info = formatFirebaseError(err);
    console.error(`[MedQuiz Firebase] ${context} -> ${info.code}: ${info.message}`, err);
    emitStatus("error", `Lỗi Cloud (${info.code})`, info);
    return info;
  }

  function getStatus() {
    return currentStatus;
  }

  // Subscribe directly to the 4 fixed documents: profiles/person_1 .. profiles/person_4
  // (avoids collection list queries so strict document-level Firestore Rules work cleanly)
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

      const profilesMap = {};
      let loadedCount = 0;

      for (const def of PROFILE_DEFINITIONS) {
        const docRef = fs.doc(db, PROFILES_COLLECTION, def.id);
        const unsub = fs.onSnapshot(
          docRef,
          (docSnap) => {
            if (docSnap.exists()) {
              profilesMap[def.id] = docSnap.data();
            } else {
              delete profilesMap[def.id];
            }
            loadedCount += 1;
            onProfilesListUpdate?.({ ...profilesMap });
            if (pendingWriteCount === 0 && loadedCount >= 1) {
              emitStatus("saved", "Đã lưu lên Cloud");
            }
          },
          (err) => {
            reportError(`onSnapshot(profiles/${def.id})`, err);
          }
        );
        listUnsubscribers.push(unsub);
      }
      return true;
    } catch (err) {
      reportError("subscribeProfilesList", err);
      return false;
    }
  }

  function unsubscribeProfilesList() {
    for (const unsub of listUnsubscribers) {
      if (typeof unsub === "function") unsub();
    }
    listUnsubscribers = [];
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
      return { fromCloud: false, exists: false, data: null };
    }

    try {
      emitStatus("syncing", "Đang đồng bộ...");
      const ctx = await ensureFirestore();
      if (!ctx) {
        emitStatus("local", "Lưu cục bộ (chưa gắn Firebase)");
        return { fromCloud: false, exists: false, data: null };
      }

      const { db, fs } = ctx;
      const docRef = fs.doc(db, PROFILES_COLLECTION, def.id);
      const snap = await fs.getDoc(docRef);

      const exists = snap.exists();
      const initialData = exists ? snap.data() : null;

      activeUnsubscribe = fs.onSnapshot(
        docRef,
        (docSnap) => {
          if (!docSnap.exists()) return;
          if (docSnap.metadata.hasPendingWrites || pendingWriteCount > 0) return;
          onProfileSnapshot?.(def.id, docSnap.data());
        },
        (err) => {
          reportError(`active onSnapshot(profiles/${def.id})`, err);
        }
      );

      emitStatus("saved", "Đã lưu lên Cloud");
      return { fromCloud: true, exists, data: initialData };
    } catch (err) {
      const info = reportError(`openProfile(profiles/${def.id})`, err);
      return { fromCloud: false, exists: false, data: null, error: info };
    }
  }

  function writeProfilePatch(profileId, patch) {
    const def = getProfileDefinition(profileId);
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
        const docRef = fs.doc(db, PROFILES_COLLECTION, def.id);
        const firestorePatch = convertPatchForFirestore(
          {
            id: def.id,
            ...patch,
            updatedAt: Date.now()
          },
          fs
        );
        await fs.setDoc(docRef, firestorePatch, { merge: true });
        return true;
      })
      .catch((err) => {
        reportError(`setDoc(profiles/${def.id})`, err);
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
    const ok = await writeProfilePatch(def.id, { name: cleanName });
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
