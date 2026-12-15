// ============================================================================
// CẤU HÌNH FIREBASE FIRESTORE CHO MEDQUIZ
// ============================================================================
// Hướng dẫn lấy thông số từ Firebase Console:
// 1. Truy cập https://console.firebase.google.com/ và mở Project của bạn
//    (hoặc bấm "Create a project" để tạo project mới miễn phí).
// 2. Trong trang tổng quan Project, bấm biểu tượng Web (</>) để đăng ký ứng dụng.
// 3. Copy các giá trị trong đối tượng `firebaseConfig` và dán vào bên dưới.
// 4. Vào menu Build -> Firestore Database -> Create database
//    (chọn vị trí gần nhất, ví dụ asia-southeast1, và cấu hình Rules cho phép
//    đọc/ghi trên collection `profiles`).
//
// Lưu ý: Khi các trường dưới đây còn để trống, web vẫn hoạt động bình thường ở
// chế độ lưu cục bộ trên trình duyệt của từng thiết bị.
// ============================================================================

export const firebaseConfig = {
  apiKey: "", // Dán apiKey của bạn vào đây
  authDomain: "", // Ví dụ: "ten-project.firebaseapp.com"
  projectId: "", // Dán projectId của bạn vào đây (bắt buộc để bật Cloud)
  storageBucket: "", // Ví dụ: "ten-project.firebasestorage.app"
  messagingSenderId: "", // Dán messagingSenderId của bạn vào đây
  appId: "" // Dán appId của bạn vào đây (bắt buộc để bật Cloud)
};
