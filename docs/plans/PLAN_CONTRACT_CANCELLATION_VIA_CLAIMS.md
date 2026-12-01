# KẾ HOẠCH TRIỂN KHAI: HỦY HỢP ĐỒNG B2B QUA KHIẾU NẠI SỰ CỐ (CLAIMS)

## A. Overview
- **Tên chức năng:** Yêu cầu & Phê duyệt Hủy Hợp Đồng B2B thông qua hệ thống Khiếu nại / Sự cố (`spoilage_claims`).
- **Mục tiêu:** Cho phép **Nhà vườn (Farmer)** hoặc **Thương lái (Buyer)** chủ động gửi yêu cầu hủy hợp đồng kèm lý do khi có sự cố phát sinh giữa quá trình thực hiện hợp đồng; **Admin** hoặc **Quản lý kho** tiếp nhận yêu cầu trong mục Sự cố / Tranh chấp, quyết định chính sách tiền cọc 30% Escrow và thực hiện hủy hợp đồng đồng bộ toàn hệ thống.
- **Phạm vi nghiệp vụ (Quy tắc tiền cọc):**
  - Khi **Buyer** gửi yêu cầu hủy hợp đồng: Admin / Quản lý kho có quyền chọn **Mất cọc (0% hoàn trả)** hoặc **Hoàn cọc 20%** (tính trên số tiền cọc 30% Buyer đã nộp).
  - Khi **Farmer** gửi yêu cầu hủy hợp đồng: Bắt buộc **Hoàn cọc 100%** (toàn bộ số tiền cọc 30% đã nộp) lại cho Buyer.
  - Trường hợp hợp đồng chưa đặt cọc (`WAITING_DEPOSIT` / `AGREED`): Số tiền cọc đã nộp = 0đ, khi duyệt hủy sẽ chuyển thẳng hợp đồng sang `CANCELLED` và hoàn trả sản lượng lô.
- **Kết quả mong muốn:** Quy trình hủy minh bạch, bảo vệ quyền lợi hai bên, đồng bộ trạng thái giữa Hợp đồng – Lô hàng – Chuyến xe – Bút toán Kế toán – Thông báo Realtime.

---

## B. Current Architecture
- **Database:**
  - Bảng `spoilage_claims` lưu các khiếu nại/sự cố gắn với `contract_id`, `status` (`OPEN`, `DISMISSED`, `COMPENSATED`, `REFUNDED`), `liable_party`, `compensation_amount`, `resolution_note`, `resolution_ref`.
  - Bảng `b2b_contracts` lưu `status`, `fulfillment_status`, `deposit_status`, `deposit_received`, `refund_amount`, `offered_weight_kg`, `lot_id`.
- **Backend:**
  - `AdminBusinessController` (`/admin/claims`, `/admin/contracts/{id}/resolve-dispute`) & `AdminBusinessService.claims()`, `claim()`, `resolve()`.
  - `BuyerController` (`/buyer/claims`) & `BuyerWorkflowService.createClaim()`, `claims()`.
  - `FarmerController` & `FarmerService` (chưa có endpoint gửi yêu cầu hủy/sự cố).
- **Frontend:**
  - `frontend/src/app/admin/contracts/page.tsx` (dùng chung cho cả `/admin/contracts` và `/manager/contracts` thông qua `basePath`): đã có bảng `Biên Bản Tranh Chấp & Bồi Thường (claims)` nhưng chưa có giao diện xử lý `CANCEL_REQUEST` theo từng chính sách hoàn cọc.
  - `frontend/src/components/buyer/BuyerManagementConsole.tsx`: chưa có nút gửi yêu cầu hủy hợp đồng qua khiếu nại sự cố.
  - `frontend/src/app/portal/farmer/page.tsx`: chưa có nút gửi yêu cầu hủy hợp đồng qua khiếu nại sự cố.

---

## C. Implementation Scope

