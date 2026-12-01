# HƯỚNG DẪN TEST HỆ THỐNG HONA FRESH

## 1. Đường dẫn truy cập

- **Website (Tất cả phân hệ Web):** `https://honafresh.vercel.app/`
- **Trang đăng nhập trực tiếp:** `https://honafresh.vercel.app/dang-nhap`
- **App Mobile Android (`Hona Fresh Staff`):** Cài file `apk-release/Hona-Fresh-Staff.apk`
  - Mở app sẽ vào thẳng màn hình đăng nhập; đăng nhập bằng tài khoản **Nhân viên QC/Kho** hoặc **Tài xế** hệ thống sẽ tự chuyển vào đúng giao diện của role đó.
- **Test giao diện Mobile trên trình duyệt máy tính (nếu không dùng máy Android):**
  - Đăng nhập tại `https://honafresh.vercel.app/dang-nhap` (hệ thống tự điều hướng theo role), hoặc truy cập trực tiếp router sau khi đã đăng nhập đúng role:
    - **Nhân viên QC / Kho:** `https://honafresh.vercel.app/portal/warehouse-qc`
    - **Tài xế:** `https://honafresh.vercel.app/portal/driver`
  - Nhấn `F12` → `Ctrl + Shift + M` trên Chrome/Edge để bật chế độ giả lập màn hình điện thoại cho giống giao diện app.

---

## 2. Danh sách tài khoản test theo phân hệ

| Phân hệ / Vai trò | Tài khoản (Username) | Mật khẩu | Router sau khi đăng nhập |
| :--- | :--- | :--- | :--- |
| **Quản trị viên (Admin)** | `admin` | `Admin@123456` | `/admin/dashboard` |
| **Quản lý kho (Hub Đức Trọng)** | `qlkho_ductrong` | `Manager@123456` | `/manager/dashboard` |
| **Kế toán (Accountant)** | `kto_dt_01` | `Ketoan@123456` | `/admin/accounting` |
| **Nhà vườn (Farmer)** | `farmer_sg` | `Farmer@123456` | `/portal/farmer` |
| **Thương lái (Buyer)** | `buyer_sg` | `Buyer@123456` | `/portal/buyer` |
| **Nhân viên Kho / QC (Mobile/Web)** | `qc_tram1` | `Staff@123456` | `/portal/warehouse-qc` |
| **Tài xế xe lạnh (Mobile/Web)** | `driver_tms` | `Driver@123456` | `/portal/driver` |

> **Lưu ý về tài khoản nhân viên khác:**
> Nếu muốn test bằng tài khoản **Tài xế** hoặc **Nhân viên QC/Kho** khác, hãy đăng nhập bằng tài khoản Quản lý kho (`qlkho_ductrong` / `Manager@123456`) → vào mục **Quản lý nhân sự** (`/manager/staff`). Tại đây bạn có thể **Thêm nhân viên mới** hoặc bấm **Chỉnh sửa** trên nhân viên sẵn có để **cập nhật mật khẩu mới**, rồi dùng tài khoản đó đăng nhập lại để test.

---

## 3. Các chức năng cần test theo từng phân hệ

### A. Nhà vườn (`farmer_sg`) — `/portal/farmer`
1. Cập nhật thông tin hồ sơ vườn trồng, chứng nhận VietGAP/GlobalGAP, địa chỉ vườn.
2. Đăng bán lô hàng vụ mùa mới (chọn sản phẩm, sản lượng, giá sàn, ngày thu hoạch) và chỉnh sửa sản lượng còn lại.
3. Tiếp nhận yêu cầu báo giá / thương lượng (RFQ) từ Thương lái, gửi phản hồi giá và xác nhận chốt hợp đồng B2B.
4. Theo dõi lịch xe lạnh đến thu gom tại vườn và đối soát thanh toán.

### B. Thương lái (`buyer_sg`) — `/portal/buyer`
1. Tìm kiếm, lọc nguồn cung nông sản theo danh mục / lô hàng trên sàn B2B.
2. Tạo yêu cầu báo giá (RFQ), thương lượng trực tiếp với Nhà vườn và chat realtime.
3. Ký hợp đồng B2B, thực hiện đặt cọc / thanh toán đơn hàng.
4. Theo dõi trạng thái giao hàng, vị trí xe lạnh và xác nhận nhận hàng.

### C. Quản lý kho (`qlkho_ductrong`) — `/manager/dashboard`
1. **Quản lý nhân sự (`/manager/staff`):**
   - Thêm mới nhân viên Kho/QC hoặc Tài xế.
   - Chỉnh sửa thông tin và đổi mật khẩu tài khoản nhân viên.
2. **Điều phối thu gom tại vườn (`/manager/inbound-dispatch`):**
   - Xem các hợp đồng/lô hàng cần thu gom, tạo chuyến thu gom, gán xe tải lạnh và tài xế (`driver_tms`).
3. **Quản lý kho & QC (`/manager/warehouses`, `/manager/qc`):**
   - Theo dõi tồn kho theo Hub/Zone/Bin và cảnh báo nhiệt độ – độ ẩm kho lạnh.
4. **Điều phối giao hàng (`/manager/outbound-dispatch`):**
   - Lập chuyến giao hàng Outbound tới kho/địa chỉ của Thương lái và theo dõi bản đồ đội xe.

