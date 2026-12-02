# HoNa Fresh — Nền tảng Thương mại Điện tử B2B Nông sản & Chuỗi lạnh

> **Đồ án môn học:** Lập trình WWW (Java) — Khoa Công nghệ Thông tin, Trường Đại học Công nghiệp TP.HCM (IUH)  
> **Giảng viên hướng dẫn:** TS. Nguyễn Vũ Lâm  
> **Nhóm thực hiện:** Nhóm 04 – DHKTPM19ATT

---

## 1. Giới thiệu đề tài

**HoNa Fresh** là nền tảng thương mại điện tử B2B kết nối trực tiếp **Nhà vườn / Hợp tác xã (Farmer)** và **Thương lái / Doanh nghiệp thu mua (Buyer)**, tích hợp trọn vẹn quy trình:
- **Sàn giao dịch & Đàm phán giá sỉ (RFQ):** Đăng bán lô thu hoạch 3 bậc giá sỉ, tìm kiếm lai (Hybrid Search) kết hợp từ khóa và vector ngữ nghĩa `pgvector`, thương lượng giá theo thời gian thực qua WebSocket STOMP.
- **Hợp đồng B2B & Ký quỹ VietQR:** Chốt hợp đồng điện tử, đặt cọc bảo chứng 30% qua VietQR SePay, nghiệm thu đóng gói tại vườn, tất toán 70% sau ký nhận ePOD và giải ngân ròng cho Nhà vườn; hỗ trợ hủy hợp đồng & bồi thường qua `Spoilage Claims`.
- **Vận tải chuỗi lạnh 2 chặng & Kho lạnh 3D:** Điều phối đội xe bảo ôn thu gom tại rẫy (Inbound) về trạm kho lạnh HoNa, kiểm định KCS/QC (Brix, Nitrat, độ ẩm), quản lý vị trí kho 3D Digital Twin (Three.js) theo nguyên tắc FEFO và giao hàng chặng cuối tới kho Thương lái (Outbound).
- **Giám sát IoT & Ứng dụng hiện trường:** Thu thập dữ liệu nhiệt ẩm từ cảm biến **ESP32-DHT22 (Wokwi)** cảnh báo vượt ngưỡng theo thời gian thực, cùng ứng dụng Android **Hona Fresh Staff** (Capacitor) cho Thủ kho/KCS và Tài xế.

---

## 2. Thành viên Nhóm 04

| STT | MSSV | Họ và tên | Vai trò / Phụ trách chính |
| :---: | :---: | :--- | :--- |
| 1 | `23637071` | **Lê Công Chung** *(Nhóm trưởng)* | Kiến trúc hệ thống, CSDL, Backend Spring Boot, Điều phối vận tải/Kho 3D/IoT, Mobile App & Deploy EC2 |
| 2 | `23633841` | **Lê Hoài Phước Mãi** | Phân hệ Quản trị (Admin), Duyệt lô hàng & Tìm kiếm |
| 3 | `23644821` | **Phạm Nhựt Tân** | Phân hệ Nhà vườn (Farmer), Lô vụ mùa & Trợ lý AI |
| 4 | `23637841` | **Nguyễn Trần Dân Quân** | Phân hệ Thương lái (Buyer), Đàm phán RFQ & Đặt cọc |
| 5 | `23650091` | **Dương Gia Minh** | Xác thực tài khoản (Đăng nhập, Đăng ký, Quên mật khẩu OTP & Google Sign-In) |

---

## 3. Công nghệ sử dụng

- **Frontend:** Next.js `16.4.6` (App Router), React `19.3`, TypeScript `5`, Tailwind CSS `4`, Three.js, `@stomp/stompjs`, `sockjs-client`, Lucide Icons.
- **Backend:** Java `21`, Spring Boot `3.3.4`, Spring Security (JWT + Refresh Token Rotation, Google OAuth2, OTP Email), Spring Data JPA / Hibernate, Flyway (`V1`–`V35`), WebSocket STOMP, SpringDoc OpenAPI (Swagger UI).
- **Database & Cache:** PostgreSQL `16` (`pgvector`), Redis.
- **Mobile & IoT:** Capacitor Android (`Hona-Fresh-Staff.apk`), Wokwi ESP32-DHT22 + LCD 1602 I2C.
- **Tích hợp khác:** Google Gemini API, Cloudinary, SePay VietQR, Docker Compose.

---

## 4. Cấu trúc thư mục dự án

```text
BTL_WebBanRau/
├── frontend/             # Giao diện Web & Mobile Web (Next.js App Router, TypeScript)
├── backend/              # Máy chủ API (Java 21 Spring Boot 3.3.4, JPA, Flyway, WebSocket)
├── mobile/               # Dự án Capacitor đóng gói ứng dụng Android Hona Fresh Staff
├── database/             # Tệp dump SQL chuẩn (hona_fresh_db.sql) khởi tạo & seed dữ liệu mẫu
├── apk-release/          # Tệp cài đặt Android phát hành (Hona-Fresh-Staff.apk)
├── docker-compose.yml    # Khởi chạy PostgreSQL (pgvector) và Redis cục bộ
└── .env.prod.example     # Mẫu biến môi trường triển khai Production
```

---

## 5. Hướng dẫn cài đặt và chạy trên môi trường Local

