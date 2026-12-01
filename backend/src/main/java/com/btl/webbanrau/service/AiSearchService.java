package com.btl.webbanrau.service;

import com.btl.webbanrau.dto.response.AiChatResponse;
import com.btl.webbanrau.dto.response.HybridSearchResponse;
import com.btl.webbanrau.dto.response.ProductResponse;
import com.btl.webbanrau.dto.response.SemanticSearchResponse;
import com.btl.webbanrau.model.HarvestLot;
import com.btl.webbanrau.model.Product;
import com.btl.webbanrau.repository.HarvestLotRepository;
import com.btl.webbanrau.repository.ProductRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Slf4j
public class AiSearchService {

    private final GeminiService geminiService;
    private final ProductRepository productRepository;
    private final HarvestLotRepository harvestLotRepository;
    private final ProductService productService;
    private final JdbcTemplate jdbcTemplate;

    /**
     * Đồng bộ vector embedding cho các sản phẩm trong database
     */
    @Transactional
    public int syncAllProductEmbeddings() {
        List<Product> products = productRepository.findAll();
        int count = 0;

        boolean canCallGemini = geminiService.hasApiKey() && geminiService.testEmbeddingCall();

        for (Product product : products) {
            String semanticText = buildSemanticText(product);
            List<Double> vector;
            if (canCallGemini) {
                vector = geminiService.getEmbedding(semanticText);
            } else {
                vector = geminiService.generateMockEmbedding(semanticText);
            }
            String vectorStr = formatVector(vector);

            String sql = "UPDATE products SET embedding = cast(? as vector) WHERE id = ?";
            jdbcTemplate.update(sql, vectorStr, product.getId());
            count++;
        }

        try {
            jdbcTemplate.execute("REINDEX INDEX products_embedding_hnsw_idx;");
        } catch (Exception e) {
            log.warn("Reindex index error: {}", e.getMessage());
        }

        List<HarvestLot> lots = harvestLotRepository.findAll();
        for (HarvestLot lot : lots) {
            if (syncHarvestLotEmbeddingInternal(lot, canCallGemini)) {
                count++;
            }
        }
        try {
            jdbcTemplate.execute("REINDEX INDEX harvest_lots_embedding_hnsw_idx;");
        } catch (Exception e) {
            log.warn("Reindex harvest_lots index error: {}", e.getMessage());
        }

        log.info("Đã đồng bộ vector embedding thành công cho {} bản ghi (products + harvest_lots).", count);
        return count;
    }

    public void syncHarvestLotEmbeddingAsync(Long lotId) {
        if (lotId == null) return;
        CompletableFuture.runAsync(() -> {
            try {
                harvestLotRepository.findById(lotId).ifPresent(lot -> {
                    boolean canCallGemini = geminiService.hasApiKey();
                    syncHarvestLotEmbeddingInternal(lot, canCallGemini);
                });
            } catch (Exception e) {
                log.warn("Không thể đồng bộ embedding nền cho lô {}: {}", lotId, e.getMessage());
            }
        });
    }

    private boolean syncHarvestLotEmbeddingInternal(HarvestLot lot, boolean canCallGemini) {
        if (lot == null || lot.getId() == null) return false;
        String semanticText = buildLotSemanticText(lot);
        List<Double> vector = canCallGemini
                ? geminiService.getEmbedding(semanticText)
                : geminiService.generateMockEmbedding(semanticText);
        if (vector == null || vector.isEmpty()) return false;
        jdbcTemplate.update(
                "UPDATE harvest_lots SET embedding = cast(? as vector) WHERE id = ?",
                formatVector(vector),
                lot.getId()
        );
        return true;
    }

    /**
     * Tìm kiếm ngữ nghĩa bằng pgvector Cosine Distance (Tối ưu map trực tiếp)
     */
    public SemanticSearchResponse searchByVector(String query, int limit) {
        if (query == null || query.trim().isEmpty()) {
            return SemanticSearchResponse.builder()
                    .query(query)
                    .totalMatches(0)
                    .items(Collections.emptyList())
                    .build();
        }

        List<Double> queryVector = geminiService.getEmbedding(query.trim());
        String vectorStr = formatVector(queryVector);
        int fetchSize = Math.max(10, limit * 2);

        List<Map<String, Object>> lotRows = jdbcTemplate.queryForList("""
            SELECT id, 1 - (embedding <=> cast(? as vector)) AS similarity
            FROM harvest_lots
            WHERE status = 'OPEN' AND embedding IS NOT NULL
            ORDER BY embedding <=> cast(? as vector) ASC
            LIMIT ?
        """, vectorStr, vectorStr, fetchSize);

        List<Map<String, Object>> prodRows = jdbcTemplate.queryForList("""
            SELECT id, 1 - (embedding <=> cast(? as vector)) AS similarity
            FROM products
            WHERE is_active = true AND embedding IS NOT NULL
            ORDER BY embedding <=> cast(? as vector) ASC
            LIMIT ?
        """, vectorStr, vectorStr, fetchSize);

        List<SemanticSearchResponse.SemanticProductItem> candidates = new ArrayList<>();
        Set<String> seenNames = new HashSet<>();

        for (Map<String, Object> row : lotRows) {
            Long lotId = ((Number) row.get("id")).longValue();
            Double similarity = ((Number) row.get("similarity")).doubleValue();
            if (similarity < 0.08) continue;
            harvestLotRepository.findById(lotId).ifPresent(lot -> {
                String normName = lot.getProductName() != null ? lot.getProductName().trim().toLowerCase() : "";
                seenNames.add(normName);
                candidates.add(SemanticSearchResponse.SemanticProductItem.builder()
                        .product(mapLotToProductResponse(lot))
                        .similarity(Math.round((similarity + 0.02) * 100.0) / 100.0)
                        .build());
            });
        }

        for (Map<String, Object> row : prodRows) {
            Long productId = ((Number) row.get("id")).longValue();
            Double similarity = ((Number) row.get("similarity")).doubleValue();
            if (similarity < 0.08) continue;
            productRepository.findById(productId).ifPresent(p -> {
                String normName = p.getName() != null ? p.getName().trim().toLowerCase() : "";
                if (seenNames.add(normName)) {
                    ProductResponse pResp = productService.mapToResponse(p);
                    pResp.setSourceType("PRODUCT");
                    candidates.add(SemanticSearchResponse.SemanticProductItem.builder()
                            .product(pResp)
                            .similarity(Math.round(similarity * 100.0) / 100.0)
                            .build());
                }
            });
        }

        List<SemanticSearchResponse.SemanticProductItem> items = candidates.stream()
                .sorted((a, b) -> Double.compare(
                        b.getSimilarity() != null ? b.getSimilarity() : 0.0,
                        a.getSimilarity() != null ? a.getSimilarity() : 0.0))
                .limit(Math.max(1, limit))
                .toList();

        return SemanticSearchResponse.builder()
                .query(query)
                .totalMatches(items.size())
                .items(items)
                .build();
    }

