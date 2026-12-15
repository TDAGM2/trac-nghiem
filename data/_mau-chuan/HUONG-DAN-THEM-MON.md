# Hướng dẫn thêm môn học hoặc bộ câu hỏi mới (không cần sửa code)

Toàn bộ dữ liệu câu hỏi được tách hoàn toàn khỏi mã nguồn giao diện và đặt trong thư mục `data/`.

## Cách 1: Thêm môn học mới cố định vào thư mục `data/`

1. **Tạo thư mục cho môn mới** bên trong `data/`, ví dụ: `data/sinh-ly/`.
2. **Sao chép file mẫu** `data/_mau-chuan/subject-questions.template.json` vào `data/sinh-ly/questions.json` và điền câu hỏi của bạn.
   - Nếu có đề thi các năm, sao chép thêm `data/_mau-chuan/year-exams.template.json` vào `data/sinh-ly/year-exams.json`.
   - Nếu câu hỏi có hình ảnh, đặt ảnh trong `data/sinh-ly/images/` và ghi đường dẫn tương đối như `"image": "data/sinh-ly/images/hinh-1.png"`.
3. **Khai báo trong `data/subjects.json`**:
   - Tìm môn tương ứng (hoặc thêm một khối mới vào mảng `"subjects"`), đổi `"status"` thành `"active"` và điền `"dataFile"`:

```json
{
  "id": "sinh-ly",
  "code": "SL",
  "name": "Sinh lý",
  "subtitle": "500 câu • 10 chương",
  "kicker": "NGÂN HÀNG SINH LÝ • 10 CHƯƠNG",
  "color": "blue",
  "status": "active",
  "dataFile": "data/sinh-ly/questions.json",
  "yearExamsFile": "data/sinh-ly/year-exams.json",
  "examConfig": {
    "enabled": true,
    "questionCount": 80,
    "presetCount": 10,
    "title": "Đề thi kết thúc học phần",
    "kicker": "SINH LÝ • THI KẾT THÚC HỌC PHẦN"
  }
}
```

4. **Tải lại trang web** — môn học mới sẽ tự động hiển thị trên Trang chủ, cột chọn môn bên trái, danh sách chương, thanh tiến độ và chức năng tạo đề thi 80 câu.

> **Mẹo:** Các màu thẻ hỗ trợ trong `"color"`: `cyan`, `violet`, `blue`, `green`, `pink`, `orange`, `red`, `gold`.

## Cách 2: Nạp nhanh bộ câu hỏi JSON ngay trên trình duyệt

Bạn cũng có thể bấm vào nút tài khoản/dữ liệu ở góc trên bên phải màn hình → chọn **"Nạp thêm môn học (JSON)"** để chọn trực tiếp file `.json` từ máy tính. Bộ câu hỏi sẽ xuất hiện ngay trong Thư viện môn học và lưu trên trình duyệt của bạn.
