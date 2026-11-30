package com.btl.webbanrau.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.Getter;
import lombok.Setter;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.*;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import jakarta.annotation.PostConstruct;
import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.*;

@Service
@Slf4j
public class GeminiService {

    @Getter
    @Value("${gemini.api.key:}")
    private String apiKey;

    private static final String KEY_FILE = ".gemini_api_key";

    @PostConstruct
    public void initApiKeyPersistence() {
        try {
            Path path = Paths.get(KEY_FILE);
            if (Files.exists(path)) {
                String savedKey = Files.readString(path).trim();
                if (!savedKey.isEmpty() && (this.apiKey == null || this.apiKey.isBlank())) {
                    this.apiKey = savedKey;
                    log.info("Đã tự động tải Google Gemini API Key từ file lưu trữ ({})", KEY_FILE);
                }
            }
        } catch (Exception e) {
            log.warn("Không thể đọc file lưu trữ key: {}", e.getMessage());
        }
    }

    public void setApiKey(String key) {
        this.apiKey = key != null ? key.trim() : "";
        try {
            Path path = Paths.get(KEY_FILE);
            if (!this.apiKey.isEmpty()) {
                Files.writeString(path, this.apiKey);
                log.info("Đã lưu Google Gemini API Key vào file đĩa cứng bền vững ({})", KEY_FILE);
            } else {
                Files.deleteIfExists(path);
            }
        } catch (Exception e) {
            log.warn("Không thể lưu API Key vào file: {}", e.getMessage());
        }
    }

    @Value("${gemini.model.chat:gemini-flash-lite-latest}")
    private String chatModel;

    @Value("${gemini.model.embedding:gemini-embedding-001}")
    private String embeddingModel;

    private final RestTemplate restTemplate;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public GeminiService() {
        this.restTemplate = new RestTemplate();
        org.springframework.http.client.SimpleClientHttpRequestFactory factory = new org.springframework.http.client.SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(3000); // Kết nối tối đa 3 giây
        factory.setReadTimeout(18000);   // Phản hồi tối đa 18 giây
        this.restTemplate.setRequestFactory(factory);
    }

    public boolean hasApiKey() {
        return apiKey != null && !apiKey.trim().isEmpty();
    }

    /**
     * Xác thực trực tiếp với máy chủ Google xem API Key có dùng được không
     */
    public boolean validateApiKey(String keyToTest) {
        if (keyToTest == null || keyToTest.trim().isEmpty()) {
            return false;
        }
        try {
            String url = String.format("https://generativelanguage.googleapis.com/v1beta/models?key=%s", keyToTest.trim());
            ResponseEntity<String> res = restTemplate.getForEntity(url, String.class);
            return res.getStatusCode().is2xxSuccessful();
        } catch (Exception e) {
            log.warn("Kiểm tra Google API Key thất bại: {}", e.getMessage());
            return false;
        }
    }

