# KẾ HOẠCH HOÀN THIỆN BÁO CÁO ĐỒ ÁN HONA FRESH (CHƯƠNG 3 – CHƯƠNG 5)

## A. Tổng quan (Overview)
- **Tài liệu mục tiêu:** `docs/bao-cao/Bao_cao_HoNa_Fresh_da_hieu_dinh.docx`
- **Tài liệu tham chiếu format trích dẫn:** `docs/bao-cao/thamkhao/HealthApp-BaoCaoKLTN.docx`
- **Tài liệu tham chiếu bố cục Chương 3–5:** `docs/bao-cao/thamkhao/4pdf.net_NguyenTrieuMinh_LamTrungHieu_BaoCaoKLTN (3)_thap_compressed.pdf`
- **Nguồn sơ đồ & đặc tả dự án:** `docs/bao-cao/diagram/`
  - `UCTongHona.drawio.png` (Sơ đồ Use case tổng quát)
  - `specs/UC01..UC13` (13 file `.docx` đặc tả Use Case chuẩn của HoNa Fresh)
  - `activity/ACT01..ACT13.drawio` (13 sơ đồ Activity)
  - `sequence/SEQ01..SEQ13.drawio` (13 sơ đồ Sequence)

---

## B. Đối chiếu hiện trạng & Khoảng trống cần xử lý

1. **Đánh số tài liệu tham khảo & Hyperlink nội bộ (theo `HealthApp-BaoCaoKLTN.docx`):**
   - Trong nội dung dùng trích dẫn dạng `[1]`, `[2]`... bọc trong `<w:hyperlink w:anchor="...">` trỏ thẳng xuống `<w:bookmarkStart>` tại mục tương ứng trong phần **TÀI LIỆU THAM KHẢO**.
   - Hiện tại `Bao_cao_HoNa_Fresh_da_hieu_dinh.docx` đã có `[1]..[17]` (`Nguon_1`..`Nguon_17`); mọi trích dẫn bổ sung ở Chương 3–5 sẽ dùng đúng cơ chế bookmark + internal hyperlink này.

2. **Chương 3 hiện tại trong `Bao_cao_HoNa_Fresh_da_hieu_dinh.docx`:**
   - Mục lục đang còn sót danh sách UC cũ (`UC01_Đặt hàng` ... `UC10_Quản lí khuyến mãi`), trong khi thư mục `diagram/specs/` thực tế có **13 Use Case B2B** chuẩn của HoNa Fresh (`UC01` đến `UC13`):
     - `UC01`: Đăng nhập & Xác thực B2B
     - `UC02`: Đăng ký
     - `UC03`: Tra cứu thông tin nông sản
     - `UC04`: Quản lý đơn hàng sỉ
     - `UC05`: Quản lý lô vụ mùa & bán sỉ
     - `UC06`: Thực hiện vận tải chuỗi lạnh
     - `UC07`: Quản lý tài khoản đối tác
     - `UC08`: Quản lý nhập kho lạnh
     - `UC09`: Kế toán – Quản lý dòng tiền
     - `UC10`: Lấy hàng tại rẫy (Inbound Pickup)
     - `UC11`: Giao hàng (Outbound Delivery)
     - `UC12`: Đàm phán lô hàng (RFQ)
     - `UC13`: Quản lý hợp đồng B2B
   - Cần tổ chức lại Chương 3 theo đúng bố cục mẫu PDF tham khảo:
     - **3.1. Phân tích yêu cầu:** Yêu cầu chức năng theo từng vai trò (Admin, Quản lý kho, Nhân viên Kho/QC, Tài xế, Nhà vườn, Thương lái, Kế toán) & Yêu cầu phi chức năng (Hiệu năng, Bảo mật JWT/OTP, Sẵn sàng, Mở rộng).
     - **3.2. Thiết kế hệ thống:**
       - `3.2.1.` Sơ đồ Use case tổng quát (`UCTongHona.drawio.png`), Bảng danh sách tác nhân, Bảng tổng hợp 13 Use Case.
       - `3.2.2.` Đặc tả chi tiết 13 Use Case (`UC01`–`UC13`): mỗi Use Case gồm **Bảng Đặc tả** (lấy từ `diagram/specs/`) + **Sơ đồ Activity** (`ACT01`–`ACT13`) + **Sơ đồ Sequence** (`SEQ01`–`SEQ13`) + đoạn mô tả luồng thực tế.
       - `3.2.3.` Sơ đồ Lớp (Class Diagram) & mô tả quan hệ các tầng (`Controller`, `Service`, `Repository`, `Entity`).
       - `3.2.4.` Sơ đồ Cơ sở dữ liệu (ERD) & giải thích các cụm bảng chính (Auth/OTP, Product/HarvestLot, RFQ/Contract, Warehouse/IoT, Fleet/ePOD, Accounting).
       - `3.2.5.` Kiến trúc tổng thể hệ thống (Next.js Vercel + Spring Boot EC2 + PostgreSQL/pgvector + Redis + Capacitor Android + Wokwi IoT).

3. **Chương 4 (Hiện thực) & Chương 5 (Kết luận) theo bố cục PDF tham khảo:**
   - **Chương 4:** Bổ sung/chuẩn hóa theo cấu trúc:
     - Môi trường phát triển & cấu hình triển khai (Docker, Vercel, EC2, Software Stack).
     - Mô tả các module chức năng & giao diện chính theo từng phân hệ (Web + Mobile `Hona Fresh Staff` + IoT Wokwi).
     - Chiến lược & bảng kết quả kiểm thử (Unit/Integration/Functional/Process Test theo từng luồng nghiệp vụ B2B thực tế), đánh giá hiệu năng & hạn chế.
   - **Chương 5 (Kết luận):** Kết quả đạt được, hạn chế hiện tại của hệ thống, hướng phát triển tiếp theo.

4. **Kiểm soát văn phong (Tránh đạo văn & AI < 30%):**
   - Viết theo giọng văn kỹ thuật tự nhiên của sinh viên làm đồ án, độ dài câu đa dạng, bám sát tên bảng, endpoint, class và luồng xử lý thực tế trong code HoNa Fresh; tránh câu mở đầu/kết đoạn sáo rỗng kiểu AI.

---

## C. Các bước thực hiện dự kiến
1. Xuất/chuyển đổi 26 file `.drawio` (`ACT01..13`, `SEQ01..13`) sang `.png` (hoặc chèn khung giữ chỗ theo lựa chọn của người dùng).
2. Trích xuất nội dung chuẩn từ 13 file `diagram/specs/UC01..UC13.docx`.
3. Cập nhật mục **Chương 3** trong `Bao_cao_HoNa_Fresh_da_hieu_dinh.docx` với đầy đủ 13 UC, bảng đặc tả, hình Activity/Sequence, mô tả và các mục 3.1–3.2.
4. Chuẩn hóa phần **Chương 4 & Chương 5** (cấu trúc môi trường, kiểm thử, đánh giá, kết luận) và kiểm tra lại toàn bộ **Tài liệu tham khảo + Hyperlink**.
5. Lưu file `.docx` giữ nguyên style/font của tài liệu gốc và hướng dẫn người dùng cập nhật lại Mục lục (Update Field) trong Word.