### Database
- Tận dụng bảng `spoilage_claims` hiện có, bổ sung thêm các cột nullable (qua Flyway migration mới hoặc `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`):
  - `claim_type VARCHAR(30) DEFAULT 'SPOILAGE'` (`'SPOILAGE'` | `'CANCEL_REQUEST'`)
  - `requested_by_role VARCHAR(20)` (`'BUYER'` | `'FARMER'` | `'ADMIN'`)
  - `refund_policy VARCHAR(30)` (`'FORFEIT_0'` | `'PARTIAL_20'` | `'FULL_100'`)
- Rủi ro dữ liệu hiện có: Các bản ghi `spoilage_claims` cũ tự động nhận `claim_type = 'SPOILAGE'`, không ảnh hưởng dữ liệu đang vận hành.

### Backend
- **Files dự kiến sửa:**
  1. `backend/src/main/java/com/btl/webbanrau/controller/BuyerController.java`
  2. `backend/src/main/java/com/btl/webbanrau/service/BuyerWorkflowService.java`
  3. `backend/src/main/java/com/btl/webbanrau/controller/FarmerController.java`
  4. `backend/src/main/java/com/btl/webbanrau/service/FarmerService.java`
  5. `backend/src/main/java/com/btl/webbanrau/controller/AdminBusinessController.java`
  6. `backend/src/main/java/com/btl/webbanrau/service/AdminBusinessService.java`
  7. Migration SQL mới trong `backend/src/main/resources/db/migration/` (bổ sung cột cho `spoilage_claims`).
- **Chi tiết xử lý:**
  - Tạo DTO/Request nhận lý do hủy (`reason`) và kiểm tra quyền sở hữu hợp đồng của Buyer / Farmer.
  - Không cho gửi yêu cầu hủy mới nếu hợp đồng đã ở trạng thái `CANCELLED`, `SETTLED`, `COMPLETED` hoặc đang có một khiếu nại/yêu cầu hủy `OPEN`.
  - Tại `AdminBusinessController`: kiểm tra quyền `@PreAuthorize("hasAnyRole('ADMIN', 'WAREHOUSE_MANAGER')")` cho `claims()` và `resolve(...)`.
  - Tại `AdminBusinessService.resolve(...)`: bổ sung xử lý `action = "APPROVE_CANCEL"` (và giữ tương thích với `DISMISS` để từ chối yêu cầu hủy):
    - Đọc `requested_by_role` từ `spoilage_claims`.
    - Nếu `FARMER` yêu cầu: bắt buộc `refundPolicy = "FULL_100"`, tính `refundAmount = deposit_received` (100% tiền cọc đã nhận).
    - Nếu `BUYER` yêu cầu: cho phép chọn `FORFEIT_0` (`refundAmount = 0`) hoặc `PARTIAL_20` (`refundAmount = deposit_received * 0.20`, làm tròn VND).
    - Cập nhật `b2b_contracts`: `status = 'CANCELLED'`, `fulfillment_status = 'CANCELLED'`, `refund_amount = refundAmount`, `deposit_status` (`REFUNDED` / `PARTIAL_REFUNDED` / `FORFEITED` nếu đã cọc).
    - Hoàn trả `offered_weight_kg` vào `harvest_lots` (nếu hợp đồng trước đó đã trừ sản lượng).
    - Hủy các bản ghi `shipments` / `pickup_trip_stops` / `outbound_delivery_stops` chưa hoàn thành của hợp đồng.
    - Sinh bút toán kế toán `gl_journal_entries` tương ứng số tiền hoàn cọc (nếu `refundAmount > 0`).
    - Cập nhật `spoilage_claims.status = 'REFUNDED'` (hoặc `'CANCELLED_APPROVED'` / `'FORFEITED'`), lưu `refund_policy`, `resolution_note`, `resolution_ref`.
    - Bắn thông báo WebSocket realtime (`b2bRealtimeService.notifyContractUpdated("CONTRACT_CANCELLED", ...)`) tới cả Farmer & Buyer.

