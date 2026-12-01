# KẾ HOẠCH TRIỂN KHAI: QUẢN LÝ TÀI KHOẢN & KYC (ADMIN), QUẢN LÝ NHÂN SỰ THEO KHO (QUẢN LÝ KHO) VÀ KHÓA TÀI KHOẢN REALTIME

## A. Overview
- **Tên chức năng:** Nâng cấp phân hệ Quản lý Tài khoản & KYC (Admin), Quản lý Nhân sự theo kho (Quản lý kho) và Khóa tài khoản thời gian thực qua WebSocket.
- **Mục tiêu:**
  1. **Cổng Quản trị (Admin – `/admin/users`):** Quản lý toàn bộ mọi loại tài khoản trong hệ thống (Quản trị viên, Quản lý kho, Kế toán, Nhân viên QC/Kho, Tài xế, Nhà vườn, Thương lái, Khách hàng), phân trang đầy đủ, duyệt/từ chối KYC đối tác, và **100% nhãn vai trò phân quyền hiển thị bằng tiếng Việt**.
  2. **Cổng Quản lý kho (Warehouse Manager – `/manager/staff`):** Chỉ hiển thị và cho phép quản lý các nhân sự thuộc **đúng kho của mình** (Kế toán, Nhân viên QC/Kho, Tài xế), có **phân trang** rõ ràng cả phía Backend và Frontend, kiểm soát quyền chặt chẽ ở Backend.
  3. **Khóa tài khoản chi tiết & Force-Logout Realtime:** Khi thực hiện khóa tài khoản (ở cả Admin và Quản lý kho), hiển thị **Modal hỏi lý do khóa**, lưu lý do vào hệ thống, thu hồi phiên đăng nhập và phát sự kiện **WebSocket STOMP** trực tiếp tới phiên đang đăng nhập của người bị khóa để **đăng xuất ngay lập tức kèm thông báo lý do**.
- **Phạm vi nghiệp vụ:** Tách bạch rõ quyền hạn Admin (toàn hệ thống) và Quản lý kho (nội bộ kho phụ trách), đồng thời đảm bảo an toàn phiên làm việc ngay khi tài khoản bị khóa.

---

## B. Current Architecture
- **Frontend:**
  - `frontend/src/app/admin/users/page.tsx`: Trang Tài khoản & KYC của Admin. Hiện đang tải danh sách bằng `getUsersApi()` chưa đồng bộ phân trang từ server, nhãn vai trò còn pha tiếng Anh (`Admin`, `QC Trạm`), chưa có modal lý do khóa và chưa tích hợp đầy đủ thao tác duyệt KYC/cấp nhân sự tại chỗ.
  - `frontend/src/app/manager/staff/page.tsx`: Đang re-export trực tiếp `AdminStaffPage` (`@/app/admin/staff/page`), dẫn đến Quản lý kho có thể chuyển xem tất cả các Hub khác nhau, chưa khóa theo kho của mình và chưa có phân trang.
  - `frontend/src/services/websocketService.ts` & `frontend/src/context/AppContext.tsx`: Đã có hạ tầng STOMP WebSocket (`/ws-b2b`) và quản lý trạng thái `currentUser`, nhưng chưa có kênh lắng nghe trạng thái khóa tài khoản theo `userId`.
- **Backend:**
  - `AdminUserController.java` (`/api/v1/admin/users`): Đã hỗ trợ phân trang `page`, `size`, lọc `role`, `q`, `enabled`, `kyc`, duyệt KYC (`PATCH /{id}/kyc-status`), cấp nhân sự (`/provision`), đổi vai trò (`/role`), khóa/mở khóa (`PATCH /{id}/toggle-status`). Tuy nhiên `toggle-status` chưa nhận `reason` và chưa phát sự kiện WebSocket.
  - `AdminFleetController.java` (`/api/v1/admin/fleet/drivers`): Quản lý `fleet_drivers` theo `warehouseId`, chưa có phân trang trả về và chưa giới hạn `warehouseId` theo tài khoản Quản lý kho đang đăng nhập.
  - `B2bRealtimeService.java`: Chịu trách nhiệm phát sự kiện STOMP (`SimpMessagingTemplate`) tới `/topic/...`.
  - `User.java`: Đang có `enabled` (`boolean`), `kycStatus`, `kycNote`, chưa có trường `lockReason` và `assignedWarehouseId` (hoặc trường mapping kho cho Quản lý kho).

---

## C. Implementation Scope