    /**
     * 4. Hybrid Search (Tìm kiếm lai - Kết hợp PostgreSQL Keyword + Vector pgvector bằng thuật toán Reciprocal Rank Fusion - RRF)
     */
    public HybridSearchResponse hybridSearch(String query, int limit) {
        if (query == null || query.trim().isEmpty()) {
            return HybridSearchResponse.builder()
                    .query(query)
                    .totalMatches(0)
                    .searchStrategy("HYBRID_RRF")
                    .items(Collections.emptyList())
                    .build();
        }

        String cleanQuery = query.trim();
        String queryLower = cleanQuery.toLowerCase();
        int poolSize = Math.max(30, limit * 3);

        List<String> sqlRankedKeys = new ArrayList<>();
        try {
            String expandedTerm = cleanQuery;
            if (queryLower.contains("canh chua")) {
                expandedTerm = "cà chua|đậu bắp|bạc hà|dọc mùng|khóm|dứa|ngò gai|rau muống|thơm|me";
            } else if (queryLower.contains("nấu lẩu") || queryLower.contains("ăn lẩu") || queryLower.contains("lẩu")) {
                expandedTerm = "nấm|cải thảo|rau muống|hoa chuối|bắp ngọt|mồng tơi|đậu phụ";
            } else if (queryLower.contains("xào tỏi") || queryLower.contains("món xào") || queryLower.contains("xào")) {
                expandedTerm = "cải thìa|bông cải|đậu cove|rau muống|bắp cải|đậu bắp";
            } else if (queryLower.contains("salad") || queryLower.contains("trộn") || queryLower.contains("giảm cân")) {
                expandedTerm = "xà lách|dưa leo|cà chua|bắp cải|ớt chuông|cải bó xôi";
            } else if (queryLower.contains("canh") || queryLower.contains("súp") || queryLower.contains("hầm")) {
                expandedTerm = "bí đỏ|cà rốt|khoai tây|cải bó xôi|rau ngót|bắp cải";
            }

            String likePattern = "%" + queryLower + "%";
            List<Map<String, Object>> lotSqlRows = jdbcTemplate.queryForList("""
                SELECT id FROM harvest_lots
                WHERE status = 'OPEN' AND (
                    LOWER(product_name) LIKE ? OR LOWER(coalesce(region, '')) LIKE ?
                    OR LOWER(coalesce(warehouse_location, '')) LIKE ? OR LOWER(coalesce(farmer_name, '')) LIKE ?
                    OR LOWER(coalesce(audit_note, '')) LIKE ?
                    OR (CASE WHEN ? != ? THEN (
                        LOWER(product_name) ~* ? OR LOWER(coalesce(audit_note, '')) ~* ?
                    ) ELSE false END)
                )
                ORDER BY (
                    CASE
                        WHEN LOWER(product_name) = ? THEN 1
                        WHEN LOWER(product_name) LIKE ? THEN 2
                        ELSE 3
                    END
                ) ASC, id DESC
                LIMIT ?
            """,
                    likePattern, likePattern, likePattern, likePattern, likePattern,
                    expandedTerm, cleanQuery, expandedTerm.toLowerCase(), expandedTerm.toLowerCase(),
                    queryLower, queryLower + "%",
                    poolSize
            );
            for (Map<String, Object> row : lotSqlRows) {
                sqlRankedKeys.add("LOT:" + ((Number) row.get("id")).longValue());
            }

            List<Map<String, Object>> sqlRows = jdbcTemplate.queryForList("""
                SELECT id FROM products
                WHERE is_active = true AND (
                    LOWER(name) LIKE ? OR LOWER(slug) LIKE ? OR LOWER(origin) LIKE ?
                    OR LOWER(brand) LIKE ? OR LOWER(description) LIKE ?
                    OR (CASE WHEN ? != ? THEN (
                        LOWER(name) ~* ? OR LOWER(description) ~* ?
                    ) ELSE false END)
                )
                ORDER BY (
                    CASE
                        WHEN LOWER(name) = ? THEN 1
                        WHEN LOWER(name) LIKE ? THEN 2
                        WHEN LOWER(origin) LIKE ? THEN 3
                        ELSE 4
                    END
                ) ASC, id DESC
                LIMIT ?
            """,
                    likePattern, likePattern, likePattern, likePattern, likePattern,
                    expandedTerm, cleanQuery, expandedTerm.toLowerCase(), expandedTerm.toLowerCase(),
                    queryLower, queryLower + "%", likePattern,
                    poolSize
            );
            for (Map<String, Object> row : sqlRows) {
                sqlRankedKeys.add("PROD:" + ((Number) row.get("id")).longValue());
            }
        } catch (Exception e) {
            log.warn("SQL Keyword search failed in Hybrid Search: {}", e.getMessage());
        }

        List<String> vectorRankedKeys = new ArrayList<>();
        Map<String, Double> similarityMap = new HashMap<>();
        try {
            List<Double> queryVector = geminiService.getEmbedding(cleanQuery);
            String vectorStr = formatVector(queryVector);

            List<Map<String, Object>> lotVecRows = jdbcTemplate.queryForList("""
                SELECT id, 1 - (embedding <=> cast(? as vector)) AS similarity
                FROM harvest_lots
                WHERE status = 'OPEN' AND embedding IS NOT NULL
                ORDER BY embedding <=> cast(? as vector) ASC
                LIMIT ?
            """, vectorStr, vectorStr, poolSize);
            for (Map<String, Object> row : lotVecRows) {
                Double sim = ((Number) row.get("similarity")).doubleValue();
                if (sim >= 0.08) {
                    String key = "LOT:" + ((Number) row.get("id")).longValue();
                    vectorRankedKeys.add(key);
                    similarityMap.put(key, sim);
                }
            }

            List<Map<String, Object>> vecRows = jdbcTemplate.queryForList("""
                SELECT id, 1 - (embedding <=> cast(? as vector)) AS similarity
                FROM products
                WHERE is_active = true AND embedding IS NOT NULL
                ORDER BY embedding <=> cast(? as vector) ASC
                LIMIT ?
            """, vectorStr, vectorStr, poolSize);
            for (Map<String, Object> row : vecRows) {
                Double sim = ((Number) row.get("similarity")).doubleValue();
                if (sim >= 0.08) {
                    String key = "PROD:" + ((Number) row.get("id")).longValue();
                    vectorRankedKeys.add(key);
                    similarityMap.put(key, sim);
                }
            }
        } catch (Exception e) {
            log.warn("Vector search failed in Hybrid Search: {}", e.getMessage());
        }

        if (sqlRankedKeys.isEmpty() && vectorRankedKeys.isEmpty()) {
            return HybridSearchResponse.builder()
                    .query(cleanQuery)
                    .totalMatches(0)
                    .searchStrategy("HYBRID_RRF")
                    .items(Collections.emptyList())
                    .build();
        }

        final double k = 60.0;
        Map<String, Double> rrfScores = new HashMap<>();

        for (int rank = 0; rank < sqlRankedKeys.size(); rank++) {
            String key = sqlRankedKeys.get(rank);
            double bonus = key.startsWith("LOT:") ? 0.002 : 0.0;
            rrfScores.put(key, rrfScores.getOrDefault(key, 0.0) + (1.0 / (k + rank + 1)) + bonus);
        }

        for (int rank = 0; rank < vectorRankedKeys.size(); rank++) {
            String key = vectorRankedKeys.get(rank);
            double bonus = key.startsWith("LOT:") ? 0.002 : 0.0;
            rrfScores.put(key, rrfScores.getOrDefault(key, 0.0) + (1.0 / (k + rank + 1)) + bonus);
        }

        List<Map.Entry<String, Double>> sortedEntries = rrfScores.entrySet().stream()
                .sorted((a, b) -> Double.compare(b.getValue(), a.getValue()))
                .toList();

        List<HybridSearchResponse.HybridProductItem> items = new ArrayList<>();
        Set<String> seenNames = new HashSet<>();
        for (Map.Entry<String, Double> entry : sortedEntries) {
            if (items.size() >= limit) break;
            String key = entry.getKey();
            Double score = Math.round(entry.getValue() * 10000.0) / 10000.0;
            Double rawSim = similarityMap.get(key);
            final Double finalSim = (rawSim != null) ? (Math.round(rawSim * 100.0) / 100.0) : null;

            boolean inSql = sqlRankedKeys.contains(key);
            boolean inVec = vectorRankedKeys.contains(key);
            String matchType = (inSql && inVec) ? "HYBRID" : (inVec ? "SEMANTIC_VECTOR" : "KEYWORD_EXACT");

            if (key.startsWith("LOT:")) {
                Long lotId = Long.parseLong(key.substring(4));
                harvestLotRepository.findById(lotId).ifPresent(lot -> {
                    String normName = lot.getProductName() != null ? lot.getProductName().trim().toLowerCase() : "";
                    if (seenNames.add(normName)) {
                        items.add(HybridSearchResponse.HybridProductItem.builder()
                                .product(mapLotToProductResponse(lot))
                                .rrfScore(score)
                                .similarity(finalSim)
                                .matchType(matchType)
                                .build());
                    }
                });
            } else {
                Long prodId = Long.parseLong(key.substring(5));
                productRepository.findById(prodId).ifPresent(p -> {
                    String normName = p.getName() != null ? p.getName().trim().toLowerCase() : "";
                    if (seenNames.add(normName)) {
                        ProductResponse pResp = productService.mapToResponse(p);
                        pResp.setSourceType("PRODUCT");
                        items.add(HybridSearchResponse.HybridProductItem.builder()
                                .product(pResp)
                                .rrfScore(score)
                                .similarity(finalSim)
                                .matchType(matchType)
                                .build());
                    }
                });
            }
        }

        return HybridSearchResponse.builder()
                .query(cleanQuery)
                .totalMatches(items.size())
                .searchStrategy("HYBRID_RRF (harvest_lots + products · PostgreSQL SQL + pgvector)")
                .items(items)
                .build();
    }

