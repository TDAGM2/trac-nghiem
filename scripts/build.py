import json
import os
import shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, "dist")


def main():
    registry_path = os.path.join(ROOT, "data", "subjects.json")
    with open(registry_path, "r", encoding="utf-8") as f:
        registry = json.load(f)

    subjects = registry.get("subjects", [])
    if not isinstance(subjects, list):
        raise SystemExit("data/subjects.json must contain a 'subjects' list")

    for subj in subjects:
        if subj.get("status") == "active" and subj.get("dataFile"):
            data_path = os.path.join(ROOT, subj["dataFile"])
            with open(data_path, "r", encoding="utf-8") as f:
                parsed = json.load(f)
            q_count = len(parsed.get("questions", []))
            print(f"[OK] {subj['name']}: {q_count} questions ({subj['dataFile']})")
        if subj.get("status") == "active" and subj.get("supplementalFile"):
            s_path = os.path.join(ROOT, subj["supplementalFile"])
            with open(s_path, "r", encoding="utf-8") as f:
                sparsed = json.load(f)
            print(f"[OK] {subj['name']} supplemental: {len(sparsed.get('questions', []))} questions ({subj['supplementalFile']})")
        if subj.get("status") == "active" and subj.get("yearExamsFile"):
            y_path = os.path.join(ROOT, subj["yearExamsFile"])
            with open(y_path, "r", encoding="utf-8") as f:
                yparsed = json.load(f)
            print(f"[OK] {subj['name']} year exams: {len(yparsed.get('exams', []))} exams")
        if subj.get("status") == "active" and subj.get("practiceFile"):
            p_path = os.path.join(ROOT, subj["practiceFile"])
            with open(p_path, "r", encoding="utf-8") as f:
                pparsed = json.load(f)
            print(f"[OK] {subj['name']} practice: {pparsed.get('checklistCount', 0)} checklists ({subj['practiceFile']})")
        if subj.get("status") == "active" and subj.get("vocabularyFile"):
            v_path = os.path.join(ROOT, subj["vocabularyFile"])
            with open(v_path, "r", encoding="utf-8") as f:
                vparsed = json.load(f)
            v_total = sum(len(u.get("cards", [])) for u in vparsed.get("units", []))
            print(f"[OK] {subj['name']} vocabulary: {v_total} cards ({subj['vocabularyFile']})")

    if os.path.exists(DIST):
        shutil.rmtree(DIST)
    os.makedirs(DIST, exist_ok=True)

    for item in ["index.html", "favicon.svg", "firebase-config.js", "src", "data"]:
        src = os.path.join(ROOT, item)
        dst = os.path.join(DIST, item)
        if os.path.isdir(src):
            shutil.copytree(src, dst)
        elif os.path.isfile(src):
            shutil.copy2(src, dst)

    print(f"Build complete -> {DIST}")


if __name__ == "__main__":
    main()