### 1. Frontend
- **Dự kiến sửa:**
  - `frontend/src/app/admin/users/page.tsx`:
    - Kết nối phân trang trực tiếp với API `GET /api/v1/admin/users?page=...&size=...&role=...&q=...&enabled=...&kyc=...` (hiển thị tổng số trang, nút chuyển trang, số bản ghi/trang).
    - Chuẩn hóa **100% nhãn vai trò tiếng Việt** (VD: `Quản trị viên`, `Quản lý kho`, `Kế toán`, `Nhân viên kiểm định QC`, `Tài xế xe lạnh`, `Nhà vườn / HTX`, `Thương lái`, `Khách hàng`).
    - Bổ sung thao tác duyệt/từ chối KYC trực tiếp trong giao diện Quản lý Tài khoản & KYC.
    - Tích hợp **Modal Khóa tài khoản** (chọn lý do nhanh hoặc nhập lý do chi tiết trước khi xác nhận khóa).
  - `frontend/src/app/admin/staff/page.tsx` & `frontend/src/app/manager/staff/page.tsx`:
    - Nhận biết ngữ cảnh Quản lý kho (`/manager/staff`): tự động khóa bộ lọc kho theo kho của Quản lý kho đang đăng nhập (ẩn/khóa dropdown đổi sang kho khác), chỉ cho phép quản lý nhân sự thuộc 3 nhóm vai trò trong kho (`Kế toán`, `Nhân viên QC/Kho`, `Tài xế`).
    - Bổ sung **phân trang** danh sách nhân viên (VD: 10 nhân viên/trang, gọi API phân trang).
    - Bổ sung nút **Khóa / Mở khóa tài khoản** nhân viên gắn với **Modal nhập lý do khóa** (nếu nhân viên có `userId` liên kết).
  - `frontend/src/components/common/LockAccountModal.tsx` (hoặc component dùng chung trong `components/admin/`):
    - Component Modal dùng chung cho Admin và Quản lý kho khi khóa tài khoản: hiển thị tên/username tài khoản, danh sách lý do gợi ý + ô nhập lý do chi tiết (bắt buộc nhập khi khóa).
  - `frontend/src/services/api.ts` & `frontend/src/services/fleetDispatchApi.ts`:
    - Cập nhật `toggleUserStatusApi(userId, reason?)` gửi body `{ reason }`.
    - Bổ sung API phân trang cho danh sách nhân sự kho và API khóa nhân sự theo kho cho Quản lý kho.
  - `frontend/src/services/websocketService.ts` & `frontend/src/context/AppContext.tsx`:
    - Thêm `subscribeUserAuth(userId, callback)` lắng nghe `/topic/auth/user/${userId}`.
    - Trong `AppContext.tsx` (bọc toàn bộ ứng dụng): khi `currentUser?.id` tồn tại, tự động lắng nghe kênh `/topic/auth/user/${currentUser.id}`. Nếu nhận `action === 'ACCOUNT_LOCKED'`, thực hiện xóa token/session (`logout()`), lưu thông báo khóa + lý do để hiển thị **Popup/Banner thông báo ngay lập tức** và chuyển hướng về `/dang-nhap`.

### 2. Backend
- **Dự kiến sửa:**
  - `backend/src/main/java/com/btl/webbanrau/model/User.java`:
    - Bổ sung trường `lockReason` (`String`, độ dài 500) lưu lý do khóa gần nhất (và xóa khi mở khóa).
    - Bổ sung trường `warehouseId` (`Long`, nullable) để gắn Quản lý kho / Nhân sự với `WarehouseHub` quản lý (tương thích dữ liệu hiện có qua `fleet_drivers` và tên username `qlkho_*`).
  - `backend/src/main/java/com/btl/webbanrau/dto/request/AuthRequests.java`:
    - Thêm DTO `ToggleLockRequest(String reason)` (tùy chọn khi mở khóa, bắt buộc/khuyến nghị khi khóa).
  - `backend/src/main/java/com/btl/webbanrau/service/B2bRealtimeService.java`:
    - Thêm phương thức `notifyUserAccountLocked(Long userId, String reason)` phát sự kiện tới `/topic/auth/user/{userId}`.
  - `backend/src/main/java/com/btl/webbanrau/controller/AdminUserController.java`:
    - Cho phép `PATCH /api/v1/admin/users/{id}/toggle-status` nhận `@RequestBody(required = false) ToggleLockRequest req`, lưu `lockReason`, lưu `AuthAudit` kèm lý do, thu hồi `RefreshToken` (`tokens.revoke(u)`), và khi `enabled == false` gọi `b2bRealtimeService.notifyUserAccountLocked(u.getId(), reason)`.
  - `backend/src/main/java/com/btl/webbanrau/controller/AdminFleetController.java` & `FleetManagementService.java`:
    - Phân quyền & lọc dữ liệu khi người gọi có vai trò `ROLE_WAREHOUSE_MANAGER`: bắt buộc chỉ truy vấn/thêm/sửa/xóa/khóa nhân viên thuộc đúng `warehouseId` của Quản lý kho đó và chỉ với nhóm vai trò nội bộ kho (`ACCOUNTANT`, `WAREHOUSE_QC`, `DRIVER` / `QC_TECH`, `WH_STAFF`, `DISPATCH`).
    - Hỗ trợ tham số phân trang `page`, `size` cho endpoint danh sách nhân sự kho (`GET /api/v1/admin/fleet/drivers/paged` hoặc mở rộng an toàn giữ tương thích ngược).
    - Bổ sung endpoint khóa/mở khóa tài khoản nhân viên dành cho Quản lý kho (`PATCH /api/v1/admin/fleet/drivers/{id}/toggle-lock`) kiểm tra đúng kho sở hữu và phát WebSocket tương tự Admin.
  - `backend/src/main/java/com/btl/webbanrau/security/` (Filter / `AuthService`):
    - Khi user đã bị khóa (`!user.isEnabled()`), mọi request API kế tiếp cũng bị từ chối với mã lỗi rõ ràng kèm lý do khóa (phòng trường hợp mất kết nối WebSocket tạm thời).