    /**
     * Gợi ý sản phẩm tương tự bằng Cosine Similarity trong Vector Database
     */
    public List<ProductResponse> findSimilarProducts(Long productId, int limit) {
        if (productId == null) return Collections.emptyList();

        String sql = """
            SELECT p2.id, 1 - (p2.embedding <=> p1.embedding) AS similarity
            FROM products p1, products p2
            WHERE p1.id = ? 
              AND p2.id != p1.id 
              AND p2.is_active = true 
              AND p1.embedding IS NOT NULL
              AND p2.embedding IS NOT NULL
            ORDER BY p2.embedding <=> p1.embedding ASC
            LIMIT ?
        """;

        List<Map<String, Object>> rows = jdbcTemplate.queryForList(sql, productId, Math.max(1, limit));
        List<ProductResponse> result = new ArrayList<>();

        for (Map<String, Object> row : rows) {
            Long id = ((Number) row.get("id")).longValue();
            productRepository.findById(id).ifPresent(p -> result.add(productService.mapToResponse(p)));
        }

        // Fallback: Nếu sản phẩm chưa có vector, lấy theo danh mục cùng loại
        if (result.isEmpty()) {
            productRepository.findById(productId).ifPresent(p -> {
                if (p.getCategory() != null) {
                    List<Product> sameCat = productRepository.findByCategoryIdAndIsActiveTrue(p.getCategory().getId());
                    sameCat.stream()
                            .filter(other -> !other.getId().equals(productId))
                            .limit(limit)
                            .forEach(other -> result.add(productService.mapToResponse(other)));
                }
            });
        }

        return result;
    }

