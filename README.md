# MedQuiz - Hệ thống trắc nghiệm Y khoa (Hóa sinh)

Ứng dụng web tĩnh (không cần backend), tách biệt hoàn toàn dữ liệu câu hỏi trong thư mục `data/` khỏi mã nguồn giao diện trong `src/`.

## Cấu trúc thư mục

- `index.html` — Trang chính của ứng dụng
- `src/` — Toàn bộ mã nguồn giao diện (`src/css/app.css`, `src/js/*.js`)
- `data/subjects.json` — Tệp cấu hình danh sách môn học (web tự động đọc tệp này)
- `data/hoa-sinh/` — Toàn bộ dữ liệu môn Hóa sinh:
  - `questions.json` (2.132 câu hỏi, 34 chương: PNT + YDS R281)
  - `biochemistry-year-exams.json` (21 đề thi các năm, 1.326 câu hỏi)
  - `images/` (46 hình minh họa công thức hóa sinh)
- `data/_mau-chuan/` — Tệp JSON mẫu chuẩn và hướng dẫn thêm môn học mới (`HUONG-DAN-THEM-MON.md`)
- `dist/` — Thư mục bản build tĩnh sẵn sàng chạy

## Cách build và chạy trên máy tính

Trang web dùng `fetch()` để nạp dữ liệu JSON trong thư mục `data/`, vì vậy cần mở qua một máy chủ tĩnh thay vì nhấp đúp trực tiếp vào `index.html`.

### Build lại thư mục `dist/` (sau khi chỉnh sửa mã nguồn hoặc thêm dữ liệu)

- Nếu có Node.js:
  ```bash
  npm install
  npm run build
  ```
- Nếu dùng Python:
  ```bash
  python scripts/build.py
  ```

### Chạy trang web bằng máy chủ tĩnh

- Với Node.js:
  ```bash
  npx serve dist
  ```
- Với Python 3:
  ```bash
  python -m http.server 8080 --directory dist
  ```
  Sau đó mở trình duyệt tại địa chỉ `http://localhost:8080`.

## Cách thêm môn học hoặc bộ câu hỏi mới

Xem hướng dẫn chi tiết bằng tiếng Việt tại `data/_mau-chuan/HUONG-DAN-THEM-MON.md`.
