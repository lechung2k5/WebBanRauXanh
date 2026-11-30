# KẾ HOẠCH TRIỂN KHAI: BẢO MẬT API KEY GEMINI THEO PHÂN QUYỀN (RBAC), TỐI ƯU SCROLL CHATBOT TRANG CHỦ & NÂNG CẤP TRÍ TUỆ TRỢ LÝ NÔNG DÂN

> **Mã kế hoạch:** `PLAN_GEMINI_KEY_SECURITY_AND_CHATBOT_ENHANCEMENT`  
> **Dự án:** HONA FRESH — Sàn Thương Mại Điện Tử Nông Sản B2B  
> **Ngày lập:** 30/11/2026  
> **Mức độ ưu tiên:** Cao (Security, UX & AI Quality)  

---

## A. OVERVIEW — TỔNG QUAN

### 1. Mục tiêu
1. **Bảo mật tuyệt đối Google Gemini API Key:**
   - Khách vãng lai, Nông dân (Farmer), Thương lái (Buyer), Nhân viên (Staff, Driver, QC) **không thể nhìn thấy, không thể truy cập và không có bất kỳ mục/tab cài đặt API Key nào**.
   - API Key được **lưu cố định an toàn trên Backend Server** (thông qua file bí mật `backend/.gemini_api_key` đã được `.gitignore` bảo vệ, hoặc biến môi trường `GEMINI_API_KEY`). Người dùng bình thường không bao giờ phải nhập hay cấu hình key.
   - **Chống rò rỉ và chống Hacker:** Xóa bỏ hoàn toàn việc lưu key trong trình duyệt (`localStorage`), không truyền key qua Network Request ở phía client, backend không bao giờ trả về chuỗi key trong bất kỳ API response nào.
   - **Chỉ duy nhất Quản trị viên (ROLE_ADMIN)** mới có quyền xem và cấu hình/cập nhật API Key mới khi cần thiết.
2. **Khắc phục lỗi cuộn màn hình (Scroll UX) của Chatbot Trang Chủ:**
   - Hiện tại khi AI trả lời, hệ thống tự động cuộn xuống tận đáy cùng (`messagesEndRef`), làm trôi mất phần nội dung trả lời văn bản ở phía trên.
   - Điều chỉnh cơ chế cuộn: Tự động cuộn mượt đến **đầu câu trả lời của AI** (Top of Assistant Response) để người dùng đọc ngay lập tức từ câu đầu tiên. Người dùng có thể chủ động cuộn xuống dưới để xem thêm chi tiết và danh sách thẻ sản phẩm gợi ý.
3. **Nâng cấp độ thông minh của Chatbot Nông Dân (Farmer AI Assistant):**
   - Loại bỏ các bộ lọc chặn cứng cục bộ gây cản trở (`checkNonVegTopic` ở client).
   - Tích hợp toàn diện tri thức nghiệp vụ Nông dân B2B HoNa Fresh vào Backend Prompt: Quy trình đăng bán, tiêu chuẩn phân loại rau củ, yêu cầu chứng nhận VietGAP/GlobalGAP, quy tắc đàm phán RFQ, quy trình hợp đồng & thu hoạch theo mốc (Milestones), chính sách thanh toán bảo chứng ký quỹ (Escrow), quy định xử lý khiếu nại và kỹ thuật hạ nhiệt sơ bộ (Pre-cooling) & chuỗi lạnh xe container.
   - Văn phong gần gũi, chân tình, am hiểu thực tế ruộng vườn nhưng sắc bén và chuẩn xác như Trợ lý HoNa Fresh ngoài trang chủ.

---

## B. CURRENT ARCHITECTURE — HIỆN TRẠNG HỆ THỐNG

1. **Frontend:**
   - `frontend/src/components/AiAssistantModal.tsx`:
     - Luôn hiển thị tab `Cấu hình Gemini Key` cho tất cả mọi người, kể cả khách vãng lai chưa đăng nhập.
     - Tự động đọc và lưu key vào `localStorage.getItem('hona_gemini_api_key')`, tiềm ẩn nguy cơ bảo mật.
     - Cơ chế cuộn: Dùng `messagesEndRef.current?.scrollIntoView()` gắn ở đáy cùng, khiến câu trả lời dài bị trôi mất phần mở đầu.
   - `frontend/src/app/portal/farmer/components/FarmerAiChatView.tsx`:
     - Có nút `Cấu Hình API Key` và modal nhập key riêng trong phân hệ nông dân.
     - Có hàm `checkNonVegTopic` chặn cứng nhiều câu hỏi thực tế của nông dân trước khi gửi đến AI.
     - Gọi endpoint `/ai/farmer-chat` nhưng prompt backend cho farmer còn đơn giản, thiếu thông tin RAG và quy chuẩn B2B.