    public List<ProductResponse> findSimilarProductsBySlug(String slug, int limit) {
        return productRepository.findBySlug(slug)
                .map(p -> findSimilarProducts(p.getId(), limit))
                .orElse(Collections.emptyList());
    }

    /**
     * Guardrail: Kiểm tra xem người dùng có hỏi các chủ đề ngoài lề bị cấm không
     */
    private boolean isOffTopicQuery(String text) {
        if (text == null) return false;
        String lower = text.toLowerCase().trim();
        String[] offTopicPatterns = {
            "viết code", "viết chương trình", "python", "javascript", "java code", "html", "css",
            "giải toán", "phương trình", "đạo hàm", "tích phân", "hình học", "bài toán",
            "chính trị", "bầu cử", "tổng thống", "đảng phái", "chiến tranh", "tôn giáo",
            "người nổi tiếng", "ca sĩ", "diễn viên", "thời tiết ngày mai", "xem bói", "tử vi"
        };
        for (String pattern : offTopicPatterns) {
            if (lower.contains(pattern)) {
                return true;
            }
        }
        return false;
    }

    /**
     * RAG (Retrieval-Augmented Generation) Chatbot với Tốc Độ Phản Hồi Tối Ưu Cao
     */
    public AiChatResponse chatWithRag(String userQuery) {
        String queryLower = (userQuery != null) ? userQuery.toLowerCase().trim() : "";

        // GUARDRAIL 2 (RULE 2): TỪ CHỐI NGOÀI LỀ LỊCH SỰ NGAY LẬP TỨC (0ms)
        if (isOffTopicQuery(queryLower)) {
            String politeRefusal = "Xin lỗi anh/chị, chuyên môn của em là hỗ trợ thông tin về các mặt hàng nông sản và giao dịch trên hệ thống. Anh/chị có đang cần tìm nguồn hàng hoặc nhà cung cấp nào không ạ?";
            return AiChatResponse.builder()
                    .answer(politeRefusal)
                    .recommendedProducts(Collections.emptyList())
                    .hotDeals(Collections.emptyList())
                    .hasGeminiKey(geminiService.hasApiKey())
                    .modelUsed("HoNa Fresh Guardrail Safe Agent")
                    .build();
        }

        String matchedLocation = null;
        String matchedKey = null;

        // 1. Nhận diện địa danh từ điển (in-memory, siêu nhanh)
        for (Map.Entry<String, String> entry : ProductService.LOCATION_PATTERNS.entrySet()) {
            if (queryLower.contains(entry.getKey())) {
                matchedKey = entry.getKey();
                matchedLocation = entry.getValue();
                break;
            }
        }

        // 2. Nhận diện các từ khóa ngành hàng nông sản cụ thể
        String[] productKeywords = {
            "nấm", "cải", "xà lách", "cà chua", "cà rốt", "ớt chuông", "ớt", "khoai tây", "khoai",
            "bí đỏ", "bắp cải", "su su", "rau muống", "rau dền", "đậu bắp", "chanh", "dưa", "hành", "tỏi"
        };
        String matchedProductKeyword = null;
        for (String pk : productKeywords) {
            if (queryLower.contains(pk)) {
                matchedProductKeyword = pk;
                break;
            }
        }

        List<ProductResponse> recommendedProducts = new ArrayList<>();

        if (matchedLocation != null) {
            // Khách hỏi đích danh địa phương: SQL nhanh lấy thẳng sản phẩm
            String productTerm = (matchedProductKeyword != null) ? matchedProductKeyword :
                    queryLower.replace(matchedKey, " ")
                            .replaceAll("\\b(ở|tại|vùng|khu vực|tỉnh|thành phố|tp|huyện|thị xã|sản phẩm|nông sản|lô|cho tôi|muốn|tìm|có|không)\\b", " ")
                            .replaceAll("\\s+", " ")
                            .trim();

            List<Product> matchedProducts;
            if (!productTerm.isEmpty()) {
                String sql = "SELECT * FROM products WHERE is_active = true AND " +
                        "(LOWER(origin) LIKE ? OR LOWER(brand) LIKE ?) AND " +
                        "(LOWER(name) LIKE ? OR LOWER(description) LIKE ?) LIMIT 5";
                matchedProducts = jdbcTemplate.query(sql,
                        (rs, rowNum) -> productRepository.findById(rs.getLong("id")).orElse(null),
                        "%" + matchedLocation.toLowerCase() + "%",
                        "%" + matchedLocation.toLowerCase() + "%",
                        "%" + productTerm + "%",
                        "%" + productTerm + "%");
                matchedProducts = matchedProducts.stream().filter(Objects::nonNull).toList();
            } else {
                matchedProducts = Collections.emptyList();
            }

            if (matchedProducts.isEmpty()) {
                String sql = "SELECT * FROM products WHERE is_active = true AND " +
                        "(LOWER(origin) LIKE ? OR LOWER(brand) LIKE ?) LIMIT 5";
                matchedProducts = jdbcTemplate.query(sql,
                        (rs, rowNum) -> productRepository.findById(rs.getLong("id")).orElse(null),
                        "%" + matchedLocation.toLowerCase() + "%",
                        "%" + matchedLocation.toLowerCase() + "%");
                matchedProducts = matchedProducts.stream().filter(Objects::nonNull).toList();
            }

            recommendedProducts = matchedProducts.stream()
                    .map(productService::mapToResponse)
                    .collect(Collectors.toList());
        } else if (matchedProductKeyword != null) {
            // Khách hỏi theo loại nông sản cụ thể
            String sql = "SELECT * FROM products WHERE is_active = true AND " +
                    "(LOWER(name) LIKE ? OR LOWER(category_slug) LIKE ? OR LOWER(description) LIKE ?) " +
                    "ORDER BY is_featured DESC LIMIT 5";
            List<Product> matchedProducts = jdbcTemplate.query(sql,
                    (rs, rowNum) -> productRepository.findById(rs.getLong("id")).orElse(null),
                    "%" + matchedProductKeyword + "%",
                    "%" + matchedProductKeyword + "%",
                    "%" + matchedProductKeyword + "%");
            recommendedProducts = matchedProducts.stream()
                    .filter(Objects::nonNull)
                    .map(productService::mapToResponse)
                    .collect(Collectors.toList());
        } else if (queryLower.contains("tất cả") || queryLower.contains("danh sách") || queryLower.contains("database") || queryLower.contains("có gì") || queryLower.contains("sản phẩm nào") || queryLower.contains("bao nhiêu")) {
            // Khách hỏi tổng quan sàn
            String sql = """
                (SELECT * FROM products WHERE origin ILIKE '%Đắk Lắk%' LIMIT 1)
                UNION ALL
                (SELECT * FROM products WHERE origin ILIKE '%Đồng Nai%' LIMIT 1)
                UNION ALL
                (SELECT * FROM products WHERE origin ILIKE '%Đà Lạt%' LIMIT 1)
                UNION ALL
                (SELECT * FROM products WHERE origin ILIKE '%Gia Lai%' LIMIT 1)
                UNION ALL
                (SELECT * FROM products WHERE origin ILIKE '%Mộc Châu%' LIMIT 1)
            """;
            List<Product> sampleProducts = jdbcTemplate.query(sql,
                    (rs, rowNum) -> productRepository.findById(rs.getLong("id")).orElse(null));
            recommendedProducts = sampleProducts.stream()
                    .filter(Objects::nonNull)
                    .map(productService::mapToResponse)
                    .collect(Collectors.toList());
        } else {
            // Tìm kiếm lai thông minh Hybrid Search (pgvector + Keyword + RRF)
            HybridSearchResponse hybridResults = hybridSearch(userQuery, 6);
            recommendedProducts = hybridResults.getItems().stream()
                    .map(HybridSearchResponse.HybridProductItem::getProduct)
                    .filter(Objects::nonNull)
                    .collect(Collectors.toList());

            if (recommendedProducts.isEmpty()) {
                SemanticSearchResponse vectorResults = searchByVector(userQuery, 4);
                recommendedProducts = vectorResults.getItems().stream()
                        .map(SemanticSearchResponse.SemanticProductItem::getProduct)
                        .filter(Objects::nonNull)
                        .collect(Collectors.toList());
            }
        }

        // Lấy top 2 sản phẩm ưu đãi sỉ
        List<ProductResponse> hotDeals = new ArrayList<>();
        if (matchedLocation != null && !recommendedProducts.isEmpty()) {
            hotDeals = recommendedProducts.stream().limit(2).collect(Collectors.toList());
        } else {
            hotDeals = productRepository.findByIsFeaturedTrueAndIsActiveTrue().stream()
                    .limit(2)
                    .map(productService::mapToResponse)
                    .collect(Collectors.toList());
        }

        // Xây dựng {context} nông sản cô đọng, mật độ cao (giảm token, tăng tốc độ sinh của LLM)
        StringBuilder contextBuilder = new StringBuilder();

        // 1. CSDL rút gọn (High-Density Context)
        contextBuilder.append("""
            --- CƠ SỞ DỮ LIỆU SÀN B2B HONA FRESH (639 MÃ / 17 VÙNG TRỒNG) ---
            - ĐẮK LẮK (108 mã - HTX Buôn Hồ): Cà rốt, Củ sắn, Cải sậy, Đậu bắp, Ớt chuông. (Lô 5-35 Tấn, MOQ ≥ 200kg, VietGAP).
            - LÂM ĐỒNG (317 mã - Đà Lạt, Đơn Dương, Đức Trọng): Bắp cải tím, Cải thìa, Xà lách thủy canh, Cà chua cherry/beef, Khoai tây, Cải bó xôi (VietGAP, GlobalGAP, Organic).
            - ĐỒNG NAI (10 mã - HTX Long Khánh): Chuyên các loại Nấm sạch (Nấm bào ngư xám, Đùi gà baby, Kim châm, Đông cô tươi/khô, Nấm hương).
            - GIA LAI (100 mã - HTX Chư Prông): Bí đỏ hạt đậu, Chanh dây tím, Chuối Laba, Khoai lang mật, Bơ sáp (Organic).
            - SƠN LA (7 mã - HTX Mộc Châu): Bắp cải trái tim, Su su, Cải mèo Tây Bắc.
            - HẢI DƯƠNG & QUẢNG NINH (43 mã): Cà rốt xuất khẩu, Hành tỏi Kinh Môn, Củ cải, Dưa bao tử.
            - MIỀN TÂY (27 mã): Khóm Tân Lập, Khổ qua, Rau muống nước, Xà lách xoong Bình Minh.
            - CHÍNH SÁCH B2B: Bán buôn sỉ theo lô (Tấn/Tạ, MOQ ≥ 200kg). Đơn ≥ 2 Tấn giảm 8%, ≥ 5 Tấn giảm 15%. Giao tại vườn (FOB) hoặc xe lạnh giao kho.

            --- THỊ TRƯỜNG GIÁ NÔNG SẢN SỈ CHỢ ĐẦU MỐI HÔM NAY (THỦ ĐỨC, BÌNH ĐIỀN, HÓC MÔN) ---
            - Cà chua beef Đà Lạt: 14.500 - 16.500 đ/kg (chuẩn VietGAP đẹp, quả chắc, tai xanh).
            - Cà chua bi / Cherry đỏ: 22.000 - 26.000 đ/kg. Cà chua trứng: 15.000 - 16.500 đ/kg.
            - Xà lách lô lô xanh / Roman: 21.000 - 24.500 đ/kg (cầu tiêu thụ nhà hàng tăng 15%).
            - Xà lách mỡ / Carol: 18.000 - 20.500 đ/kg. Xà lách thủy canh VietGAP: 28.000 - 32.000 đ/kg.
            - Bắp cải trái tim: 11.500 - 13.000 đ/kg. Bắp cải tím: 16.000 - 18.500 đ/kg.
            - Ớt chuông Sweet Paler / Đà Lạt: 38.000 - 43.000 đ/kg (đỏ/vàng), ớt chuông xanh: 30.000 - 34.000 đ/kg.
            - Khoai tây vàng Đà Lạt: 17.000 - 20.000 đ/kg. Cà rốt Buôn Hồ / Hải Dương: 12.000 - 15.000 đ/kg.
            - Dưa leo baby: 16.000 - 19.500 đ/kg. Cải thìa / Cải ngọt: 13.000 - 16.000 đ/kg. Cải bó xôi: 22.000 - 26.000 đ/kg.
            - Nấm sạch các loại (Bào ngư, đùi gà, kim châm, đông cô): 45.000 - 75.000 đ/kg.
            - Xu hướng & Khuyến nghị: Giá sỉ theo bậc (Tier pricing) hiện đang khớp rất tốt các hợp đồng xe tải container lạnh giao các trạm trung chuyển TP.HCM.

            --- QUY CHUẨN KHUNG GIỜ THU HOẠCH LÝ TƯỞNG THEO CHUỖI CUNG ỨNG LẠNH ---
            1. Rau ăn lá (Xà lách thủy canh, xà lách cuộn, cải thìa, cải ngọt, cải bó xôi, rau thơm):
               - Khung giờ vàng: 05:00 - 07:30 sáng hoặc sau 16:30 chiều.
               - Cơ chế sinh lý: Cây vừa kết thúc hô hấp đêm và tích lũy quang hợp, mô tế bào ngậm nước căng mọng, giữ độ giòn ngọt Brix cao nhất.
               - Tuyệt đối tránh: Thu hoạch lúc trưa nắng gắt (10:30 - 14:30) khiến lá thoát hơi nước cấp tốc, khi đưa vào trạm lạnh dễ bị sốc nhiệt và thâm viền mép lá.
            2. Rau ăn quả (Cà chua, ớt chuông, dưa leo baby, đậu bắp):
               - Khung giờ vàng: 07:30 - 10:00 sáng sau khi ráo sương đêm.
               - Yêu cầu: Độ ẩm vỏ quả < 85% để tránh đọng ẩm cuống gây mốc cuống và thối nhũn vi khuẩn khi đóng thùng. Tránh hái lúc trời mưa dầm.
            3. Rau ăn củ (Cà rốt, khoai tây, củ dền, củ sắn):
               - Khung giờ vàng: 06:00 - 09:00 sáng khi mặt đất ráo nhẹ, giúp thu hoạch củ sạch sẽ, không bết dính bùn đất hoặc bị khô cứng đứt rễ.
            4. Nấm sạch các loại:
               - Khung giờ vàng: 04:30 - 06:30 sáng khi tai nấm vừa mở biên độ 80%, thu hái nhẹ nhàng trong phòng lạnh khép kín giữ trọn tán nấm.

            --- KỸ THUẬT HẠ NHIỆT SƠ BỘ (PRE-COOLING) & TIÊU CHUẨN XE LẠNH GIAO TRẠM ---
            - Mục đích sống còn: Nông sản sau cắt tiếp tục hô hấp và tỏa nhiệt nội tại (Field Heat). Nếu đưa ngay vào xe lạnh, máy lạnh xe không đủ công suất hạ nhiệt cấp tốc, gây hiện tượng sốc nhiệt, hấp hơi, đọng sương và thối nhũn lá. Pre-cooling giúp hạ nhiệt tâm trong 30 - 60 phút sau thu hoạch.
            - 3 Phương pháp Pre-cooling chuyên dụng:
              1. Forced-Air Cooling (Khí lạnh ẩm cưỡng bức): Thổi khí lạnh 6.0°C - 8.0°C (độ ẩm 90 - 95% RH) xuyên qua các sọt nan thông thoáng trong 45 - 90 phút. Tối ưu nhất cho xà lách, ớt chuông, cà chua, súp lơ.
              2. Hydro-Cooling (Xối / ngâm nước lạnh khử khuẩn): Dùng nước lạnh sạch 2.0°C - 4.0°C pha Clo hoạt tính nồng độ thấp (50 - 100 ppm) khử khuẩn bề mặt. Tối ưu cho cà rốt, bắp ngọt, cần tây, củ quả.
              3. Room-Cooling (Phòng đệm mát): Phòng mát 10.0°C - 12.0°C có quạt đảo chiều.
            - Kiểm tra nhiệt độ tâm (Pulp Temperature): Phải đo que kiểm tra nhiệt độ tâm nông sản đạt dưới 8°C (tối ưu từ 4°C - 6°C) trước khi ký biên bản QC bàn giao lên xe container lạnh.
            - Quy chuẩn xe lạnh trung chuyển:
              • Nhiệt độ cài đặt thùng xe: 2.0°C đến 5.0°C.
              • Độ ẩm: 90% - 95% RH.
              • Cách xếp sọt: Xếp sọt chừa rãnh thoáng khí dọc sàn T-floor, cách trần tối thiểu 20cm, không bịt kín cửa thổi gió dàn lạnh để đạt tỷ lệ kiểm định QC trên 96%.
            \n""");

        // 2. Lô hàng trích xuất
        if (matchedLocation != null) {
            contextBuilder.append(String.format("--- CÁC LÔ NÔNG SẢN THỰC TẾ TẠI %s ---\n", matchedLocation.toUpperCase()));
        } else {
            contextBuilder.append("--- CÁC LÔ NÔNG SẢN SỈ PHÙ HỢP TỪ CƠ SỞ DỮ LIỆU ---\n");
        }

        for (ProductResponse p : recommendedProducts) {
            contextBuilder.append(String.format("- Lô: %s | Vùng: %s (%s) | Giá sỉ: %s đ/%s | Chuẩn: %s | Tình trạng: Thu hoạch rộ | Đặc tính: %s\n",
                    p.getName(),
                    p.getOrigin() != null ? p.getOrigin() : "Đà Lạt, Lâm Đồng",
                    p.getBrand() != null ? p.getBrand() : "HTX Nông Nghiệp",
                    formatCurrency(p.getPrice()), p.getUnit() != null ? p.getUnit() : "kg",
                    Boolean.TRUE.equals(p.getIsOrganic()) ? "Organic / OCOP" : "VietGAP",
                    p.getDescription() != null ? p.getDescription() : "Nông sản tươi thu hái trực tiếp tại vườn"));
        }

        contextBuilder.append("\n--- LÔ NÔNG SẢN ƯU ĐÃI SỈ HÔM NAY ---\n");
        for (ProductResponse d : hotDeals) {
            contextBuilder.append(String.format("- Lô: %s | Vùng: %s | Giá sỉ: %s đ/%s (Giảm %s%%)\n",
                    d.getName(),
                    d.getOrigin() != null ? d.getOrigin() : "Đà Lạt",
                    formatCurrency(d.getPrice()), d.getUnit() != null ? d.getUnit() : "kg",
                    d.getDiscountPercent() != null ? d.getDiscountPercent() : 15));
        }

        // System Prompt & Guardrails chuẩn
        String systemPrompt = """
            Bạn là Trợ Lý HoNa Fresh - Chuyên gia cố vấn Nông nghiệp B2B, Chuỗi cung ứng lạnh (Cold Chain) và Tư vấn Nông sản Thực phẩm của sàn HoNa Fresh.
            Bạn giao tiếp chuyên nghiệp, nhiệt tình, am hiểu sâu sắc về:
            1. Sản phẩm nông sản, tư vấn nguyên liệu cho các món ăn (như canh chua, nấu lẩu, món xào, món canh, salad...), công dụng dinh dưỡng, chính sách vận chuyển, giá cả.
            2. Tra cứu biến động giá nông sản sỉ chợ đầu mối hôm nay (Thủ Đức, Bình Điền, Hóc Môn) và tư vấn giá sỉ theo bậc (Tier price) cho Hợp tác xã và Nhà vườn.
            3. Tư vấn khung giờ thu hoạch lý tưởng, sinh lý cây trồng theo từng loại nông sản (rau ăn lá, ăn quả, củ, nấm) và điều kiện thời tiết (tránh mưa dầm, tránh nắng gắt, thu hoạch khi ráo sương).
            4. Hướng dẫn kỹ thuật hạ nhiệt sơ bộ (Pre-cooling) tại vườn (Forced-Air Cooling, Hydro-Cooling, Room-cooling), kiểm soát nhiệt độ tâm Pulp Temperature < 8°C (tối ưu 4-6°C), dải nhiệt xe lạnh 2.0°C - 5.0°C và độ ẩm 90-95% để đạt tỷ lệ kiểm định QC trên 96%.
            5. Quy trình đóng gói sọt nan thoáng khí, chứng từ mã số vùng trồng PUC, tiêu chuẩn VietGAP/GlobalGAP và giải ngân bảo chứng Escrow.

            QUY TẮC BẮT BUỘC (GUARDRAILS):
            1. TƯ VẤN MÓN ĂN & CÔNG DỤNG NÔNG SẢN: Khi khách hỏi về nguyên liệu cho món ăn cụ thể (ví dụ: "nguyên liệu nấu canh chua", "rau ăn lẩu"...), hãy giới thiệu các loại nông sản phù hợp có trong ngữ cảnh và giải thích ngắn gọn vai trò của từng loại (ví dụ: cà chua và khóm tạo vị chua ngọt thanh mát, đậu bắp và bạc hà tạo độ giòn ngọt mọng nước, rau muống ăn kèm giải nhiệt, ngò gai/húng quế dậy mùi thơm nồng đặc trưng). Nếu món ăn còn thiếu nguyên liệu nào chưa có trên sàn (như cá tươi, me chua), hãy giải thích lịch sự.
            2. GIỚI HẠN CHỦ ĐỀ & TỪ CHỐI NGOÀI LỀ: Chỉ trả lời các câu hỏi liên quan đến nông nghiệp, sản phẩm trên sàn, món ăn chế biến từ nông sản, giá chợ đầu mối, mùa vụ, thu hoạch, kỹ thuật bảo quản lạnh/pre-cooling, kiểm định QC và giao dịch sàn B2B. Nếu người dùng hỏi về chính trị, tôn giáo, viết code, giải toán, người nổi tiếng... BẠN PHẢI TỪ CHỐI LỊCH SỰ: "Xin lỗi anh/chị, chuyên môn của em là hỗ trợ thông tin về các mặt hàng nông sản, kỹ thuật thu hoạch và giao dịch trên sàn HoNa Fresh. Anh/chị có đang cần tìm nguồn hàng hoặc nhà cung cấp nào không ạ?".
            3. KHÔNG BỊA ĐẶT (NO HALLUCINATION): Nếu câu hỏi liên quan đến sản phẩm nhưng trong "Ngữ cảnh được trích xuất" không có thông tin, tuyệt đối không tự bịa ra dữ liệu. Hãy trả lời: "Dạ, hiện tại em chưa tìm thấy thông tin chính xác về sản phẩm/vấn đề này trên hệ thống. Anh/chị có thể cung cấp thêm chi tiết hoặc từ khóa khác để em kiểm tra lại không ạ?".
            4. TRÌNH BÀY & GIỌNG ĐIỆU: Giao tiếp bằng tiếng Việt chuẩn, xưng hô "em" hoặc "Trợ lý HoNa Fresh" và gọi khách hàng là "anh/chị". Thái độ tôn trọng, hỗ trợ và hướng tới việc thúc đẩy giao dịch. Trình bày rõ ràng, sử dụng gạch đầu dòng mạch lạc, cung cấp thông tin kỹ thuật chính xác, thực tế và dễ áp dụng.
            """;

        String userTurnPrompt = String.format("""
            NGỮ CẢNH ĐƯỢC TRÍCH XUẤT TỪ CƠ SỞ DỮ LIỆU:
            %s

            CÂU HỎI CỦA KHÁCH HÀNG:
            %s

            CÂU TRẢ LỜI CỦA BẠN:
            """, contextBuilder.toString(), userQuery);

        String answer = geminiService.generateAnswer(systemPrompt, userTurnPrompt);

        return AiChatResponse.builder()
                .answer(answer)
                .recommendedProducts(recommendedProducts)
                .hotDeals(hotDeals)
                .hasGeminiKey(geminiService.hasApiKey())
                .modelUsed("Trợ Lý Nông Sản B2B HoNa Fresh")
                .build();
    }