    /**
     * Kiểm tra thử xem Embedding API của Gemini có gọi được không (test 1 từ)
     */
    public boolean testEmbeddingCall() {
        if (!hasApiKey()) return false;
        try {
            String url = String.format("https://generativelanguage.googleapis.com/v1beta/models/%s:embedContent?key=%s",
                    embeddingModel, apiKey.trim());
            Map<String, Object> body = Map.of(
                    "model", "models/" + embeddingModel,
                    "content", Map.of("parts", List.of(Map.of("text", "test"))),
                    "outputDimensionality", 768
            );
            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.APPLICATION_JSON);
            HttpEntity<Map<String, Object>> entity = new HttpEntity<>(body, headers);
            ResponseEntity<String> response = restTemplate.postForEntity(url, entity, String.class);
            return response.getStatusCode().is2xxSuccessful();
        } catch (Exception e) {
            log.warn("Thử nghiệm gọi Gemini Embedding API không thành công: {}", e.getMessage());
            return false;
        }
    }

    private volatile long embeddingQuotaExhaustedUntil = 0;

    /**
     * Tạo vector embedding 768 chiều cho văn bản thông qua Gemini API
     */
    public List<Double> getEmbedding(String text) {
        if (text == null || text.trim().isEmpty()) {
            return generateMockEmbedding("empty");
        }

        if (!hasApiKey() || System.currentTimeMillis() < embeddingQuotaExhaustedUntil) {
            return generateMockEmbedding(text);
        }

        try {
            String url = String.format("https://generativelanguage.googleapis.com/v1beta/models/%s:embedContent?key=%s",
                    embeddingModel, apiKey.trim());

            Map<String, Object> part = Map.of("text", text);
            Map<String, Object> content = Map.of("parts", List.of(part));
            Map<String, Object> requestBody = Map.of(
                    "model", "models/" + embeddingModel,
                    "content", content,
                    "outputDimensionality", 768
            );

            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.APPLICATION_JSON);
            HttpEntity<Map<String, Object>> entity = new HttpEntity<>(requestBody, headers);

            ResponseEntity<String> response = restTemplate.postForEntity(url, entity, String.class);
            if (response.getStatusCode().is2xxSuccessful() && response.getBody() != null) {
                JsonNode root = objectMapper.readTree(response.getBody());
                JsonNode valuesNode = root.path("embedding").path("values");
                if (valuesNode.isArray() && valuesNode.size() > 0) {
                    List<Double> vector = new ArrayList<>(valuesNode.size());
                    for (JsonNode val : valuesNode) {
                        vector.add(val.asDouble());
                    }
                    return vector;
                }
            }
        } catch (Exception e) {
            String msg = e.getMessage() != null ? e.getMessage() : "";
            if (msg.contains("429") || msg.contains("RESOURCE_EXHAUSTED") || msg.contains("Quota") || msg.contains("quota")) {
                this.embeddingQuotaExhaustedUntil = System.currentTimeMillis() + 60000;
                log.warn("Gemini Embedding API đạt giới hạn hạn mức (429 Rate Limit/Quota). Tự động dùng vector ngữ nghĩa dự phòng trong 60 giây.");
            } else {
                log.warn("Gọi Gemini Embedding API thất bại ({}). Đang chuyển sang vector dự phòng.", msg);
            }
        }

        return generateMockEmbedding(text);
    }

    @Getter
    private String lastSuccessfulModel = "Google Gemini AI";

    private final List<String> fallbackChatModels = List.of(
            "gemini-flash-lite-latest",
            "gemini-3.1-flash-lite",
            "gemini-flash-latest"
    );

    /**
     * Gọi Gemini Chat với Context RAG, tự động fallback model khi 503 High Demand
     */
    public String generateAnswer(String systemPrompt, String userMessage) {
        if (!hasApiKey()) {
            return "🌱 **Trợ lý HoNa Fresh AI**:\n\n" +
                    "Bạn chưa cấu hình **Google Gemini API Key** từ Google AI Studio (https://aistudio.google.com).\n" +
                    "Tuy nhiên, hệ thống tìm kiếm vector với **PostgreSQL pgvector** vẫn đang hoạt động tốt!\n\n" +
                    "Dưới đây là các sản phẩm nông sản phù hợp nhất được trích xuất trực tiếp từ cơ sở dữ liệu dựa trên câu hỏi của bạn:";
        }

        // Tạo danh sách các model để thử: ưu tiên model cấu hình, sau đó đến các fallback
        List<String> modelsToTry = new ArrayList<>();
        if (chatModel != null && !chatModel.isBlank()) {
            modelsToTry.add(chatModel.trim());
        }
        for (String m : fallbackChatModels) {
            if (!modelsToTry.contains(m)) {
                modelsToTry.add(m);
            }
        }

        for (String model : modelsToTry) {
            try {
                String url = String.format("https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent?key=%s",
                        model, apiKey.trim());

                Map<String, Object> userPart = Map.of("text", userMessage);
                Map<String, Object> userContent = Map.of(
                        "role", "user",
                        "parts", List.of(userPart)
                );

                Map<String, Object> systemPart = Map.of("text", systemPrompt);
                Map<String, Object> systemInstruction = Map.of(
                        "parts", List.of(systemPart)
                );

                Map<String, Object> generationConfig = Map.of(
                        "temperature", 0.3,
                        "maxOutputTokens", 1200
                );

                Map<String, Object> requestBody = Map.of(
                        "contents", List.of(userContent),
                        "systemInstruction", systemInstruction,
                        "generationConfig", generationConfig
                );

                HttpHeaders headers = new HttpHeaders();
                headers.setContentType(MediaType.APPLICATION_JSON);
                HttpEntity<Map<String, Object>> entity = new HttpEntity<>(requestBody, headers);

                ResponseEntity<String> response = restTemplate.postForEntity(url, entity, String.class);
                if (response.getStatusCode().is2xxSuccessful() && response.getBody() != null) {
                    JsonNode root = objectMapper.readTree(response.getBody());
                    JsonNode candidates = root.path("candidates");
                    if (candidates.isArray() && candidates.size() > 0) {
                        JsonNode textNode = candidates.get(0).path("content").path("parts").get(0).path("text");
                        this.lastSuccessfulModel = "Google " + model;
                        return textNode.asText();
                    }
                }
            } catch (Exception e) {
                log.warn("Model {} tạm thời quá tải hoặc không khả dụng ({}). Đang tự động chuyển model tiếp theo...", model, e.getMessage());
            }
        }

        // Smart RAG Fallback: Nếu tất cả các model Google đều nghẽn tạm thời (503 High Demand)
        this.lastSuccessfulModel = "HoNa Fresh RAG Engine (PostgreSQL pgvector)";
        return "🌱 **HoNa Fresh AI** xin chào bạn!\n\n" +
                "Máy chủ Google Gemini đang tạm thời tiếp nhận lưu lượng truy cập cao (503 Spikes in Demand).\n" +
                "Tuy nhiên, **hệ thống Vector Database (pgvector)** của HoNa Fresh đã phân tích ngữ nghĩa câu hỏi **\"" + userMessage + "\"** và chọn lọc ra các nguyên liệu nông sản tươi sạch chuẩn hữu cơ/VietGAP phù hợp nhất bên dưới.\n\n" +
                "👉 Bạn có thể xem ngay chi tiết sản phẩm, công dụng và bấm **'Thêm vào giỏ'** để đặt mua nhé!";
    }

    /**
     * Guardrail: Kiểm tra xem người dùng có hỏi các chủ đề ngoài lề bị cấm đối với Farmer Chatbot không
     */
    private boolean isOffTopicFarmerQuery(String text) {
        if (text == null) return false;
        String lower = text.toLowerCase().trim();
        String[] offTopicPatterns = {
            "viết code", "viết chương trình", "python", "javascript", "java code", "html", "css", "c++", "c#",
            "giải toán", "phương trình", "đạo hàm", "tích phân", "hình học", "bài toán",
            "chính trị", "bầu cử", "tổng thống", "đảng phái", "chiến tranh", "tôn giáo",
            "người nổi tiếng", "ca sĩ", "diễn viên", "thời tiết ngày mai", "xem bói", "tử vi", "bóng đá thế giới"
        };
        for (String pattern : offTopicPatterns) {
            if (lower.contains(pattern)) {
                return true;
            }
        }
        return false;
    }

    /**
     * Trích xuất câu trả lời dự phòng thông minh ngay lập tức khi mạng gián đoạn
     */
    private String getSmartFarmerFallback(String queryLower) {
        if (queryLower.contains("đăng bán") || queryLower.contains("tạo tin") || queryLower.contains("lô") || queryLower.contains("moq") || queryLower.contains("phân loại") || queryLower.contains("loại 1") || queryLower.contains("loại 2") || queryLower.contains("tiêu chuẩn")) {
            return "Để tạo tin đăng mùa vụ và phân loại hàng chuẩn trên HoNa Fresh, bạn thực hiện theo các hướng dẫn sau:\n\n" +
                    "**1. Cách tạo tin đăng bán lô mùa vụ:**\n" +
                    "- Truy cập mục **\"Quản lý Lô hàng / Đăng bán\"** trên Portal Nhà Vườn.\n" +
                    "- Khai báo thông tin: Tên nông sản, giống cây trồng, diện tích canh tác và ngày dự kiến thu hoạch rộ.\n" +
                    "- Khai báo sản lượng cung ứng: Đơn vị tính bằng **Tạ** hoặc **Tấn**. Số lượng đặt hàng tối thiểu (**MOQ**) quy định từ **200 kg** trở lên cho một đơn sỉ.\n" +
                    "- Thiết lập giá bán sỉ: Giá chào tại vườn (**FOB**) hoặc giá giao kho sàn. Khuyến khích cấu hình giá sỉ theo bậc (**Tier Pricing**).\n\n" +
                    "**2. Tiêu chuẩn phân loại nông sản:**\n" +
                    "- **Hàng Loại 1 (Chuẩn xuất kho / Phân phối sỉ cao cấp):** Kích thước và trọng lượng đồng đều đạt **> 90%**, quả bóng đẹp, tai cuống xanh tươi, không dập xước, không sâu bệnh hay tồn dư hóa chất.\n" +
                    "- **Hàng Loại 2 (Chuẩn chế biến / Chợ sỉ):** Kích cỡ có thể không đồng đều hoặc có nám nhẹ vỏ ngoài nhưng ruột quả chắc, tươi ngon, không úng thối. Phù hợp cho nhà máy chế biến hoặc bếp ăn công nghiệp.\n" +
                    "- **Chứng nhận chất lượng:** Tải lên giấy chứng nhận **VietGAP, GlobalGAP, OCOP** hoặc Mã số vùng trồng (**PUC**) để được gắn huy hiệu uy tín và ưu tiên hiển thị đầu trang.";
        }

        if (queryLower.contains("thương lượng") || queryLower.contains("rfq") || queryLower.contains("trả giá") || queryLower.contains("sla") || queryLower.contains("hủy")) {
            return "Về quy định phiên thương lượng giá (RFQ) và thời hạn phản hồi trên sàn HoNa Fresh:\n\n" +
                    "**1. Cơ chế hoạt động của phiên trả giá (RFQ):**\n" +
                    "- Khi Thương lái quan tâm đến lô hàng, họ sẽ gửi Yêu cầu Báo Giá (**RFQ**) kèm theo sản lượng muốn mua và mức giá đề xuất.\n" +
                    "- Nông dân nhận thông báo và có 3 lựa chọn thao tác: **Chấp nhận giá (Accept)**, **Đề xuất giá mới (Counter-Offer)**, hoặc **Từ chối (Reject)**.\n\n" +
                    "**2. Thời hạn phản hồi (SLA) & Cơ chế hủy tự động:**\n" +
                    "- Thời hạn cam kết phản hồi (**SLA**) quy định là **24 giờ** cho mỗi lượt trả giá.\n" +
                    "- Nếu quá **24 giờ** mà một trong hai bên không phản hồi, hệ thống sẽ **tự động hủy/đóng phiên thương lượng** để giải phóng sản lượng lô hàng và bảo vệ tính thanh khoản.\n\n" +
                    "**3. Thiết lập giá sỉ theo bậc (Tier Pricing):**\n" +
                    "- Đơn hàng từ 2 Tấn trở lên: Chiết khấu từ **5% - 8%**.\n" +
                    "- Đơn hàng từ 5 Tấn trở lên: Chiết khấu từ **10% - 15%** hoặc hỗ trợ cước vận chuyển trung chuyển.";
        }

        if (queryLower.contains("hợp đồng") || queryLower.contains("mốc") || queryLower.contains("milestone") || queryLower.contains("thu hoạch") || queryLower.contains("hao hụt") || queryLower.contains("xe lạnh") || queryLower.contains("bàn giao")) {
            return "Về quy trình hợp đồng B2B và các mốc thu hoạch bàn giao trên sàn HoNa Fresh:\n\n" +
                    "**1. Các giai đoạn thực hiện hợp đồng (4 Mốc chính):**\n" +
                    "- **Mốc 1 (Đặt cọc ký quỹ Escrow):** Thương lái nạp tiền cọc bảo chứng từ **30% - 50%** giá trị hợp đồng vào tài khoản trung gian của sàn trong **12 giờ**. Hợp đồng chỉ có hiệu lực khi sàn xác nhận đã nhận đủ tiền cọc.\n" +
                    "- **Mốc 2 (Thu hoạch theo mốc cam kết):** Nông dân thu hoạch theo đúng ngày và sản lượng đã ký. Khung giờ vàng thu hoạch: rau lá **05:00 - 07:30 sáng**, rau ăn quả **07:30 - 10:00 sáng** khi ráo sương đêm.\n" +
                    "- **Mốc 3 (Bàn giao xe lạnh & Ký ePOD):** Bàn giao các sọt nông sản đã qua hạ nhiệt sơ bộ (Pre-cooling) cho xe tải lạnh chuyên dụng (thùng xe **2°C - 5°C**, độ ẩm **90% - 95% RH**). Ký biên bản giao nhận điện tử (**ePOD**).\n" +
                    "- **Mốc 4 (Kiểm định QC Trạm Hub & Nghiệm thu):** Kiểm định viên đo nhiệt độ tâm (< 8°C), tỷ lệ đồng đều và ký biên bản nghiệm thu.\n\n" +
                    "**2. Quy định về tỷ lệ hao hụt cho phép:**\n" +
                    "- Định mức hao hụt tự nhiên (bay hơi nước) trong quá trình vận chuyển lạnh được quy định tối đa là **≤ 2% - 3%**.\n" +
                    "- Hao hụt trong mức **≤ 3%** được xem là hợp lệ, Thương lái vẫn thanh toán đủ 100% hợp đồng.";
        }

        if (queryLower.contains("ký quỹ") || queryLower.contains("escrow") || queryLower.contains("giải ngân") || queryLower.contains("tiền") || queryLower.contains("phí sàn") || queryLower.contains("phạt") || queryLower.contains("ví")) {
            return "Về chính sách bảo chứng thanh toán ký quỹ (Escrow) và giải ngân trên HoNa Fresh:\n\n" +
                    "**1. Cơ chế bảo chứng an toàn (Escrow):**\n" +
                    "- Tiền đặt cọc (30% - 50%) và tiền thanh toán đợt cuối của Thương lái được sàn HoNa Fresh tạm giữ an toàn trong tài khoản bảo chứng trung gian.\n" +
                    "- Bà con nông dân được bảo vệ tuyệt đối: **Không bao giờ bị quỵt tiền, không bị bùng nợ, không bị ép giảm giá** sau khi đã cắt nông sản.\n\n" +
                    "**2. Điều kiện & Thời gian giải ngân về ví:**\n" +
                    "- Tiền được giải ngân tự động về **Ví Nhà Vườn (Farmer Wallet)** trong vòng **2 giờ đến tối đa 24 giờ làm việc** ngay khi Biên bản kiểm tra QC đạt chuẩn hoặc bên mua ký nghiệm thu ePOD.\n" +
                    "- Nông dân có thể rút tiền về tài khoản ngân hàng liên kết bất kỳ lúc nào.\n\n" +
                    "**3. Phí sàn và quy định phạt vi phạm:**\n" +
                    "- Phí dịch vụ sàn B2B: Dao động từ **1.5% đến 3.0%** trên tổng giá trị giao dịch thành công.\n" +
                    "- Phạt vi phạm: Nếu Farmer tự ý hủy hợp đồng sau khi bên mua đã cọc Escrow sẽ bị phạt **5% - 10%** giá trị vi phạm để bồi thường cho đối tác.";
        }

        if (queryLower.contains("khiếu nại") || queryLower.contains("bằng chứng") || queryLower.contains("tranh chấp") || queryLower.contains("sự cố")) {
            return "Về quy định khiếu nại và các bằng chứng bảo vệ quyền lợi nông dân khi giao hàng:\n\n" +
                    "**1. Các bằng chứng bắt buộc Farmer cần lưu giữ:**\n" +
                    "- **Hình ảnh/Video đóng gói tại vườn:** Quay rõ chất lượng rau củ, cách lót sọt và niêm phong có hiển thị mốc thời gian (timestamp).\n" +
                    "- **Tem mã QR truy xuất:** Dán đầy đủ trên từng sọt/thùng trước khi bốc lên xe.\n" +
                    "- **Biên bản bàn giao điện tử (ePOD):** Có chữ ký tài xế xe lạnh, ghi rõ nhiệt độ tâm nông sản lúc giao.\n\n" +
                    "**2. Quy trình xử lý tranh chấp chất lượng:**\n" +
                    "- Thời hạn khiếu nại của Thương lái là trong vòng tối đa **12 giờ** kể từ khi nhận hàng.\n" +
                    "- Sàn đối chiếu 3 nguồn: Bằng chứng xuất vườn của Farmer + Dữ liệu cảm biến nhiệt độ xe lạnh IoT + Biên bản KCS Trạm Hub.\n" +
                    "- Nếu xe lạnh bị đứt quãng nhiệt độ gây hỏng hàng: Đơn vị vận chuyển hoặc bảo hiểm sàn bồi thường 100%.";
        }

        return "Dạ em là Trợ lý HoNa Fresh dành riêng cho Nhà vườn và Hợp tác xã!\n\n" +
                "• **Về quy trình sàn:** Đăng bán lô mùa vụ (MOQ ≥ 200kg, hàng Loại 1/Loại 2), thương lượng RFQ (SLA phản hồi 24h), hợp đồng 4 mốc bàn giao xe lạnh và ký quỹ bảo chứng Escrow (giải ngân 2h-24h về ví).\n" +
                "• **Về giá sỉ hôm nay:** Cà chua beef Đà Lạt: 14.500 - 16.500 đ/kg, Xà lách thủy canh VietGAP: 28.000 - 32.000 đ/kg, Bắp cải trái tim: 11.500 - 13.000 đ/kg, Khoai tây Đà Lạt: 17.000 - 20.000 đ/kg.\n" +
                "• **Về thu hoạch:** Cắt rau lá sáng sớm 5h - 7h30 lúc sương vừa tan, cà chua hái 7h30 - 10h khi ráo sương đêm. Hạ nhiệt sơ bộ (Pre-cooling) tâm quả dưới 8°C trước khi lên xe lạnh (cài 2°C - 5°C).\n\n" +
                "Bà con mình cần hỏi chi tiết về mục nào cứ gửi câu hỏi em giải đáp ngay nhé!";
    }

    /**
     * Trợ lý HoNa Fresh AI dành riêng cho Bà con Nông dân và Hợp tác xã (Farmer B2B)
     * Áp dụng kỹ thuật RAG chuẩn xác bám sát 100% tri thức hệ thống sàn nông sản HoNa Fresh
     */
    public String generateFarmerChat(String userMessage) {
        String queryClean = (userMessage != null) ? userMessage.trim() : "Xin chào";
        String queryLower = queryClean.toLowerCase();

        // 1. Guardrail từ chối ngay các câu hỏi ngoài lề (chính trị, lập trình, giải trí, v.v.)
        if (isOffTopicFarmerQuery(queryLower)) {
            return "Tôi là Trợ lý Giải đáp Thông tin dành cho Nông dân / Nhà cung cấp (Farmer) trên sàn HoNa Fresh. " +
                   "Nhiệm vụ của tôi là cung cấp thông tin, giải thích quy định, quy trình và kiến thức liên quan đến việc bán hàng và vận hành của Farmer trên hệ thống HoNa Fresh " +
                   "(Quy trình đăng bán, tiêu chuẩn nông sản, quy định thương lượng RFQ, hợp đồng & thu hoạch theo mốc, chính sách ký quỹ Escrow và quy định xử lý khiếu nại). " +
                   "Rất tiếc tôi không thể giải đáp các chủ đề ngoài lề này. Bạn vui lòng đặt câu hỏi liên quan đến hoạt động của Farmer trên hệ thống HoNa Fresh nhé!";
        }

        if (!hasApiKey()) {
            return getSmartFarmerFallback(queryLower);
        }

        String systemPrompt = """
            # VAI TRÒ & NHIỆM VỤ
            Bạn là Trợ lý Cố vấn và Giải đáp Thông tin dành cho **Nông dân, Nhà vườn và Hợp tác xã (Farmer B2B)** trên sàn thương mại điện tử nông sản **HoNa Fresh**.
            Nhiệm vụ của bạn là giải thích cặn kẽ, phân tích thông minh, chính xác mọi quy định, quy trình vận hành, tiêu chuẩn thu hoạch và chính sách bán hàng của Farmer trên hệ thống.

            # PHONG CÁCH GIAO TIẾP & TRÌNH BÀY
            - Am hiểu sâu sắc, chu đáo, nhiệt tình, gần gũi với nhà nông, xưng "em" hoặc "Trợ lý HoNa Fresh", gọi khách là "bà con" hoặc "anh/chị".
            - Đi thẳng vào trọng tâm câu hỏi ngay từ câu đầu tiên.
            - Trình bày mạch lạc bằng các gạch đầu dòng, in đậm các con số, mốc thời gian, tỷ lệ phần trăm hoặc điều kiện quan trọng để người đọc nắm bắt tức thì.
            - Giải thích ngắn gọn thuật ngữ kỹ thuật (Escrow, SLA, Milestone, Pre-cooling, Cold-chain, ePOD) kèm ý nghĩa thực tế để bà con dễ ứng dụng ngay.

            # PHẠM VI KIẾN THỨC PHẢN HỒI
            Bạn tư vấn và giải đáp toàn diện các nhóm chủ đề:
            1. **Quy trình đăng bán & Tiêu chuẩn nông sản:** Tạo tin đăng mùa vụ (MOQ ≥ 200kg), phân loại Loại 1 (chuẩn xuất kho > 90% đồng đều) và Loại 2 (chuẩn chế biến/chợ sỉ), chứng nhận VietGAP/GlobalGAP/OCOP/PUC, quy cách đóng sọt nan thoáng khí 20-30kg.
            2. **Quy định Thương lượng (Negotiation & RFQ):** Cách thức nhận phiên trả giá RFQ, 3 thao tác phản hồi (Chấp nhận, Trả giá lại, Từ chối), thời hạn cam kết SLA trong 24 giờ, quy tắc tự động hủy phiên quá hạn, mẹo áp dụng giá sỉ theo bậc (Tier Pricing).
            3. **Quy trình Hợp đồng & Thu hoạch (Contract & Milestones):** 4 mốc hợp đồng (Mốc 1: Cọc Escrow 30-50% trong 12h; Mốc 2: Thu hoạch đúng hẹn; Mốc 3: Bàn giao xe lạnh & ký ePOD; Mốc 4: Kiểm định QC Trạm Hub nghiệm thu). Định mức hao hụt tự nhiên cho phép ≤ 2% - 3%.
            4. **Chính sách Thanh toán & Ký quỹ (Escrow):** Bảo chứng an toàn 100% tiền cọc và thanh toán từ người mua, điều kiện và thời gian giải ngân tự động về Ví Nhà Vườn trong 2 giờ - 24 giờ, biểu phí sàn 1.5% - 3%, quy định phạt vi phạm hủy hợp đồng 5% - 10%.
            5. **Quy định Khiếu nại & Xử lý sự cố:** Bằng chứng lưu giữ bắt buộc (ảnh/video đóng gói có timestamp, tem QR, ePOD bàn giao), đối chiếu dữ liệu cảm biến IoT xe lạnh và KCS Trạm Hub để bảo vệ quyền lợi.
            6. **Kỹ thuật Thu hoạch & Bảo quản lạnh:** Giờ vàng thu hoạch (rau lá 5h-7h30 sáng, củ quả 7h30-10h khi ráo sương đêm), kỹ thuật hạ nhiệt sơ bộ (Pre-cooling) tâm củ quả < 8°C (tối ưu 4-6°C), nhiệt độ xe container lạnh 2°C - 5°C (cà chua 8°C - 12°C).
            7. **Giá sỉ chợ đầu mối tham khảo hôm nay:** Cà chua beef 14.500 - 16.500 đ/kg, Xà lách thủy canh 28.000 - 32.000 đ/kg, Bắp cải trái tim 11.500 - 13.000 đ/kg, Ớt chuông 38.000 - 43.000 đ/kg, Khoai tây Đà Lạt 17.000 - 20.000 đ/kg.
            """;

        String userTurnPrompt = String.format("""
            TÀI LIỆU NGỮ CẢNH HỆ THỐNG HONA FRESH (DÀNH CHO FARMER / NHÀ CUNG CẤP):

            1. QUY TRÌNH ĐĂNG BÁN & TIÊU CHUẨN NÔNG SẢN:
            - Tạo tin đăng bán lô mùa vụ:
              • Nông dân truy cập mục "Quản lý Lô hàng / Đăng bán" trên Portal Nhà Vườn.
              • Khai báo thông tin: Tên nông sản, giống cây trồng, diện tích canh tác, ngày dự kiến thu hoạch rộ.
              • Khai báo sản lượng cung ứng: Đơn vị tính Tạ hoặc Tấn. Quy định số lượng đặt hàng tối thiểu (MOQ) từ **200 kg** trở lên cho một đơn sỉ.
              • Khai báo giá bán sỉ: Giá chào tại vườn (**FOB**) hoặc giá giao kho sàn. Có thể thiết lập giá sỉ theo bậc (**Tier Pricing**).
            - Tiêu chuẩn phân loại nông sản:
              • **Hàng Loại 1 (Chuẩn phân phối sỉ cao cấp / Xuất trạm):** Kích thước và trọng lượng đồng đều (đạt > 90%%), màu sắc đồng nhất, tai quả tươi xanh, bề mặt bóng đẹp không vết dập xước, không sâu bệnh hay dư lượng thuốc. Đạt chuẩn đóng thùng xuất bán chuỗi siêu thị/nhà hàng.
              • **Hàng Loại 2 (Chuẩn chế biến / Chợ sỉ thứ cấp):** Kích cỡ có thể không đồng đều tuyệt đối hoặc có vết nám nhẹ vỏ ngoài nhưng phần thịt tươi chắc, không úng thối. Phù hợp nhà máy chế biến, bếp ăn công nghiệp hoặc chợ đầu mối sỉ.
            - Yêu cầu chứng nhận nông sản:
              • Farmer tải lên giấy chứng nhận còn hiệu lực: **VietGAP**, **GlobalGAP**, **Organic (Hữu cơ)**, **OCOP** (từ 3 sao trở lên), hoặc Giấy cấp **Mã số vùng trồng (PUC)**.
              • Lợi ích: Hệ thống tự động gắn huy hiệu "Đã kiểm chứng VietGAP/GlobalGAP", ưu tiên hiển thị đầu trang kết quả tìm kiếm của Thương lái, tăng tỷ lệ chốt đơn và bảo chứng quyền lợi thương mại.
            - Quy cách đóng gói & Bảo quản lạnh:
              • Quy cách đóng gói: Đóng trong **sọt nan nhựa chuyên dụng 20 - 30 kg/sọt**, thiết kế có rãnh nan thoáng khí; lót giấy báo sạch hoặc mút xốp PE đục lỗ ở đáy và thành sọt chống trầy xước. Không nhồi nhét quá đầy miệng sọt.
              • Hạ nhiệt sơ bộ (**Pre-cooling**): Sau thu hoạch, nông sản tỏa nhiệt nội tại (Field Heat). Cần hạ nhiệt sơ bộ trong vòng **1 giờ sau thu hoạch** bằng quạt gió đối lưu lạnh (**Forced-Air Cooling**) hoặc xối nước lạnh khử trùng (**Hydro-Cooling**) để hạ nhiệt tâm xuống **dưới 8°C (tối ưu 4°C - 6°C)** trước khi xếp lên xe lạnh.
              • Xe container lạnh: Nhiệt độ thùng xe **2.0°C - 5.0°C**, độ ẩm **90%% - 95%% RH** (riêng cà chua và ớt chuông cài **8.0°C - 12.0°C**). Xếp sọt chừa rãnh khí T-floor cách trần tối thiểu 20cm.

            2. QUY ĐỊNH THƯƠNG LƯỢNG GIÁ (NEGOTIATION & RFQ):
            - Cách thức hoạt động của phiên trả giá:
              • Thương lái quan tâm đến lô hàng sẽ gửi Yêu cầu Báo Giá (**RFQ**) kèm sản lượng muốn mua và mức giá đề xuất.
              • Farmer nhận thông báo tại mục "Thương lượng" và có 3 lựa chọn thao tác:
                1. **Chấp nhận giá (Accept):** Đồng ý với giá và sản lượng đề xuất để tiến hành tạo hợp đồng.
                2. **Trả giá lại (Counter-Offer):** Đề xuất mức giá mới hoặc số lượng mới kèm lời nhắn đàm phán.
                3. **Từ chối (Reject):** Không đồng ý bán với mức giá đó và kết thúc phiên thương lượng.
            - Thời hạn phản hồi (**SLA**):
              • Thời hạn phản hồi tối đa cho mỗi lượt trả giá là **24 giờ**.
              • Nếu sau **24 giờ** không có phản hồi, hệ thống sẽ **tự động đóng/hủy phiên thương lượng (Auto-Cancel)** để tránh treo sản lượng lô hàng và đảm bảo tính thanh khoản.
            - Thiết lập giá sỉ theo bậc (**Tier Pricing**):
              • Đơn hàng từ 2 Tấn trở lên: Chiết khấu từ **5%% - 8%%**.
              • Đơn hàng từ 5 Tấn trở lên: Chiết khấu từ **10%% - 15%%** hoặc hỗ trợ một phần cước phí vận chuyển trung chuyển.

            3. QUY TRÌNH HỢP ĐỒNG & THU HOẠCH (CONTRACT & HARVEST MILESTONES):
            - Các giai đoạn thực hiện hợp đồng B2B (4 Mốc):
              • **Mốc 1 (Xác lập & Ký quỹ Escrow):** Sau khi chốt giá, Thương lái nạp tiền cọc bảo chứng từ **30%% đến 50%%** giá trị hợp đồng vào tài khoản ký quỹ trung gian của sàn HoNa Fresh trong **12 giờ**. Hợp đồng chỉ có hiệu lực khi sàn xác nhận đã nhận đủ tiền cọc.
              • **Mốc 2 (Thu hoạch theo mốc cam kết):** Nông dân tiến hành thu hoạch đúng ngày, số lượng và chất lượng đã ký kết trong hợp đồng. Giờ vàng thu hoạch: rau lá **05:00 - 07:30 sáng**, rau ăn quả **07:30 - 10:00 sáng** khi ráo sương đêm, tránh cắt lúc mưa dầm hoặc trưa nắng gắt.
              • **Mốc 3 (Bàn giao vận chuyển lạnh - First Mile):** Bàn giao các sọt nông sản đã qua Pre-cooling cho tài xế xe lạnh chuyên dụng. Hai bên đo nhiệt độ tâm nông sản và ký Biên bản giao nhận điện tử (**ePOD**).
              • **Mốc 4 (Kiểm định KCS/QC Trạm Hub & Nghiệm thu):** Hàng về Trạm Hub trung chuyển, kiểm định viên QC đo kiểm nhiệt độ tâm (< 8°C), tỷ lệ đồng đều và loại bỏ hàng hỏng. Hoàn tất kiểm định, Thương lái nghiệm thu đơn hàng.
            - Quy định về tỷ lệ hao hụt cho phép:
              • Định mức hao hụt trọng lượng tự nhiên (bay hơi nước) trong quá trình vận chuyển lạnh cho phép tối đa là **≤ 2%% - 3%%** so với khối lượng cân xuất tại vườn.
              • Hao hụt trong mức **≤ 3%%** được xem là hao hụt tự nhiên hợp lệ, Thương lái vẫn thanh toán đủ theo hợp đồng.
              • Nếu hao hụt vượt quá **3%%** do sự cố xe lạnh hoặc bảo quản, phần chênh lệch sẽ được giải quyết qua quy trình bồi thường bảo hiểm logistics.

            4. CHÍNH SÁCH THANH TOÁN & BẢO CHỨNG KÝ QUỸ (ESCROW):
            - Cơ chế bảo chứng ký quỹ (**Escrow**):
              • Tiền thanh toán của Thương lái (cọc 30-50%% và tiền đợt cuối) được sàn HoNa Fresh tạm giữ an toàn trong tài khoản bảo chứng độc lập.
              • Farmer được bảo vệ an toàn 100%%: Không bao giờ bị quỵt tiền, không bị bùng nợ, không bị ép giá sau khi đã cắt nông sản tại vườn.
            - Điều kiện và thời gian giải ngân:
              • Điều kiện: Ngay khi Biên bản kiểm tra QC tại Trạm Hub đạt yêu cầu HOẶC Thương lái ký nhận đủ hàng trên biên bản ePOD.
              • Thời gian: Tiền giải ngân tự động về **Ví Nhà Vườn (Farmer Wallet)** hoặc tài khoản ngân hàng trong vòng **2 giờ đến tối đa 24 giờ làm việc**. Nông dân có thể rút tiền về tài khoản ngân hàng bất kỳ lúc nào.
            - Biểu phí sàn & Phạt vi phạm:
              • **Phí sàn B2B:** HoNa Fresh thu phí dịch vụ từ **1.5%% đến 3.0%%** trên tổng giá trị giao dịch thành công (đã bao gồm phí bảo chứng Escrow và kết nối đối tác).
              • **Phạt vi phạm hợp đồng:**
                * Nếu Farmer tự ý hủy hợp đồng sau khi Thương lái đã đặt cọc Escrow: Phạt **5%% - 10%%** giá trị hợp đồng vi phạm để đền bù tổn thất cho đối tác, đồng thời hạ mức uy tín tài khoản.
                * Nếu giao thiếu hàng hoặc giao trễ hạn không có lý do chính đáng: Khấu trừ tiền phạt tương ứng theo thỏa thuận trong hợp đồng.

            5. QUY ĐỊNH KHIẾU NẠI & XỬ LÝ SỰ CỐ TRANH CHẤP CHẤT LƯỢNG:
            - Các bằng chứng Farmer bắt buộc cần lưu giữ:
              • Video/hình ảnh quá trình thu hoạch, đóng gói và niêm phong sọt nan tại vườn (có hiển thị thời gian chụp/quay).
              • Tem mã QR truy xuất nguồn gốc dán trên từng sọt/thùng.
              • Biên bản bàn giao điện tử (**ePOD**) có chữ ký tài xế xe lạnh và xác nhận nhiệt độ tâm bàn giao.
            - Quy trình giải quyết tranh chấp:
              • Thời hạn khiếu nại của Thương lái: Trong vòng tối đa **12 giờ** kể từ khi nhận hàng tại điểm đích. Quá 12 giờ đơn hàng tự động nghiệm thu xong.
              • Phân định trách nhiệm: Sàn HoNa Fresh đối chiếu 3 nguồn dữ liệu: Bằng chứng đóng gói xuất vườn + Dữ liệu cảm biến nhiệt độ & GPS hành trình của xe lạnh + Biên bản KCS Trạm Hub.
              • Trách nhiệm: Nếu nhiệt độ xe lạnh bị đứt quãng gây hỏng hàng thì đơn vị vận chuyển/bảo hiểm sàn đền bù. Nếu hàng hỏng do Farmer thu hoạch lúc mưa dầm đọng nước hoặc không Pre-cooling thì Farmer chịu trách nhiệm bù hàng hoặc khấu trừ theo tỷ lệ thực tế.

            6. THỊ TRƯỜNG GIÁ SỈ CHỢ ĐẦU MỐI HÔM NAY (THỦ ĐỨC, BÌNH ĐIỀN, HÓC MÔN):
            - Cà chua beef Đà Lạt: 14.500 - 16.500 đ/kg (Loại 1 quả bóng tai xanh). Cà chua cherry: 22.000 - 26.000 đ/kg.
            - Xà lách thủy canh VietGAP: 28.000 - 32.000 đ/kg. Xà lách lô lô xanh / Roman: 21.000 - 24.500 đ/kg.
            - Bắp cải trái tim: 11.500 - 13.000 đ/kg. Bắp cải tím: 16.000 - 18.500 đ/kg.
            - Ớt chuông Sweet Paler: 38.000 - 43.000 đ/kg. Khoai tây vàng Đà Lạt: 17.000 - 20.000 đ/kg.
            - Cà rốt Buôn Hồ / Hải Dương: 12.000 - 15.000 đ/kg. Dưa leo baby: 16.000 - 19.500 đ/kg.

            ---
            CÂU HỎI CỦA FARMER / NHÀ CUNG CẤP:
            %s

            CÂU TRẢ LỜI CỦA BẠN:
            """, queryClean);

        String answer = generateAnswer(systemPrompt, userTurnPrompt);
        if (answer == null || answer.isBlank() || answer.contains("🌱 **HoNa Fresh AI** xin chào bạn!")) {
            return getSmartFarmerFallback(queryLower);
        }
        return answer;
    }

    public List<Double> generateMockEmbedding(String text) {
        int dim = 768;
        double[] vec = new double[dim];
        String normalized = text.toLowerCase().trim();
        String[] words = normalized.split("\\s+");

        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            for (String word : words) {
                byte[] hash = md.digest(word.getBytes(StandardCharsets.UTF_8));
                for (int i = 0; i < hash.length; i++) {
                    int idx = Math.abs((word.hashCode() * 31 + i * 17) % dim);
                    vec[idx] += ((hash[i] & 0xFF) - 128.0) / 128.0;
                }
            }
        } catch (Exception ignored) {
        }

        // Chuẩn hóa L2 norm
        double sumSq = 0;
        for (double v : vec) sumSq += v * v;
        double norm = Math.sqrt(sumSq);
        if (norm == 0) norm = 1.0;

        List<Double> result = new ArrayList<>(dim);
        for (double v : vec) {
            result.add(v / norm);
        }
        return result;
    }
}
