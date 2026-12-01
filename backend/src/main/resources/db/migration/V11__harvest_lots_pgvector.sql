-- V11: Bổ sung cột vector(768) và chỉ mục HNSW cho bảng harvest_lots để tìm kiếm ngữ nghĩa pgvector trên cả harvest_lots và products
ALTER TABLE harvest_lots ADD COLUMN IF NOT EXISTS embedding vector(768);
CREATE INDEX IF NOT EXISTS harvest_lots_embedding_hnsw_idx ON harvest_lots USING hnsw (embedding vector_cosine_ops);