### 3. Database
- Bảng `users`:
  - Thêm cột `lock_reason VARCHAR(500)` (nullable).
  - Thêm cột `warehouse_id BIGINT` (nullable, tương thích 100% với dữ liệu hiện có, không ảnh hưởng bản ghi cũ).
- Đảm bảo Spring JPA (`ddl-auto=update`) hoặc migration không làm mất dữ liệu hiện có trên PostgreSQL.

---

## D. API Contract

1. **Lấy danh sách tài khoản phân trang (Admin):**
   - `GET /api/v1/admin/users?page=0&size=10&role=&q=&enabled=&kyc=`
   - Quyền: `ROLE_ADMIN`
   - Response `200`: `{ code: 200, result: { data: User[], totalElements: number, totalPages: number, currentPage: number } }`

2. **Khóa / Mở khóa tài khoản có lý do (Admin):**
   - `PATCH /api/v1/admin/users/{id}/toggle-status`
   - Quyền: `ROLE_ADMIN` (không cho phép khóa chính Admin)
   - Request Body: `{ "reason": "Vi phạm quy trình giao nhận B2B" }` *(bắt buộc khi khóa)*
   - Response `200`: `ApiResponse<UserView>` (trả về `enabled`, `lockReason` mới nhất).
   - Side effect: Thu hồi refresh token + gửi WebSocket tới `/topic/auth/user/{id}`.

3. **Lấy danh sách nhân sự theo kho có phân trang (Admin & Quản lý kho):**
   - `GET /api/v1/admin/fleet/drivers?warehouseId={hubId}&role={role}&q={kw}&page=0&size=10`
   - Quyền: `ROLE_ADMIN` hoặc `ROLE_WAREHOUSE_MANAGER` (nếu là `ROLE_WAREHOUSE_MANAGER`, Backend tự động ép `warehouseId` theo kho của quản lý kho đang đăng nhập).
   - Response `200`: Hỗ trợ trả về danh sách phân trang (hoặc giữ endpoint hiện tại và bổ sung `/drivers/paged` để không phá vỡ dropdown chọn tài xế ở màn hình Điều phối).

4. **Khóa / Mở khóa tài khoản nhân viên trong kho (Quản lý kho & Admin):**
   - `PATCH /api/v1/admin/fleet/drivers/{driverId}/toggle-lock`
   - Quyền: `ROLE_ADMIN` hoặc `ROLE_WAREHOUSE_MANAGER` (chỉ được thao tác nhân viên thuộc kho của mình, thuộc nhóm `Kế toán`, `Nhân viên QC/Kho`, `Tài xế`).
   - Request Body: `{ "reason": "..." }`
   - Side effect: Cập nhật `users.enabled` + `users.lock_reason`, thu hồi refresh token, gửi WebSocket tới `/topic/auth/user/{userId}`.

5. **WebSocket STOMP Event (Server → Client):**
   - Destination: `/topic/auth/user/{userId}`
   - Payload: `{ "action": "ACCOUNT_LOCKED", "userId": 12, "reason": "...", "message": "Tài khoản của bạn đã bị khóa bởi quản trị viên.", "timestamp": 1733030000000 }`

---

## E. Business Flow
1. **Luồng Admin quản lý Tài khoản & KYC:**
   - Admin truy cập `/admin/users` → Xem danh sách phân trang toàn bộ 8 nhóm vai trò (nhãn 100% tiếng Việt) → Lọc theo từ khóa, vai trò, trạng thái hoạt động, trạng thái KYC → Duyệt/Từ chối KYC đối tác hoặc bấm Khóa tài khoản.
