package com.btl.webbanrau.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;

import java.util.HashMap;
import java.util.Map;

@Service
@RequiredArgsConstructor
@Slf4j
public class B2bRealtimeService {

    private final SimpMessagingTemplate messagingTemplate;

    public void notifyLotUpdated(String action, Object lotData) {
        try {
            Map<String, Object> payload = new HashMap<>();
            payload.put("action", action);
            payload.put("lot", lotData);
            payload.put("timestamp", System.currentTimeMillis());
            messagingTemplate.convertAndSend("/topic/lots", payload);
            log.info("B2B Realtime: Sent lot update [{}] to /topic/lots", action);
        } catch (Exception e) {
            log.warn("Failed to send WebSocket lot notification", e);
        }
    }

    public void notifyProductUpdated(String action, Object productData) {
        try {
            Map<String, Object> payload = new HashMap<>();
            payload.put("action", action);
            payload.put("product", productData);
            payload.put("timestamp", System.currentTimeMillis());
            messagingTemplate.convertAndSend("/topic/products", payload);
            log.info("B2B Realtime: Sent product update [{}] to /topic/products", action);
        } catch (Exception e) {
            log.warn("Failed to send WebSocket product notification", e);
        }
    }

    public void notifyRfqUpdated(String action, String rfqCode, Object rfqData) {
        try {
            Map<String, Object> payload = new HashMap<>();
            payload.put("action", action);
            payload.put("rfqCode", rfqCode);
            payload.put("rfq", rfqData);
            payload.put("timestamp", System.currentTimeMillis());

            messagingTemplate.convertAndSend("/topic/rfqs", payload);
            if (rfqCode != null && !rfqCode.isBlank()) {
                messagingTemplate.convertAndSend("/topic/rfqs/" + rfqCode.trim().toUpperCase(), payload);
            }
            log.info("B2B Realtime: Sent RFQ [{}] for code [{}]", action, rfqCode);
        } catch (Exception e) {
            log.warn("Failed to send WebSocket RFQ notification", e);
        }
    }

    public void notifyContractUpdated(String action, String contractCode, Object contractData) {
        try {
            Map<String, Object> payload = new HashMap<>();
            payload.put("action", action);
            payload.put("contractCode", contractCode);
            payload.put("contract", contractData);
            payload.put("timestamp", System.currentTimeMillis());

            messagingTemplate.convertAndSend("/topic/contracts", payload);
            if (contractCode != null && !contractCode.isBlank()) {
                messagingTemplate.convertAndSend("/topic/contracts/" + contractCode.trim().toUpperCase(), payload);
            }
            log.info("B2B Realtime: Sent Contract [{}] for code [{}]", action, contractCode);
        } catch (Exception e) {
            log.warn("Failed to send WebSocket Contract notification", e);
        }
    }

    public void notifyDispatchTripUpdated(String action, Long tripId, Object tripData) {
        try {
            Map<String, Object> payload = new HashMap<>();
            payload.put("action", action);
            payload.put("tripId", tripId);
            payload.put("trip", tripData);
            payload.put("timestamp", System.currentTimeMillis());

            messagingTemplate.convertAndSend("/topic/dispatch", payload);
            if (tripId != null) {
                messagingTemplate.convertAndSend("/topic/dispatch/trips/" + tripId, payload);
            }
            log.info("B2B Realtime: Sent Dispatch Trip [{}] for tripId [{}]", action, tripId);
        } catch (Exception e) {
            log.warn("Failed to send WebSocket Dispatch Trip notification", e);
        }
    }

    public void notifyWarehouseIotUpdated(Long hubId, Object readingData) {
        try {
            Map<String, Object> payload = new HashMap<>();
            payload.put("action", "TELEMETRY_UPDATED");
            payload.put("hubId", hubId);
            payload.put("reading", readingData);
            payload.put("timestamp", System.currentTimeMillis());

            messagingTemplate.convertAndSend("/topic/warehouse-iot", payload);
            if (hubId != null) {
                messagingTemplate.convertAndSend("/topic/warehouse-iot/" + hubId, payload);
            }
            log.info("B2B Realtime: Sent Warehouse IoT update for hubId [{}]", hubId);
        } catch (Exception e) {
            log.warn("Failed to send WebSocket Warehouse IoT notification", e);
        }
    }

    public void notifyProcurementUpdated(String action, Object data) {
        try {
            Map<String, Object> payload = new HashMap<>();
            payload.put("action", action);
            payload.put("procurement", data);
            payload.put("timestamp", System.currentTimeMillis());
            messagingTemplate.convertAndSend("/topic/procurements", payload);
            log.info("B2B Realtime: Sent procurement update [{}] to /topic/procurements", action);
        } catch (Exception e) {
            log.warn("Failed to send WebSocket procurement notification", e);
        }
    }

    public void notifyUserAccountLocked(Long userId, String reason) {
        if (userId == null) return;
        try {
            Map<String, Object> payload = new HashMap<>();
            payload.put("action", "ACCOUNT_LOCKED");
            payload.put("userId", userId);
            payload.put("reason", reason != null && !reason.isBlank() ? reason.trim() : "Tài khoản đã bị khóa bởi quản trị viên.");
            payload.put("message", "Tài khoản của bạn đã bị khóa.");
            payload.put("timestamp", System.currentTimeMillis());
            messagingTemplate.convertAndSend("/topic/auth/user/" + userId, payload);
            log.info("B2B Realtime: Sent ACCOUNT_LOCKED to /topic/auth/user/{}", userId);
        } catch (Exception e) {
            log.warn("Failed to send WebSocket ACCOUNT_LOCKED notification", e);
        }
    }
}
