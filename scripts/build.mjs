import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const distDir = path.join(root, "dist");

function copyRecursive(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

// Validate data/subjects.json and referenced JSON files before packaging
const registryPath = path.join(root, "data", "subjects.json");
const registry = JSON.parse(fs.readFileSync(registryPath, "utf8"));
if (!Array.isArray(registry.subjects)) {
  throw new Error("data/subjects.json must contain a 'subjects' array");
}
for (const subj of registry.subjects) {
  if (subj.status === "active" && subj.dataFile) {
    const filePath = path.join(root, subj.dataFile);
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
    const count = Array.isArray(parsed.questions) ? parsed.questions.length : 0;
    console.log(`[OK] ${subj.name}: ${count} questions (${subj.dataFile})`);
  }
}

fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(distDir, { recursive: true });

for (const item of ["index.html", "favicon.svg", "firebase-config.js", "src", "data"]) {
  const srcPath = path.join(root, item);
  if (fs.existsSync(srcPath)) {
    copyRecursive(srcPath, path.join(distDir, item));
  }
}

console.log(`Build complete -> ${distDir}`);