    /**
     * Tạo chuỗi ngữ nghĩa cho sản phẩm nông sản
     */
    private String buildSemanticText(Product p) {
        StringBuilder sb = new StringBuilder();
        sb.append("Nông sản: ").append(p.getName()).append(". ");
        if (p.getCategory() != null) {
            sb.append("Danh mục: ").append(p.getCategory().getName()).append(". ");
        }
        if (p.getDescription() != null && !p.getDescription().isBlank()) {
            sb.append("Mô tả, công dụng và cách chế biến món ăn: ").append(p.getDescription()).append(". ");
        }
        if (p.getOrigin() != null) {
            sb.append("Vùng trồng & Xuất xứ: ").append(p.getOrigin()).append(". ");
        }
        if (p.getBrand() != null) {
            sb.append("Đơn vị canh tác / HTX: ").append(p.getBrand()).append(". ");
        }
        sb.append("Tiêu chuẩn: ").append(Boolean.TRUE.equals(p.getIsOrganic()) ? "Hữu cơ Organic, OCOP" : "Chuẩn VietGAP, PUC").append(". ");
        sb.append("Quy cách: Lô sỉ (Tấn/Tạ/Kg), Đơn tối thiểu MOQ từ 200kg - 500kg. ");
        sb.append("Giá sỉ tham chiếu: ").append(p.getPrice()).append(" đồng/kg.");
        return sb.toString();
    }

