-- V10: Bổ sung phân loại yêu cầu hủy hợp đồng qua bảng spoilage_claims
ALTER TABLE spoilage_claims ADD COLUMN IF NOT EXISTS claim_type VARCHAR(30) DEFAULT 'SPOILAGE';
ALTER TABLE spoilage_claims ADD COLUMN IF NOT EXISTS requested_by_role VARCHAR(20);
ALTER TABLE spoilage_claims ADD COLUMN IF NOT EXISTS refund_policy VARCHAR(30);
ALTER TABLE spoilage_claims ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;
