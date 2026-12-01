# KẾ HOẠCH TRIỂN KHAI: TÌM KIẾM NGỮ NGHĨA PGVECTOR TRÊN CẢ `harvest_lots` VÀ `products`

## A. Overview
- **Tên chức năng:** Tìm kiếm ngữ nghĩa & Hybrid Search (`pgvector`) kết hợp cả 2 bảng `harvest_lots` và `products`.
- **Mục tiêu:** Đảm bảo mọi lô nông sản B2B mới được Nhà vườn đăng và Admin duyệt mở bán (`harvest_lots.status = 'OPEN'`) đều được lập chỉ mục vector `pgvector` và xuất hiện trong kết quả tìm kiếm ngữ nghĩa (`/ai/search`, `/ai/hybrid-search`) cũng như gợi ý của Trợ lý AI (`/ai/chat`), đồng thời vẫn giữ nguyên nền dữ liệu từ bảng `products`.
- **Phạm vi nghiệp vụ:** Đồng bộ vector 768 chiều (`vector(768)`) cho `harvest_lots`, mở rộng truy vấn SQL + pgvector RRF sang cả 2 bảng, ưu tiên trả về các lô `harvest_lots` đang `OPEN` và khử trùng lặp tên sản phẩm với bảng `products`.
- **Kết quả mong muốn:** Tìm kiếm AI và tìm kiếm từ khóa trả về đầy đủ cả lô nông sản mới đăng bán lẫn danh mục chuẩn hiện có, Buyer có thể xem và bấm đàm phán trực tiếp trên kết quả tìm được.

---

## B. Current Architecture
- **Database:** Bảng `products` hiện có cột `embedding vector(768)` và HNSW index (`products_embedding_hnsw_idx`). Bảng `harvest_lots` chưa có cột `embedding`.
- **Backend:**
  - `AiSearchService.java` (`searchByVector`, `hybridSearch`, `syncAllProductEmbeddings`, `ragChat`) chỉ truy vấn bảng `products`.
  - `HarvestLotService.java` tạo/duyệt mở bán `harvest_lots` nhưng chưa kích hoạt tạo vector embedding cho lô.
- **Frontend:** `getProducts()` trong `api.ts` đọc dữ liệu sàn B2B từ `harvest_lots` (`status = 'OPEN'`), còn ô tìm kiếm AI / trang chat AI gọi `/ai/hybrid-search`, `/ai/search`, `/ai/chat` nhận về `ProductResponse`.

---

## C. Implementation Scope

### Database
- Tạo Flyway migration `backend/src/main/resources/db/migration/V11__harvest_lots_pgvector.sql` (và áp dụng trực tiếp lên PostgreSQL EC2):
  - `ALTER TABLE harvest_lots ADD COLUMN IF NOT EXISTS embedding vector(768);`
  - `CREATE INDEX IF NOT EXISTS harvest_lots_embedding_hnsw_idx ON harvest_lots USING hnsw (embedding vector_cosine_ops);`
- **Rủi ro:** Không làm thay đổi hay mất dữ liệu hiện có của `harvest_lots`; cột `embedding` cho phép `NULL` cho đến khi được đồng bộ.

### Backend
- **Files dự kiến sửa:**
  1. `backend/src/main/resources/db/migration/V11__harvest_lots_pgvector.sql` (tạo mới)
  2. `backend/src/main/java/com/btl/webbanrau/service/AiSearchService.java`
  3. `backend/src/main/java/com/btl/webbanrau/service/HarvestLotService.java`
- **Chi tiết xử lý:**
  - Trong `AiSearchService`:
    - Thêm `buildLotSemanticText(HarvestLot lot)` tổng hợp `productName`, `category`, `certification`, `region`, `warehouseLocation`, `auditNote`.
    - Thêm `syncHarvestLotEmbedding(HarvestLot lot)` (tính vector bằng `geminiService.getEmbedding` hoặc fallback `generateMockEmbedding`, lưu `UPDATE harvest_lots SET embedding = cast(? as vector) WHERE id = ?`) và `@Async` wrapper `syncHarvestLotEmbeddingAsync(Long lotId)` để không làm chậm API duyệt/tạo lô.
    - Mở rộng `syncAllProductEmbeddings()` (hoặc `syncAllEmbeddings()`) đồng bộ luôn các lô `harvest_lots` chưa có `embedding` (`WHERE embedding IS NULL`).
    - Thêm helper `mapLotToProductResponse(HarvestLot lot)` chuyển đổi `HarvestLot` sang `ProductResponse` (đầy đủ `id`, `name`, `price`, `stockQuantity`, `origin`, `imageUrl`, `categoryName`, `harvestLotId`, `lotCode`, `farmerId`, `farmerName`, `tierPricingJson`).
    - Cập nhật `searchByVector(query, limit)` và `hybridSearch(query, limit)`:
      - Truy vấn song song/tuần tự trên cả `harvest_lots` (`status = 'OPEN'`) và `products` (`is_active = true`).
      - Dùng khóa định danh `LOT:<id>` và `PROD:<id>` trong bản đồ điểm RRF & Cosine Similarity (ưu tiên cộng nhẹ trọng số hoặc xếp trước cho `LOT:` đang `OPEN`).
      - Khi build danh sách `ProductResponse` trả về, khử trùng lặp theo `name` (nếu đã có `harvest_lots` mở bán cùng tên thì không lặp lại bản ghi `products` trùng tên).
  - Trong `HarvestLotService`:
    - Gọi `aiSearchService.syncHarvestLotEmbeddingAsync(saved.getId())` sau khi `createLot` (khi `status = OPEN`), `updateLot`, hoặc `updateLotStatus` sang `OPEN`.