### D. Nhân viên Kho / QC (`qc_tram1`) — App `Hona Fresh Staff` hoặc `/portal/warehouse-qc`
1. **Tab Tiếp nhận (Receiving):**
   - Xác nhận chuyến xe thu gom đã về tới kho Hub.
   - Nhập tổng khối lượng/kiện thực nhận, phân bổ vào Zone lạnh & Bin lưu trữ.
   - In nhãn / quét mã QR thùng hàng.
2. **Tab Kiểm định (QC):**
   - Kiểm tra lô hàng, nhập các chỉ số chất lượng (Brix, Nitrate, an toàn thuốc BVTV) và đánh giá **Đạt (PASS)** hoặc **Không đạt (FAIL)**.
3. **Tab Xuất kho (Outbound):**
   - Kiểm tra và xác nhận xuất hàng cho tài xế đi giao đơn B2B.

### E. Tài xế (`driver_tms`) — App `Hona Fresh Staff` hoặc `/portal/driver`
1. **Chế độ Thu gom (Inbound):**
   - Nhận chuyến thu gom được Quản lý kho phân công.
   - Chụp/tải ảnh kiểm tra xe lạnh trước khi xuất bến.
   - Tại điểm vườn: cập nhật số lượng thực tế bốc lên xe, chụp ảnh ePOD hoặc báo sự cố nếu có, xác nhận hoàn thành chuyến về kho.
2. **Chế độ Giao hàng (Outbound):**
   - Nhận chuyến giao hàng từ kho tới Thương lái.
   - Chụp ảnh xếp hàng lên xe trước khi rời kho, cập nhật trạng thái giao hàng và chụp ảnh ePOD bàn giao thành công.

### F. Kế toán (`kto_dt_01`) — `/admin/accounting`
1. Kiểm tra danh sách giao dịch thanh toán, đặt cọc và giải ngân hợp đồng B2B.
2. Xem bút toán sổ cái (GL Journal Entries), công nợ phải thu / phải trả và quyết toán cho Nhà vườn.

### G. Quản trị viên (`admin`) — `/admin/dashboard`
1. Xem tổng quan thống kê toàn hệ thống.
2. Quản lý người dùng, danh mục, sản phẩm, kho Hub và theo dõi dữ liệu cảm biến kho lạnh IoT (`/admin/iot`).

### H. Test hệ thống IoT Kho Lạnh (Wokwi ESP32 + DHT22)
- **Link project Wokwi:** https://wokwi.com/projects/481739098989405185
- **Cấu hình trong code `.ino` (kiểm tra trước khi chạy):**
  - `SERVER_BASE_URL`: `"http://54.251.17.236:8080"` *(hoặc `"https://54-251-17-236.sslip.io"`)*
  - `IOT_INGEST_KEY`: `"hona-iot-dev-key-2026"`
  - `HUB_ID`: `2` (Hub Đức Trọng), `ZONE_CODE`: `"ZONE-A"`, `DEVICE_ID`: `"WOKWI-ESP32-DHT22-01"`
- **Các bước test:**
  1. Mở link Wokwi ở trên và bấm nút **Start Simulation** (nút Play màu xanh).
  2. Quan sát **Serial Monitor** bên dưới: thấy `WiFi da ket noi!` và các dòng `Gui du lieu: ...` kèm `HTTP 200 -> ...` là mạch đã kết nối thành công với Backend trên EC2.
  3. Bấm trực tiếp vào cảm biến **DHT22** trên sơ đồ mạch để kéo thanh trượt **Temperature** (Nhiệt độ) và **Humidity** (Độ ẩm):
     - **Ngưỡng bình thường:** Màn hình LCD 16x2 hiển thị `DAT`, đèn LED cảnh báo tắt, còi im lặng.
     - **Vượt ngưỡng (tạo cảnh báo):** Kéo nhiệt độ/độ ẩm vượt ngưỡng chuẩn của `ZONE-A` → Server trả về `"alert":true`, **LCD hiện `CANHBAO`**, **đèn LED đỏ (GPIO 2) bật sáng** và **còi Buzzer (GPIO 4) phát tiếng bíp**.
  4. Kiểm tra dữ liệu đồng bộ trên Web:
     - Đăng nhập **Quản lý kho (`qlkho_ductrong`)** → `/manager/warehouses` (chọn Hub 2 - `ZONE-A`) để xem nhiệt độ/độ ẩm và cảnh báo cập nhật realtime.
     - Hoặc đăng nhập **Admin (`admin`)** → `/admin/iot` để xem lịch sử log cảm biến `WOKWI-ESP32-DHT22-01`.

---

## 4. Lưu ý nhanh khi test
- **Test song song nhiều tài khoản trên 1 máy tính:** Do phiên đăng nhập lưu trên trình duyệt, muốn mở cùng lúc 2 vai trò (ví dụ vừa mở Quản lý kho vừa mở Tài xế trên web) thì mở thêm **Cửa sổ ẩn danh (Incognito)** cho vai trò thứ 2.
- **Nếu giao diện web chưa cập nhật bản mới:** Nhấn `Ctrl + Shift + R` để tải lại bỏ qua cache trình duyệt.
- **Trên App Mobile (`Hona Fresh Staff`):** Khi muốn đổi sang tài khoản khác (ví dụ từ `qc_tram1` sang `driver_tms`), bấm nút **Đăng xuất** trong app rồi đăng nhập bằng tài khoản mới.