### Frontend
- **Files dự kiến sửa:**
  1. `frontend/src/services/api.ts` (hoặc `farmerApi.ts`): thêm hàm gọi API `requestBuyerContractCancelApi` và `requestFarmerContractCancelApi`, `resolveAdminContractDisputeApi`.
  2. `frontend/src/components/buyer/BuyerManagementConsole.tsx`: thêm nút **"Yêu cầu hủy hợp đồng"** trên card/bảng hợp đồng (ẩn khi đã `CANCELLED` / `SETTLED` / `COMPLETED`) + Modal nhập lý do hủy + hiển thị badge nếu hợp đồng đang có yêu cầu hủy `OPEN`.
  3. `frontend/src/app/portal/farmer/page.tsx`: thêm nút **"Yêu cầu hủy hợp đồng"** trên card hợp đồng + Modal nhập lý do hủy + hiển thị trạng thái chờ duyệt hủy.
  4. `frontend/src/app/admin/contracts/page.tsx`: nâng cấp bảng **Biên Bản Tranh Chấp & Sự Cố** hiển thị badge `Yêu cầu hủy từ Buyer` / `Yêu cầu hủy từ Farmer` và thêm Modal **"Tiếp nhận & Duyệt hủy hợp đồng"**:
     - Nếu là đơn từ **Farmer**: khóa lựa chọn mặc định **Hoàn 100% cọc cho Buyer**.
     - Nếu là đơn từ **Buyer**: cho Admin/Quản lý kho chọn **Mất cọc (0%)** hoặc **Hoàn cọc 20%**.
     - Hỗ trợ nút **Từ chối yêu cầu hủy** (`DISMISS`).

---

## D. API Contract

1. **Buyer gửi yêu cầu hủy hợp đồng**
   - `POST /api/v1/buyer/contracts/{id}/cancel-request` (`ROLE_BUYER`)
   - Body: `{ "reason": "string (bắt buộc)" }`
   - Response `200`: `{ "code": 200, "message": "Đã gửi yêu cầu hủy hợp đồng tới Ban Quản Trị", "result": { ...claimRow } }`
   - Error `400` / `409`: Hợp đồng đã hủy/quyết toán hoặc đã có yêu cầu đang mở.

2. **Farmer gửi yêu cầu hủy hợp đồng**
   - `POST /api/v1/farmer/contracts/{id}/cancel-request` (`ROLE_FARMER`)
   - Body: `{ "reason": "string (bắt buộc)" }`
   - Response `200`: `{ "code": 200, "message": "Đã gửi yêu cầu hủy hợp đồng tới Ban Quản Trị", "result": { ...claimRow } }`

3. **Admin / Quản lý kho xử lý yêu cầu hủy**
   - `POST /api/v1/admin/contracts/{id}/resolve-dispute` (`ROLE_ADMIN`, `ROLE_WAREHOUSE_MANAGER`)
   - Body:
     ```json
     {
       "claimId": 123,
       "action": "APPROVE_CANCEL", // hoặc "DISMISS"
       "refundPolicy": "FORFEIT_0", // "FORFEIT_0" | "PARTIAL_20" (Buyer) | "FULL_100" (Farmer)
       "reference": "REF-CANCEL-001",
       "note": "Ghi chú quyết định xử lý"
     }
     ```
   - Response `200`: `{ "code": 200, "message": "Đã xử lý yêu cầu hủy hợp đồng", "result": null }`

---

## E. Business Flow
1. **Buyer** hoặc **Farmer** mở chi tiết/danh sách hợp đồng -> bấm **"Yêu cầu hủy hợp đồng"** -> nhập lý do -> gửi lên Backend.
2. Backend kiểm tra quyền sở hữu & trạng thái hợp đồng -> tạo bản ghi trong `spoilage_claims` (`claim_type = 'CANCEL_REQUEST'`, `status = 'OPEN'`, `requested_by_role = 'BUYER'|'FARMER'`) -> thông báo realtime.
3. **Admin** hoặc **Quản lý kho** vào `/admin/contracts` (hoặc `/manager/contracts`) -> mục **Biên Bản Tranh Chấp & Sự Cố** -> bấm **"Xử lý hủy"** trên bản ghi đang `OPEN`.
4. Giao diện hiển thị rõ bên gửi yêu cầu & số tiền cọc đã nộp:
   - Nếu từ **Farmer**: mặc định **Hoàn 100% cọc cho Buyer**.
   - Nếu từ **Buyer**: chọn **Mất cọc (0%)** hoặc **Hoàn 20% cọc**.
   - Hoặc bấm **Từ chối yêu cầu hủy (`DISMISS`)** để hợp đồng tiếp tục chạy.