### Frontend
- Không cần thay đổi API contract. Kiểm tra tương thích `ProductResponse` trả về từ `/ai/hybrid-search` và `/ai/search` trên UI hiện tại.

---

## D. API Contract
- Giữ nguyên toàn bộ endpoints hiện có (`GET /api/v1/ai/search`, `GET /api/v1/ai/hybrid-search`, `POST /api/v1/ai/chat`, `POST /api/v1/ai/sync-embeddings`).
- Payload trả về vẫn là `SemanticSearchResponse` / `HybridSearchResponse` chứa `ProductResponse`, trong đó các kết quả từ `harvest_lots` mang đầy đủ thông tin lô B2B (`lotCode`, `harvestLotId`, `price`, `stockQuantity`).

---

## E. Business Flow
1. Khi Admin duyệt mở bán một lô nông sản (`OPEN`) hoặc Nhà vườn cập nhật lô đang mở bán → `HarvestLotService` lưu DB xong và kích hoạt `syncHarvestLotEmbeddingAsync(lotId)` chạy nền cập nhật cột `harvest_lots.embedding`.
2. Khi Buyer nhập từ khóa tìm kiếm ngữ nghĩa (ví dụ *"trái cây ăn tươi xuất vườn Đắk Lắk"*, *"rau nấu lẩu"*) → `AiSearchService` tính vector truy vấn, tìm cả trên `harvest_lots` (`OPEN`) và `products` (`is_active = true`), trộn điểm RRF, ưu tiên lô B2B đang mở bán và trả kết quả về giao diện.

---

## F. Implementation Steps
1. Tạo `V11__harvest_lots_pgvector.sql` (cột `embedding vector(768)` + HNSW index cho `harvest_lots`).
2. Cập nhật `AiSearchService.java`: thêm `syncHarvestLotEmbedding`, `mapLotToProductResponse`, mở rộng `syncAllProductEmbeddings`, `searchByVector`, `hybridSearch` truy vấn cả 2 bảng `harvest_lots` + `products`.
3. Cập nhật `HarvestLotService.java`: tự động gọi `syncHarvestLotEmbeddingAsync` khi tạo/cập nhật/duyệt mở bán lô `OPEN`.
4. Áp dụng migration `V11` lên PostgreSQL EC2 (`54.251.17.236`) và chạy đồng bộ vector cho các lô `OPEN` hiện có.
5. Kiểm tra biên dịch `compileJava` và test API `/ai/hybrid-search` + `/ai/search`.

---

## G. Risks & Considerations
- **Tránh làm chậm thao tác duyệt lô:** Việc gọi Gemini Embedding API phải chạy bất đồng bộ (`@Async` hoặc `CompletableFuture.runAsync`) và `try/catch` an toàn để không bao giờ làm lỗi/chậm thao tác `Duyệt lô` của Admin.
- **Tương thích kích thước vector:** Bắt buộc giữ đúng `vector(768)` đồng bộ với `products.embedding` hiện tại trên PostgreSQL EC2.
- **Tránh trùng kết quả:** Khử trùng theo tên nông sản (ưu tiên `harvest_lots` đang `OPEN`) để kết quả tìm kiếm gọn, không lặp 2 thẻ giống nhau.

---

## H. Acceptance Criteria
- [ ] Bảng `harvest_lots` có cột `embedding vector(768)` và index HNSW.
- [ ] Khi duyệt mở bán lô mới trong `harvest_lots`, cột `embedding` tự động được cập nhật.
- [ ] Gọi `/api/v1/ai/hybrid-search` và `/api/v1/ai/search` trả về được cả lô mới trong `harvest_lots` lẫn sản phẩm trong `products` mà không bị trùng lặp tên.
- [ ] `.\gradlew.bat compileJava` biên dịch thành công 100%.