2. **Backend:**
   - `backend/src/main/java/com/btl/webbanrau/controller/AiController.java`:
     - Đã có `@PreAuthorize("hasRole('ADMIN')")` tại `/ai/config-key`.
     - Endpoint `/ai/status` trả về boolean `hasGeminiKey`, an toàn.
   - `backend/src/main/java/com/btl/webbanrau/service/GeminiService.java`:
     - Đã có cơ chế đọc và ghi bền vững vào file `backend/.gemini_api_key`.
     - Hàm `generateFarmerChat(userMessage)` cần được nâng cấp toàn diện tri thức và kịch bản nghiệp vụ.

---

## C. IMPLEMENTATION SCOPE — PHẠM VI TRIỂN KHAI

### 1. Frontend (Next.js)

* **File 1: `frontend/src/components/AiAssistantModal.tsx`**
  - **Phân quyền hiển thị Tab Cấu hình:** Sử dụng `useApp()` lấy `currentUser`. Chỉ hiển thị tab `Cấu hình Gemini Key` khi `currentUser?.roles?.includes('ROLE_ADMIN')`. Khách vãng lai và các role khác chỉ thấy duy nhất giao diện Chat.
  - **Loại bỏ lưu trữ key cục bộ:** Xóa toàn bộ logic đọc/ghi `localStorage.getItem('hona_gemini_api_key')` và `localStorage.setItem('hona_gemini_api_key', ...)`. Không bao giờ lưu key ở client.
  - **Sửa cơ chế cuộn thông minh (Scroll to Top of Answer):**
    - Tạo `latestAssistantMsgRef` trỏ vào thẻ tin nhắn AI mới nhất.
    - Khi nhận phản hồi từ AI, thực hiện `scrollIntoView({ behavior: 'smooth', block: 'start' })` để đưa đỉnh câu trả lời vào ngay tầm mắt người đọc.

* **File 2: `frontend/src/app/portal/farmer/components/FarmerAiChatView.tsx`**
  - **Xóa bỏ mục Cài đặt Key:** Loại bỏ hoàn toàn nút `Cấu Hình API Key`, modal cài đặt key và các state `isConfigModalOpen`, `apiKeyInput`. Nông dân không cần bận tâm về key.
  - **Xóa bỏ bộ lọc chặn cứng:** Loại bỏ hàm `checkNonVegTopic` để mọi câu hỏi hợp lệ của nông dân được gửi trực tiếp đến Backend AI xử lý thông minh.
  - **Áp dụng cơ chế cuộn mượt tương tự:** Đảm bảo khi AI phản hồi, câu trả lời bắt đầu hiển thị từ dòng đầu tiên.

### 2. Backend (Spring Boot)

* **File 3: `backend/src/main/java/com/btl/webbanrau/service/GeminiService.java`**
  - **Nâng cấp `generateFarmerChat(String userMessage)`:**
    - Tích hợp bộ tri thức nghiệp vụ cốt lõi dành riêng cho Farmer trên HoNa Fresh:
      1. *Quy trình đăng bán & Tiêu chuẩn nông sản:* Phân loại hàng (Loại 1, Loại 2), mã số vùng trồng PUC, chứng nhận VietGAP/GlobalGAP/OCOP, quy cách đóng sọt nan thoáng khí.
      2. *Quy định Thương lượng (Negotiation & RFQ):* Cách vận hành phiên trả giá, thời hạn phản hồi (SLA), quy tắc tự động hủy phiên khi quá hạn.
      3. *Hợp đồng & Thu hoạch (Contract & Harvest Milestones):* Các mốc tiến độ giao nhận, quy trình bàn giao cho xe lạnh trung chuyển, tỷ lệ hao hụt cho phép khi kiểm định QC trạm.
      4. *Thanh toán & Ký quỹ (Escrow):* Cơ chế tạm giữ tiền bảo chứng, thời gian và điều kiện giải ngân tiền về ví Farmer, phí sàn và xử phạt vi phạm cam kết.
      5. *Biến động giá thị trường sỉ hôm nay:* Tham chiếu giá sỉ chợ đầu mối (Thủ Đức, Bình Điền, Hóc Môn) và dải giá theo bậc số lượng (Tier Pricing).
      6. *Kỹ thuật nông nghiệp chuyên sâu:* Giờ vàng thu hoạch (5h-7h30 sáng), kỹ thuật hạ nhiệt sơ bộ (Pre-cooling: Forced-Air, Hydro-Cooling) và tiêu chuẩn xe lạnh 2°C - 5°C, độ ẩm 90-95%.