### Yêu cầu môi trường
- **Java JDK 21** *(bắt buộc theo cấu hình `JavaLanguageVersion.of(21)` trong `backend/build.gradle`)*
- **Node.js (>= 20)** và `npm`
- **Docker Desktop** (chạy PostgreSQL 16 `pgvector` và Redis)
- **Git**

### Bước 1 — Tải mã nguồn
```bash
git clone https://github.com/lechung2k5/WebBanRauXanh.git
cd WebBanRauXanh
```

### Bước 2 — Khởi chạy PostgreSQL (pgvector) và Redis
Mở Docker Desktop và chạy lệnh tại thư mục gốc dự án (tạo sẵn database `webbanrau_db`, user `postgres`, password `password123` tại cổng `5432`, Redis tại cổng `6379`):
```bash
docker compose up -d postgres redis
```

### Bước 3 — Nạp cơ sở dữ liệu mẫu (Seed Database)
Nạp tệp dump chuẩn `database/hona_fresh_db.sql` vào PostgreSQL:

- **Windows (PowerShell):**
  ```powershell
  Get-Content database\hona_fresh_db.sql -Raw | docker exec -i webbanrau_postgres psql -U postgres -d webbanrau_db
  ```
- **Linux / macOS:**
  ```bash
  docker exec -i webbanrau_postgres psql -U postgres -d webbanrau_db < database/hona_fresh_db.sql
  ```

*(Nếu bỏ qua bước nạp tay, khi Backend khởi động lần đầu, Flyway `V1`–`V35` sẽ tự động tạo bảng và nạp dữ liệu mẫu cơ bản.)*

### Bước 4 — Thiết lập biến môi trường cho Backend *(tùy chọn cho AI & VietQR)*
Các cấu hình DB, Redis, JWT, SMTP, Cloudinary và IoT đã có giá trị mặc định trong `backend/src/main/resources/application.properties`. Nếu muốn test đầy đủ **Trợ lý AI / tìm kiếm `pgvector`** và **VietQR SePay**, thiết lập thêm trước khi chạy Backend (tham khảo đầy đủ tại `.env.prod.example`):

- **Windows (PowerShell):**
  ```powershell
  $env:GEMINI_API_KEY="your_gemini_api_key"
  $env:SEPAY_BANK_CODE="MB"
  $env:SEPAY_ACCOUNT_NUMBER="your_bank_account"
  ```
- **Linux / macOS:**
  ```bash
  export GEMINI_API_KEY="your_gemini_api_key"
  export SEPAY_BANK_CODE="MB"
  export SEPAY_ACCOUNT_NUMBER="your_bank_account"
  ```

### Bước 5 — Khởi chạy Backend (Spring Boot `:8080`)
```bash
cd backend
# Windows:
.\gradlew.bat bootRun
# Linux / macOS:
./gradlew bootRun
```
Kiểm tra Swagger UI tại: `http://localhost:8080/api/v1/swagger-ui.html`

### Bước 6 — Cấu hình `frontend/.env.local` và khởi chạy Frontend (`:3000`)
Tạo tệp `frontend/.env.local` (có thể copy từ `frontend/.env.example`):
```env
BACKEND_API_URL=http://localhost:8080/api/v1
APP_ORIGIN=http://localhost:3000
NEXT_PUBLIC_API_URL=http://localhost:8080/api/v1
NEXT_PUBLIC_WS_URL=http://localhost:8080/api/v1/ws-b2b
NEXT_PUBLIC_GOOGLE_CLIENT_ID=your-google-client-id.apps.googleusercontent.com
```
Cài đặt thư viện và chạy Frontend:
```bash
cd frontend
npm install
npm run dev
```

### Bước 7 — Truy cập & Kiểm thử
- **Giao diện Web:** `http://localhost:3000`
- **Swagger API Docs:** `http://localhost:8080/api/v1/swagger-ui.html`
- **Ứng dụng Mobile (Hona Fresh Staff):** Bật giả lập di động (`390x844`) trên trình duyệt hoặc cài trực tiếp `apk-release/Hona-Fresh-Staff.apk` trên Android.
- **Tài khoản mẫu:** Có thể đăng ký mới qua OTP Email hoặc sử dụng tài khoản Thương lái mẫu (`buyer_sg` / `Buyer@123456`).

---

## 6. Hướng dẫn kiểm thử mô phỏng IoT (Wokwi ESP32-DHT22)

- **Link dự án mô phỏng Wokwi:** https://wokwi.com/projects/481739098989405185
- **Thư viện Wokwi:** `DHT sensor library`, `Adafruit Unified Sensor`, `LiquidCrystal I2C`.
- **Các bước kiểm thử:**
  1. Nếu test với Backend Local, mở tunnel HTTPS bằng lệnh:
     ```bash
     cloudflared tunnel --url http://localhost:8080
     ```
  2. Trên Wokwi, mở file code và sửa dòng `const char* SERVER_BASE_URL = "http://54.251.17.236:8080";` thành URL tunnel vừa tạo (không có dấu `/` ở cuối; giữ nguyên nếu test với server EC2). Kiểm tra `IOT_INGEST_KEY = "hona-iot-dev-key-2026"` khớp với `app.iot.ingest-key` của Backend.
  3. Nhấn **Start Simulation (Play)**, kéo thanh trượt nhiệt độ cảm biến `DHT22` vượt ngưỡng an toàn (ví dụ `> 7.0°C`) để quan sát LCD, đèn LED đỏ, còi Buzzer báo động và dữ liệu cảnh báo cập nhật realtime trên Web Quản lý kho / Admin.