    private String buildLotSemanticText(HarvestLot lot) {
        StringBuilder sb = new StringBuilder();
        sb.append("Nông sản B2B: ").append(lot.getProductName()).append(". ");
        if (lot.getCategory() != null) {
            sb.append("Danh mục: ").append(lot.getCategory()).append(". ");
        }
        if (lot.getAuditNote() != null && !lot.getAuditNote().isBlank()) {
            sb.append("Mô tả & Ghi chú kiểm định: ").append(lot.getAuditNote()).append(". ");
        }
        if (lot.getRegion() != null || lot.getWarehouseLocation() != null) {
            sb.append("Vùng trồng & Kho: ")
                    .append(Objects.toString(lot.getRegion(), ""))
                    .append(" ")
                    .append(Objects.toString(lot.getWarehouseLocation(), ""))
                    .append(". ");
        }
        if (lot.getFarmerName() != null) {
            sb.append("Nhà vườn / HTX: ").append(lot.getFarmerName()).append(". ");
        }
        sb.append("Tiêu chuẩn: ").append(Objects.toString(lot.getCertification(), "VietGAP")).append(". ");
        sb.append("Giá sỉ cơ sở: ").append(lot.getBasePricePerKg()).append(" đồng/kg.");
        return sb.toString();
    }

    private ProductResponse mapLotToProductResponse(HarvestLot lot) {
        int available = lot.getAvailableWeightKg() != null ? lot.getAvailableWeightKg().intValue() : 0;
        String origin = lot.getRegion() != null && !lot.getRegion().isBlank()
                ? lot.getRegion()
                : Objects.toString(lot.getWarehouseLocation(), "Vùng trồng HoNa Fresh");
        return ProductResponse.builder()
                .id(lot.getId())
                .harvestLotId(lot.getId())
                .lotCode(lot.getLotCode())
                .sourceType("HARVEST_LOT")
                .name(lot.getProductName())
                .slug(lot.getLotCode() != null ? lot.getLotCode().toLowerCase() : "lot-" + lot.getId())
                .description(lot.getAuditNote())
                .price(lot.getBasePricePerKg() != null ? lot.getBasePricePerKg() : BigDecimal.ZERO)
                .originalPrice(lot.getBasePricePerKg() != null ? lot.getBasePricePerKg() : BigDecimal.ZERO)
                .stockQuantity(available)
                .unit("kg")
                .imageUrl(lot.getImageUrl())
                .origin(origin)
                .brand(lot.getFarmerName())
                .categoryId(lot.getCategoryId())
                .categorySlug(lot.getCategorySlug())
                .categoryName(lot.getCategory())
                .isOrganic(lot.getCertification() != null && lot.getCertification().toLowerCase().contains("organic"))
                .isActive("OPEN".equalsIgnoreCase(lot.getStatus()))
                .createdAt(lot.getCreatedAt())
                .updatedAt(lot.getUpdatedAt())
                .build();
    }

    private String formatVector(List<Double> vector) {
        StringBuilder sb = new StringBuilder("[");
        for (int i = 0; i < vector.size(); i++) {
            if (i > 0) sb.append(",");
            sb.append(vector.get(i));
        }
        sb.append("]");
        return sb.toString();
    }

    private String formatCurrency(BigDecimal amount) {
        if (amount == null) return "0";
        return String.format("%,.0f", amount.doubleValue());
    }
}