---

## D. API CONTRACT & SECURITY ARCHITECTURE

### 1. Kiến trúc Bảo mật Key
```
[ Khách vãng lai / Farmer / Buyer ]
             │
             │ Gửi câu hỏi (Không cần key, không thấy key)
             ▼
[ Next.js Frontend ] ── proxy ──► [ Spring Boot Backend (/ai/chat, /ai/farmer-chat) ]
                                              │
                                              │ Đọc key an toàn từ:
                                              │ 1. Biến môi trường SERVER (GEMINI_API_KEY)
                                              │ 2. File bí mật cục bộ (backend/.gemini_api_key)
                                              ▼
                                 [ Google Gemini API (AI Studio) ]
```

* **Client tuyệt đối không giữ Secret Key:** Hacker không thể F12 đọc key từ `localStorage`, Cookies hay Network Payload.
* **GitHub không bị lộ Key:** File `backend/.gemini_api_key` đã được đưa vào `.gitignore`.
* **API Phân quyền:**
  - `POST /api/v1/ai/chat`: Public cho khách và buyer, không yêu cầu truyền API key.
  - `POST /api/v1/ai/farmer-chat`: Dành cho nông dân, không yêu cầu truyền API key.
  - `POST /api/v1/ai/config-key`: Chỉ chấp nhận Token có `ROLE_ADMIN`, từ chối 403 Forbidden nếu bất kỳ role nào khác cố tình gọi.

---

## E. IMPLEMENTATION STEPS — THỨ TỰ THỰC HIỆN

1. **Bước 1:** Nâng cấp tri thức và logic phản hồi của Trợ lý Nông Dân tại [GeminiService.java](file:///e:/WebBanRauXanh/backend/src/main/java/com/btl/webbanrau/service/GeminiService.java).
2. **Bước 2:** Cập nhật [AiAssistantModal.tsx](file:///e:/WebBanRauXanh/frontend/src/components/AiAssistantModal.tsx):
   - Giới hạn quyền thấy tab Cấu hình chỉ dành cho Admin (`ROLE_ADMIN`).
   - Xóa bỏ việc lưu key vào `localStorage`.
   - Điều chỉnh cơ chế cuộn trang đến đầu câu trả lời của AI.
3. **Bước 3:** Cập nhật [FarmerAiChatView.tsx](file:///e:/WebBanRauXanh/frontend/src/app/portal/farmer/components/FarmerAiChatView.tsx):
   - Xóa nút cấu hình key và modal cài đặt key.
   - Bỏ bộ lọc cứng `checkNonVegTopic`.
   - Cập nhật cơ chế cuộn mượt cho giao diện chat nông dân.
4. **Bước 4:** Kiểm tra tĩnh (Static Code Verification), kiểm tra cú pháp TypeScript và cấu trúc phân quyền bảo mật.

---

## F. ACCEPTANCE CRITERIA — TIÊU CHÍ NGHIỆM THU

1. **Bảo mật:**
   - [x] Khách vãng lai và các tài khoản `farmer_dalat`, `buyer_sg` mở chat không thấy tab/nút cấu hình key.
   - [x] Không còn key lưu trữ trong `localStorage`.
   - [x] Chỉ khi đăng nhập bằng `admin` mới hiển thị mục quản trị key.
2. **Cuộn màn hình (Scroll):**
   - [x] Khi gửi câu hỏi và nhận câu trả lời từ AI, màn hình tự động hiển thị từ đầu câu trả lời, không bị nhảy tụt xuống đáy che mất nội dung.
   - [x] Người dùng cuộn xuống dưới vẫn xem được đầy đủ danh sách thẻ lô hàng đề xuất.
3. **Trí tuệ Trợ lý Nông dân:**
   - [x] Trả lời chính xác, đúng trọng tâm câu hỏi của nông dân về cả kỹ thuật thu hoạch, giá chợ đầu mối, quy định sàn B2B, hợp đồng và thanh toán ký quỹ Escrow.
   - [x] Không bị từ chối oan các câu hỏi nông sản như trước.