2. **Luồng Quản lý kho quản lý nhân sự thuộc kho mình:**
   - Quản lý kho đăng nhập (`qlkho_ductrong`) → Truy cập `/manager/staff` → Hệ thống tự động xác định kho Đức Trọng, khóa phạm vi chỉ hiển thị nhân sự thuộc 3 nhóm (`Kế toán`, `Nhân viên QC/Kho`, `Tài xế`) trong kho Đức Trọng theo từng trang → Cho phép thêm, sửa, phân trang và khóa/mở khóa tài khoản nhân sự trong kho mình.
3. **Luồng Khóa tài khoản & Đăng xuất tức thì:**
   - Admin hoặc Quản lý kho bấm nút **Khóa** → Mở Modal chọn/nhập lý do khóa → Bấm Xác nhận → Backend cập nhật `enabled = false`, lưu `lockReason`, thu hồi Refresh Token và bắn WebSocket tới `/topic/auth/user/{userId}` → Trình duyệt của người bị khóa (ở bất kỳ trang/portal nào) nhận tin nhắn WebSocket → Tự động xóa phiên đăng nhập, chuyển về `/dang-nhap` và hiển thị thông báo nổi rõ lý do tài khoản bị khóa.

---

## F. Implementation Steps
1. **Backend Model & WebSocket:** Thêm `lockReason`, `warehouseId` vào `User.java`, thêm `ToggleLockRequest` và `notifyUserAccountLocked` trong `B2bRealtimeService.java`.
2. **Backend Controllers & Services:**
   - Cập nhật `AdminUserController` nhận lý do khóa và bắn WebSocket.
   - Cập nhật `AdminFleetController` & `FleetManagementService` bổ sung phân trang nhân sự kho, kiểm tra quyền Quản lý kho chỉ thao tác trên đúng kho của mình và bổ sung endpoint khóa/mở khóa nhân sự kho.
3. **Frontend API & WebSocket Global Listener:**
   - Cập nhật `api.ts`, `fleetDispatchApi.ts`, `websocketService.ts` và `AppContext.tsx` (lắng nghe force-logout + hiển thị thông báo kèm lý do tại `/dang-nhap`).
4. **Frontend UI:**
   - Tạo `LockAccountModal.tsx` dùng chung.
   - Cập nhật `frontend/src/app/admin/users/page.tsx` (100% vai trò tiếng Việt, phân trang server-side, duyệt KYC, modal khóa tài khoản).
   - Cập nhật `frontend/src/app/admin/staff/page.tsx` & `frontend/src/app/manager/staff/page.tsx` (giới hạn kho & vai trò cho Quản lý kho, phân trang, nút khóa tài khoản dùng modal lý do).
5. **Kiểm tra tĩnh:** Kiểm tra TypeScript, imports, API contract và luồng phân quyền giữa Frontend – Backend.

---

## G. Risks & Considerations
- **Tương thích ngược API `/admin/fleet/drivers`:** Các màn hình điều phối xe (`inbound-dispatch`, `outbound-dispatch`) đang gọi `GET /admin/fleet/drivers` và kỳ vọng nhận mảng `FleetDriverDto[]`. Do đó cần tạo endpoint phân trang riêng (`/drivers/paged`) hoặc tham số riêng để không làm hỏng các màn hình điều phối hiện có.
- **Mapping kho của Quản lý kho hiện có:** Các tài khoản `qlkho_ductrong`, `qlkho_cuchi` hiện chưa có cột `warehouse_id` trong DB; cần hỗ trợ fallback nhận diện theo `warehouseId` trong `User` (và gán mặc định theo username `qlkho_ductrong` → Hub 2, `qlkho_cuchi` → Hub 1 nếu `warehouseId` đang null).
- **Trình duyệt không kết nối WebSocket kịp:** Ngoài WebSocket force-logout tức thì, Backend vẫn thu hồi Refresh Token và chặn khi JWT access hết hạn hoặc khi gọi API kiểm tra `enabled`.

---

## H. Acceptance Criteria
1. Tại `/admin/users`: Hiển thị đầy đủ mọi loại tài khoản, phân trang mượt mà, **100% tên vai trò là tiếng Việt**, duyệt KYC được và khóa tài khoản có Modal nhập lý do.
2. Tại `/manager/staff`: Quản lý kho chỉ thấy và thao tác được nhân sự (Kế toán, Nhân viên QC/Kho, Tài xế) thuộc **đúng kho của mình**, có phân trang và không thể xem/sửa/khóa nhân sự của kho khác kể cả khi gọi trực tiếp API.
3. Khi tài khoản bị khóa bởi Admin hoặc Quản lý kho: người dùng đang đăng nhập ở tab/trình duyệt khác **bị đăng xuất ngay lập tức** và thấy thông báo hiển thị lý do bị khóa.