5. Khi xác nhận hủy (`APPROVE_CANCEL`), Backend chạy trong `@Transactional`: cập nhật hợp đồng sang `CANCELLED`, lưu `refund_amount`, hoàn trả sản lượng lô, hủy chuyến thu gom/giao hàng chưa hoàn thành, ghi bút toán kế toán và bắn WebSocket cập nhật tức thì cho Farmer & Buyer.

---

## F. Implementation Steps
1. Tạo Flyway migration bổ sung `claim_type`, `requested_by_role`, `refund_policy` cho bảng `spoilage_claims`.
2. Cập nhật Backend: `BuyerController` + `BuyerWorkflowService`, `FarmerController` + `FarmerService` (tạo `cancel-request`).
3. Cập nhật Backend: `AdminBusinessController` + `AdminBusinessService.resolve` (phân quyền `WAREHOUSE_MANAGER`, xử lý `APPROVE_CANCEL` với `FORFEIT_0` / `PARTIAL_20` / `FULL_100`, hoàn sản lượng, hủy chuyến xe, bút toán hoàn cọc, WebSocket).
4. Cập nhật Frontend API helpers (`api.ts`, `farmerApi.ts`).
5. Cập nhật UI nút & modal **"Yêu cầu hủy hợp đồng"** ở `BuyerManagementConsole.tsx` và `portal/farmer/page.tsx`.
6. Cập nhật UI bảng & modal xử lý yêu cầu hủy ở `admin/contracts/page.tsx`.
7. Kiểm tra tĩnh toàn bộ luồng & `git diff` trước khi bàn giao.

---

## G. Risks & Considerations
- **Tính toàn vẹn tài chính:** Chỉ tính hoàn 20% hoặc 100% dựa trên `deposit_received` thực tế đã thu (nếu hợp đồng chưa cọc thì `refundAmount = 0`).
- **Xung đột chuyến xe đang chạy:** Nếu hợp đồng đã gán vào `pickup_trip_stops` / `outbound_delivery_stops`, cần hủy/cập nhật trạng thái điểm dừng đó để tài xế không đi lấy đơn đã hủy.
- **Bảo mật & Phân quyền:** Kiểm tra chặt chẽ hợp đồng thuộc đúng `buyer_id` hoặc `farmer_id` đang đăng nhập; chỉ `ADMIN` hoặc `WAREHOUSE_MANAGER` mới được duyệt hủy.

---

## H. Acceptance Criteria
- [ ] Buyer và Farmer đều có nút **"Yêu cầu hủy hợp đồng"** trên hợp đồng đang thực hiện, bắt buộc nhập lý do.
- [ ] Yêu cầu xuất hiện ngay trong bảng **Biên Bản Tranh Chấp & Sự Cố** của Admin và Quản lý kho.
- [ ] Khi hủy yêu cầu từ **Buyer**, Admin/Quản lý kho chọn được **Mất cọc (0%)** hoặc **Hoàn cọc 20%** và hệ thống tính đúng số tiền `refund_amount`.
- [ ] Khi hủy yêu cầu từ **Farmer**, hệ thống hoàn **100% cọc** cho Buyer.
- [ ] Hợp đồng sau khi duyệt hủy chuyển sang `CANCELLED`, tự động hoàn sản lượng lô, hủy chuyến vận chuyển liên quan và cập nhật realtime trên cả 3 cổng (Admin/Kho, Farmer, Buyer).
