'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  ShoppingBag,
  Sprout,
  MessageSquare,
  FileText,
  ShieldCheck,
  Scale,
  Receipt,
  Settings,
  Bot,
  Plus,
  CheckCircle2,
  XCircle,
  Clock,
  Thermometer,
  Handshake,
  ArrowRight,
  TrendingUp,
  DollarSign,
  Building2,
  User,
  Send,
  Printer,
  ChevronRight,
  ChevronDown,
  Calendar,
  AlertTriangle,
  AlertCircle,
  RefreshCw,
  RotateCcw,
  ExternalLink,
  Sparkles,
  LogIn,
  Check,
  Truck,
  Upload,
  Image as ImageIcon,
  Lock,
  MapPin,
  HelpCircle,
  Info,
  Edit3,
  LogOut,
  Wallet,
  Eye,
  CreditCard,
  Landmark,
  Star,
  Users,
  X,
} from 'lucide-react';

import {
  FarmerStats,
  FarmerProfile,
  HarvestLot,
  RfqItem,
  B2BContract,
  QcInspection,
  Settlement,
  AuthResponse,
} from '@/types';

import { getShippingMethodLabel } from '@/utils/logisticsCalculator';

import {
  VIETNAM_ADMINISTRATIVE_DATA,
  predictColdChainTemp,
  formatRealtimeTimestamp,
  validateFarmerProfile,
  ProfileValidationErrors,
  ColdChainRecommendation,
} from './utils/farmerHelpers';
import { sanitizeVietnamese } from '@/utils/vietnameseEncodingHelper';
import { updateFarmerLotAvailableWeightApi } from '@/services/api';

import {
  getFarmerStatsApi,
  getFarmerProfileApi,
  updateFarmerProfileApi,
  getFarmerHarvestLotsApi,
  createHarvestLotApi,
  updateHarvestLotApi,
  getFarmerRfqsApi,
  getFarmerRfqHistoryApi,
  respondToRfqApi,
  getFarmerContractsApi,
  getContractQcApi,
  getFarmerSettlementsApi,
  settleContractApi,
  getPdf01TndnUrl,
  getInvoiceKctUrl,
  getContractPrintUrl,
  updateDeliveryScheduleApi,
  saveLocalContract,
  saveLocalRfqUpdate,
  FALLBACK_QC,
  getFarmerReviewsApi,
  submitFarmerReviewApi,
  requestFarmerContractCancelApi,
} from '@/services/farmerApi';

import { getStoredUser, loginApi, logoutApi, aiChatRagApi } from '@/services/api';
import { detectAgriCategory } from '@/utils/agriPricingHelper';
import FarmerDashboardView, { formatRfqTimestamp } from './components/FarmerDashboardView';
import FarmerAiChatView from './components/FarmerAiChatView';
import FarmerPostSaleView from './components/FarmerPostSaleView';
import FarmerOrderManagementView from './components/FarmerOrderManagementView';
import { farmerRespondRfq, subscribeB2bSyncEvents } from '@/services/b2bSyncService';
import { b2bWebSocket } from '@/services/websocketService';
import B2bContractViewModal, { B2bContractModalData } from '@/components/common/B2bContractViewModal';
import { ContractLiveTrackingMap } from '@/components/common/ContractLiveTrackingMap';
import { AddressAutocomplete } from '@/components/common/AddressAutocomplete';
import B2BChatModal from '@/components/chat/B2BChatModal';
import { useRfqUnreadChatCounts } from '@/hooks/useRfqUnreadChatCounts';
import FarmerQcOverviewView from './components/FarmerQcOverviewView';
import { getSafeCurrentDate, getSafeIsoDate } from './utils/farmerHelpers';
import Pagination from '@/components/Pagination';
import { getRfqStatusMeta, isRfqExpiredAt, isRfqWaitingForFarmer } from '@/utils/rfqStatus';
import RfqHistoryTimeline, { type RfqHistoryEvent } from '@/components/RfqHistoryTimeline';
import B2BNotificationBell from '@/components/B2BNotificationBell';
import RfqCountdown from '@/components/RfqCountdown';
import { formatDateVi, formatStatusVi } from '@/utils/formatters';

const FARMER_LOTS_PAGE_SIZE = 10;

function FarmerPortalContent() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<
    'dashboard' | 'lots' | 'rfq' | 'orders' | 'qc' | 'settlements' | 'profile' | 'ai' | 'post_sale'
  >('dashboard');
  const [selectedPostSaleContractId, setSelectedPostSaleContractId] = useState<number | undefined>(undefined);

  const [currentUser, setCurrentUser] = useState<AuthResponse | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<FarmerStats | null>(null);
  const [profile, setProfile] = useState<FarmerProfile | null>(null);
  const [lots, setLots] = useState<HarvestLot[]>([]);
  const [rfqs, setRfqs] = useState<RfqItem[]>([]);
  const [rfqHistories, setRfqHistories] = useState<Record<number, RfqHistoryEvent[]>>({});
  const [expandedRfqHistory, setExpandedRfqHistory] = useState<number | null>(null);
  const [contracts, setContracts] = useState<B2BContract[]>([]);
  const [selectedContractId, setSelectedContractId] = useState<number | null>(null);
  const [selectedContractQc, setSelectedContractQc] = useState<QcInspection | null>(null);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [isQcDropdownOpen, setIsQcDropdownOpen] = useState(false);
  const [isFarmerSwitcherOpen, setIsFarmerSwitcherOpen] = useState(false);
  const [farmerLotsPage, setFarmerLotsPage] = useState(1);

  const farmerLotsTotalPages = Math.max(1, Math.ceil(lots.length / FARMER_LOTS_PAGE_SIZE));
  const visibleFarmerLots = lots.slice(
    (farmerLotsPage - 1) * FARMER_LOTS_PAGE_SIZE,
    farmerLotsPage * FARMER_LOTS_PAGE_SIZE
  );

  useEffect(() => {
    setFarmerLotsPage((current) => Math.min(current, farmerLotsTotalPages));
  }, [farmerLotsTotalPages]);

  // Subtab in RFQ
  const [rfqSubTab, setRfqSubTab] = useState<'inbox' | 'contracts'>('inbox');
  const [rfqFilterStatus, setRfqFilterStatus] = useState<
    'ALL' | 'WAITING_FARMER' | 'WAITING_BUYER' | 'ACCEPTED' | 'REJECTED'
  >('ALL');
  const [farmerRfqsPage, setFarmerRfqsPage] = useState<number>(1);
  const [farmerContractsPage, setFarmerContractsPage] = useState<number>(1);
  const FARMER_B2B_PAGE_SIZE = 6;
  useEffect(() => {
    setFarmerRfqsPage(1);
  }, [rfqFilterStatus]);
  
  const [settlementViewTab, setSettlementViewTab] = useState<'wallet' | 'settlement'>('wallet');
  const [viewingContractModal, setViewingContractModal] = useState<B2bContractModalData | null>(null);
  const [liveTrackingContract, setLiveTrackingContract] = useState<any | null>(null);
  const [cancelModalContract, setCancelModalContract] = useState<B2BContract | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [submittingCancel, setSubmittingCancel] = useState(false);

  // Modal State: Create / Edit Harvest Lot
  const [isLotModalOpen, setIsLotModalOpen] = useState(false);
  const [editingLotId, setEditingLotId] = useState<number | null>(null);
  const [editingRemainingLot, setEditingRemainingLot] = useState<HarvestLot | null>(null);
  const [remainingWeightInput, setRemainingWeightInput] = useState('');
  const [savingRemaining, setSavingRemaining] = useState(false);
  const [remainingError, setRemainingError] = useState<string | null>(null);

  const handleOpenRemainingModal = (lot: HarvestLot) => {
    setEditingRemainingLot(lot);
    setRemainingWeightInput(String(lot.remainingQuantity ?? lot.availableWeightKg ?? 0));
    setRemainingError(null);
  };

  const handleSaveRemainingWeight = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRemainingLot) return;
    const nextVal = Number(remainingWeightInput);
    const maxTotal = Number(editingRemainingLot.totalQuantity ?? editingRemainingLot.totalWeightKg ?? 0);
    if (!Number.isFinite(nextVal) || nextVal < 0) {
      setRemainingError('Sản lượng còn lại phải lớn hơn hoặc bằng 0 kg.');
      return;
    }
    if (maxTotal > 0 && nextVal > maxTotal) {
      setRemainingError(`Sản lượng còn lại không được vượt quá sản lượng dự kiến (${maxTotal.toLocaleString()} kg).`);
      return;
    }
    setSavingRemaining(true);
    setRemainingError(null);
    try {
      const updated = await updateFarmerLotAvailableWeightApi(editingRemainingLot.id, nextVal);
      setLots((prev) =>
        prev.map((l) =>
          l.id === editingRemainingLot.id
            ? {
                ...l,
                ...updated,
                availableWeightKg: updated.availableWeightKg ?? nextVal,
                remainingQuantity: updated.availableWeightKg ?? nextVal,
                status: updated.status || l.status,
              }
            : l
        )
      );
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('b2b_sync_event', { detail: { type: 'LOT_UPDATED', lot: updated, lotId: editingRemainingLot.id } }));
        window.dispatchEvent(new CustomEvent('b2b_lot_updated', { detail: { type: 'LOT_UPDATED', lot: updated, lotId: editingRemainingLot.id } }));
      }
      setRealtimeNotification(`Đã cập nhật sản lượng còn lại của lô ${editingRemainingLot.lotCode} thành ${nextVal.toLocaleString()} kg.`);
      setTimeout(() => setRealtimeNotification(null), 5000);
      setEditingRemainingLot(null);
    } catch (err: any) {
      setRemainingError(err?.message || 'Không thể cập nhật sản lượng còn lại.');
    } finally {
      setSavingRemaining(false);
    }
  };
  const [newLot, setNewLot] = useState({
    productName: '',
    categorySlug: 'rau-an-la',
    pucCode: 'VN-LDO-PUC-0849',
    harvestDate: '2026-10-28',
    expiryDate: '2026-11-12',
    totalQuantity: 5000,
    unit: 'kg',
    minTemp: 2.0,
    maxTemp: 6.0,
    hubLocation: 'Trạm Lạnh Cross-docking Đức Trọng, Lâm Đồng',
    imageUrl: 'https://images.unsplash.com/photo-1594282486552-05b4d80fbb9f?w=600&auto=format&fit=crop&q=80',
    tier1Min: 200,
    tier1Price: 0,
    tier2Min: 1000,
    tier2Price: 0,
    tier3Min: 3000,
    tier3Price: 0,
  });

  // Open Create Lot Modal with dynamic dates in event handler (không gọi Date.now trong render)
  const handleOpenLotModal = () => {
    if (typeof window === 'undefined') return;
    setEditingLotId(null);
    const hDate = getSafeIsoDate(2);
    const eDate = getSafeIsoDate(16);
    setNewLot({
      productName: '',
      categorySlug: 'rau-an-la',
      pucCode: profile?.pucCode || profileForm.pucCode || 'VN-LDO-PUC-0849',
      harvestDate: hDate,
      expiryDate: eDate,
      totalQuantity: 2000,
      unit: 'kg',
      minTemp: 2.0,
      maxTemp: 6.0,
      hubLocation: 'Trạm Lạnh Cross-docking Đức Trọng, Lâm Đồng',
      imageUrl: 'https://images.unsplash.com/photo-1594282486552-05b4d80fbb9f?w=600&auto=format&fit=crop&q=80',
      tier1Min: 50,
      tier1Price: 0,
      tier2Min: 100,
      tier2Price: 0,
      tier3Min: 250,
      tier3Price: 0,
    });
    setLotFormErrors({});
    setIsLotModalOpen(true);
  };

  // Mở modal để CHỈNH SỬA thông tin lô nông sản đã đăng
  const handleEditLot = (lot: HarvestLot) => {
    setEditingLotId(lot.id);
    let t1Min = 50, t1Price = 15000, t2Min = 100, t2Price = 13500, t3Min = 250, t3Price = 12000;
    if (lot.tierPricing && lot.tierPricing.length > 0) {
      if (lot.tierPricing[0]) {
        t1Min = lot.tierPricing[0].minKg;
        t1Price = lot.tierPricing[0].pricePerKg || (lot.tierPricing[0] as any).price || 15000;
      }
      if (lot.tierPricing[1]) {
        t2Min = lot.tierPricing[1].minKg;
        t2Price = lot.tierPricing[1].pricePerKg || (lot.tierPricing[1] as any).price || 13500;
      }
      if (lot.tierPricing[2]) {
        t3Min = lot.tierPricing[2].minKg;
        t3Price = lot.tierPricing[2].pricePerKg || (lot.tierPricing[2] as any).price || 12000;
      }
    } else if (lot.tierPricingJson) {
      try {
        const parsed = JSON.parse(lot.tierPricingJson);
        if (Array.isArray(parsed)) {
          if (parsed[0]) { t1Min = parsed[0].minKg; t1Price = parsed[0].pricePerKg || parsed[0].price || 15000; }
          if (parsed[1]) { t2Min = parsed[1].minKg; t2Price = parsed[1].pricePerKg || parsed[1].price || 13500; }
          if (parsed[2]) { t3Min = parsed[2].minKg; t3Price = parsed[2].pricePerKg || parsed[2].price || 12000; }
        }
      } catch (_) {}
    }

    setNewLot({
      productName: lot.productName,
      categorySlug: lot.categorySlug || 'rau-an-la',
      pucCode: lot.pucCode,
      harvestDate: lot.harvestDate,
      expiryDate: lot.expiryDate,
      totalQuantity: lot.totalQuantity ?? lot.totalWeightKg ?? 2000,
      unit: lot.unit || 'kg',
      minTemp: lot.minTemp ?? 2.0,
      maxTemp: lot.maxTemp ?? 6.0,
      hubLocation: lot.hubLocation || 'Trạm Lạnh Cross-docking Đức Trọng, Lâm Đồng',
      imageUrl: lot.imageUrl || 'https://images.unsplash.com/photo-1540420773420-3366772f4999?w=600',
      tier1Min: t1Min,
      tier1Price: t1Price,
      tier2Min: t2Min,
      tier2Price: t2Price,
      tier3Min: t3Min,
      tier3Price: t3Price,
    });
    setLotFormErrors({});
    setIsLotModalOpen(true);
  };

  // Modal State: Counter Offer
  const [counterModalRfq, setCounterModalRfq] = useState<RfqItem | null>(null);
  const [counterPrice, setCounterPrice] = useState<number>(14000);
  const [counterQty, setCounterQty] = useState<number>(3000);

  // Modal State: Reject Reason
  const [rejectModalRfq, setRejectModalRfq] = useState<RfqItem | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('Không kịp tiến độ thu hoạch xe lạnh');

  // Modal State: View Tax 01/TNDN
  const [viewingTaxSettlementId, setViewingTaxSettlementId] = useState<number | null>(null);

  // Modal State: View RFQ Details
  const [viewingFarmerRfqModal, setViewingFarmerRfqModal] = useState<RfqItem | null>(null);
  const [activeChatRfq, setActiveChatRfq] = useState<RfqItem | null>(null);
  const { unreadCounts: unreadChatCounts, markChatAsRead } = useRfqUnreadChatCounts(
    rfqs,
    'FARMER',
    activeChatRfq?.rfqCode
  );

  // Profile Form State
  const [profileForm, setProfileForm] = useState({
    farmName: '',
    farmerType: 'COOPERATIVE' as 'COOPERATIVE' | 'HOUSEHOLD',
    pucCode: '',
    taxCode: '',
    idCardNumber: '',
    bankAccount: '',
    bankName: '',
    bankAccountName: '',
    farmAddress: '',
    cultivatedArea: '',
    certifications: '',
    certExpiryDate: '2027-12-31',
    certImageUrl: 'https://images.unsplash.com/photo-1595974482597-4b8da8879bc5?w=500&auto=format&fit=crop&q=80',
    contactPhone: '',
  });

  // REALTIME SYNCHRONIZATION FOR RFQS & NEGOTIATIONS
  // Khởi tạo null để tránh lỗi Next.js SSR Prerender 'unstable value new Date() in Client Component'
  const [realtimeTime, setRealtimeTime] = useState<Date | null>(null);
  const [isSyncingRfqs, setIsSyncingRfqs] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string>('');
  const [realtimeNotification, setRealtimeNotification] = useState<string | null>(null);
  const [adminLotNotices, setAdminLotNotices] = useState<
    Array<{ id: string; type: 'UPDATED' | 'DELETED'; lotCode: string; productName: string; message: string; createdAt: string }>
  >([]);

  useEffect(() => {
    if (typeof window === 'undefined' || !currentUser?.id) {
      setAdminLotNotices([]);
      return;
    }
    try {
      const raw = localStorage.getItem(`farmer_lot_notices_${currentUser.id}`);
      setAdminLotNotices(raw ? JSON.parse(raw) : []);
    } catch {
      setAdminLotNotices([]);
    }
  }, [currentUser?.id]);

  const appendAdminLotNotice = useCallback(
    (type: 'UPDATED' | 'DELETED', lotCode: string, productName: string, message: string) => {
      const notice = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        type,
        lotCode,
        productName,
        message,
        createdAt: new Date().toISOString(),
      };
      setAdminLotNotices((prev) => {
        if (prev.some((n) => n.type === type && n.lotCode === lotCode && Math.abs(Date.now() - new Date(n.createdAt).getTime()) < 3000)) {
          return prev;
        }
        const next = [notice, ...prev].slice(0, 15);
        if (typeof window !== 'undefined' && currentUser?.id) {
          try {
            localStorage.setItem(`farmer_lot_notices_${currentUser.id}`, JSON.stringify(next));
          } catch {}
        }
        return next;
      });
    },
    [currentUser?.id]
  );

  const dismissAdminLotNotice = (noticeId?: string) => {
    setAdminLotNotices((prev) => {
      const next = noticeId ? prev.filter((n) => n.id !== noticeId) : [];
      if (typeof window !== 'undefined' && currentUser?.id) {
        try {
          localStorage.setItem(`farmer_lot_notices_${currentUser.id}`, JSON.stringify(next));
        } catch {}
      }
      return next;
    });
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setRealtimeTime(getSafeCurrentDate());
    const timer = setInterval(() => {
      setRealtimeTime(getSafeCurrentDate());
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  const handleSyncRfqs = async () => {
    setIsSyncingRfqs(true);
    try {
      const updatedRfqs = await getFarmerRfqsApi();
      setRfqs(updatedRfqs);
      const nowStr = new Date().toLocaleTimeString('vi-VN');
      setSyncNotice(`Đã đồng bộ RFQ thời gian thực lúc ${nowStr}`);
      setTimeout(() => setSyncNotice(''), 4000);
    } catch (e) {
      console.error('Lỗi sync RFQs:', e);
    } finally {
      setIsSyncingRfqs(false);
    }
  };

  // CREATE LOT: COLD-CHAIN AI & IMAGE UPLOAD & FORM VALIDATION
  const [lotImageTab, setLotImageTab] = useState<'url' | 'upload'>('url');
  const [aiTempAdvice, setAiTempAdvice] = useState<ColdChainRecommendation | null>(null);
  const [lotFormErrors, setLotFormErrors] = useState<Record<string, string>>({});
  const [isSubmittingLot, setIsSubmittingLot] = useState(false);

  const handleLotProductNameChange = (val: string) => {
    const advice = predictColdChainTemp(val);
    const cfg = detectAgriCategory(val);
    setAiTempAdvice(advice);
    setNewLot((prev) => ({
      ...prev,
      productName: val,
      minTemp: advice.minTemp,
      maxTemp: advice.maxTemp,
      tier1Min: cfg.tier1MinKg,
      tier2Min: cfg.tier2MinKg,
      tier3Min: cfg.tier3MinKg,
      categorySlug: advice.categorySlug || prev.categorySlug || 'rau-an-la',
    }));
    if (lotFormErrors.productName) {
      setLotFormErrors((prev) => {
        const copy = { ...prev };
        delete copy.productName;
        return copy;
      });
    }
  };

  const handleApplyAiColdChain = () => {
    if (!newLot.productName) return;
    const advice = predictColdChainTemp(newLot.productName);
    setAiTempAdvice(advice);
    setNewLot((prev) => ({
      ...prev,
      minTemp: advice.minTemp,
      maxTemp: advice.maxTemp,
      categorySlug: advice.categorySlug || prev.categorySlug || 'rau-an-la',
    }));
  };

  const handleLotFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        alert('Kích thước ảnh vượt quá giới hạn 5MB.');
        return;
      }
      const reader = new FileReader();
      reader.onload = (event) => {
        const result = event.target?.result as string;
        setNewLot((prev) => ({ ...prev, imageUrl: result }));
        if (lotFormErrors.imageUrl) {
          setLotFormErrors((prev) => {
            const copy = { ...prev };
            delete copy.imageUrl;
            return copy;
          });
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleResetLotForm = () => {
    if (typeof window === 'undefined') return;
    const hDate = getSafeIsoDate(2);
    const eDate = getSafeIsoDate(16);
    const activePuc = profile?.pucCode || profileForm.pucCode || 'VN-LDO-PUC-0849';
    setNewLot({
      productName: '',
      categorySlug: 'rau-an-la',
      pucCode: activePuc,
      harvestDate: hDate,
      expiryDate: eDate,
      totalQuantity: 1000,
      unit: 'kg',
      minTemp: 2.0,
      maxTemp: 6.0,
      hubLocation: 'Trạm Lạnh Cross-docking Đức Trọng, Lâm Đồng',
      imageUrl: 'https://images.unsplash.com/photo-1594282486552-05b4d80fbb9f?w=600&auto=format&fit=crop&q=80',
      tier1Min: 200,
      tier1Price: 0,
      tier2Min: 1000,
      tier2Price: 0,
      tier3Min: 3000,
      tier3Price: 0,
    });
    setAiTempAdvice(null);
    setLotFormErrors({});
  };

  // PROFILE MODULE: EDIT MODE, VALIDATION & CASCADING ADDRESS
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [profileErrors, setProfileErrors] = useState<ProfileValidationErrors>({});
  const [certImageTab, setCertImageTab] = useState<'url' | 'upload'>('url');
  const [selectedProvinceName, setSelectedProvinceName] = useState('Tỉnh Lâm Đồng');
  const [selectedDistrictName, setSelectedDistrictName] = useState('Thành phố Đà Lạt');
  const [selectedWardName, setSelectedWardName] = useState('Phường 8');
  const [hamletDetail, setHamletDetail] = useState('Tiểu khu 158');

  // Helper để đồng bộ địa chỉ hiện có vào 4 cấp dropdown
  const syncAddressFieldsFromFull = (addrStr: string) => {
    if (!addrStr) return;
    const prov = VIETNAM_ADMINISTRATIVE_DATA.find((p) =>
      addrStr.includes(p.name) || addrStr.includes(p.name.replace('Tỉnh ', '').replace('Thành phố ', ''))
    );
    if (prov) {
      setSelectedProvinceName(prov.name);
      const dist = prov.districts.find((d) =>
        addrStr.includes(d.name) || addrStr.includes(d.name.replace('Huyện ', '').replace('Thành phố ', '').replace('Thị xã ', ''))
      );
      if (dist) {
        setSelectedDistrictName(dist.name);
        const ward = dist.wards.find((w) =>
          addrStr.includes(w.name) || addrStr.includes(w.name.replace('Xã ', '').replace('Phường ', '').replace('Thị trấn ', ''))
        );
        if (ward) {
          setSelectedWardName(ward.name);
        }
      }
    }
    const parts = addrStr.split(',');
    if (parts.length > 0) {
      setHamletDetail(parts[0].trim());
    }
  };

  const handleProvinceSelect = (pName: string) => {
    setSelectedProvinceName(pName);
    const prov = VIETNAM_ADMINISTRATIVE_DATA.find((p) => p.name === pName);
    if (prov && prov.districts.length > 0) {
      const firstDist = prov.districts[0];
      setSelectedDistrictName(firstDist.name);
      if (firstDist.wards.length > 0) {
        const firstWard = firstDist.wards[0];
        setSelectedWardName(firstWard.name);
        const parts = [hamletDetail.trim(), firstWard.name, firstDist.name, pName].filter(Boolean);
        setProfileForm((prev) => ({ ...prev, farmAddress: parts.join(', ') }));
        return;
      }
    }
    const parts = [hamletDetail.trim(), pName].filter(Boolean);
    setProfileForm((prev) => ({ ...prev, farmAddress: parts.join(', ') }));
  };

  const handleDistrictSelect = (dName: string) => {
    setSelectedDistrictName(dName);
    const prov = VIETNAM_ADMINISTRATIVE_DATA.find((p) => p.name === selectedProvinceName);
    const dist = prov?.districts.find((d) => d.name === dName);
    if (dist && dist.wards.length > 0) {
      const firstWard = dist.wards[0];
      setSelectedWardName(firstWard.name);
      const parts = [hamletDetail.trim(), firstWard.name, dName, selectedProvinceName].filter(Boolean);
      setProfileForm((prev) => ({ ...prev, farmAddress: parts.join(', ') }));
    } else {
      const parts = [hamletDetail.trim(), dName, selectedProvinceName].filter(Boolean);
      setProfileForm((prev) => ({ ...prev, farmAddress: parts.join(', ') }));
    }
  };

  const handleWardSelect = (wName: string) => {
    setSelectedWardName(wName);
    const parts = [hamletDetail.trim(), wName, selectedDistrictName, selectedProvinceName].filter(Boolean);
    setProfileForm((prev) => ({ ...prev, farmAddress: parts.join(', ') }));
  };

  const handleHamletChange = (hText: string) => {
    setHamletDetail(hText);
    const parts = [hText.trim(), selectedWardName, selectedDistrictName, selectedProvinceName].filter(Boolean);
    setProfileForm((prev) => ({ ...prev, farmAddress: parts.join(', ') }));
  };

  const handleCertFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        alert('Kích thước ảnh chứng nhận tối đa là 5MB');
        return;
      }
      const reader = new FileReader();
      reader.onload = (event) => {
        const result = event.target?.result as string;
        setProfileForm((prev) => ({ ...prev, certImageUrl: result }));
      };
      reader.readAsDataURL(file);
    }
  };

  const [isSettlingId, setIsSettlingId] = useState<number | null>(null);
  // Modal State: Lịch Giao Trạm Cross-docking Hub
  const [scheduleModalContract, setScheduleModalContract] = useState<B2BContract | null>(null);
  const [scheduleForm, setScheduleForm] = useState({
    hubDeliveryDate: '2026-10-29',
    hubName: 'Trạm Lạnh Cross-docking Đức Trọng, Lâm Đồng',
    timeSlot: '06:00 - 09:00 (Sáng sớm)',
    truckType: 'Xe tải lạnh chuyên dụng 2.5 Tấn',
    notes: 'Giữ nhiệt độ Pre-cooling 4.0°C khi chạy trên đường',
  });
  const [isUpdatingSchedule, setIsUpdatingSchedule] = useState(false);
  const [reviewContractId, setReviewContractId] = useState<number | null>(null);
  const [reviewStars, setReviewStars] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewMessage, setReviewMessage] = useState('');

  const handleOpenScheduleModal = (c: B2BContract) => {
    setScheduleModalContract(c);
    setScheduleForm({
      hubDeliveryDate: c.hubDeliveryDate || '2026-10-29',
      hubName: c.hubName || 'Trạm Lạnh Cross-docking Đức Trọng, Lâm Đồng',
      timeSlot: c.deliveryTimeSlot || '06:00 - 09:00 (Sáng sớm)',
      truckType: c.truckType || 'Xe tải lạnh chuyên dụng 2.5 Tấn',
      notes: c.deliveryNotes || 'Giữ nhiệt độ Pre-cooling 4.0°C khi chạy trên đường',
    });
  };

  const handleSaveDeliverySchedule = async () => {
    if (!scheduleModalContract) return;
    setIsUpdatingSchedule(true);
    try {
      const updated = await updateDeliveryScheduleApi(scheduleModalContract.id, scheduleForm);
      setContracts((prev) => prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c)));
      alert('Đã cập nhật lịch bàn giao tại ' + scheduleForm.hubName + ' cho hợp đồng ' + scheduleModalContract.contractCode + '!');
      setScheduleModalContract(null);
    } catch {
      alert('Lỗi khi cập nhật lịch giao trạm');
    } finally {
      setIsUpdatingSchedule(false);
    }
  };

  const handleOpenFarmerReview = async (contractId: number) => {
    setReviewContractId(contractId);
    setReviewMessage('');
    try {
      const reviews = await getFarmerReviewsApi(contractId);
      const mine = reviews.find((review) => review.reviewerRole === 'FARMER');
      setReviewStars(mine?.rating || 5);
      setReviewComment(mine?.comment || '');
    } catch {
      setReviewStars(5);
      setReviewComment('');
    }
  };

  const handleSubmitFarmerReview = async (contractId: number) => {
    setReviewLoading(true);
    setReviewMessage('');
    try {
      await submitFarmerReviewApi(contractId, { rating: reviewStars, comment: reviewComment });
      setReviewMessage('Đã lưu đánh giá Buyer thành công.');
    } catch (error) {
      setReviewMessage(error instanceof Error ? error.message : 'Không thể lưu đánh giá Buyer.');
    } finally {
      setReviewLoading(false);
    }
  };

  const [taxDocType, setTaxDocType] = useState<'01_TNDN' | 'INVOICE_KCT'>('01_TNDN');

  const handleSettleContract = async (contractId: number) => {
    setIsSettlingId(contractId);
    try {
      const newStl = await settleContractApi(contractId);
      setSettlements((prev) => [newStl, ...prev.filter((s) => s.id !== newStl.id && s.settlementCode !== newStl.settlementCode)]);
      setContracts((prev) =>
        prev.map((c) => (c.id === contractId ? { ...c, fulfillmentStatus: 'COMPLETED' } : c))
      );
      const sRes = await getFarmerStatsApi();
      setStats(sRes);
      alert(`Đã quyết toán và giải ngân thành công ${formatVnd(newStl.payoutAmount)} về STK ${newStl.bankAccount} (${newStl.bankName})!`);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Lỗi khi quyết toán hợp đồng');
    } finally {
      setIsSettlingId(null);
    }
  };



  // Load All Data
  const loadPortalData = async () => {
    setLoading(true);
    try {
      const [sRes, pRes, lRes, rRes, cRes, stRes] = await Promise.all([
        getFarmerStatsApi(),
        getFarmerProfileApi(),
        getFarmerHarvestLotsApi(),
        getFarmerRfqsApi(),
        getFarmerContractsApi(),
        getFarmerSettlementsApi(),
      ]);

      setStats(sRes);
      setProfile(pRes);
      setLots(lRes);
      setRfqs(rRes);
      setContracts(cRes);
      setSettlements(stRes);

      if (pRes) {
        const cleanProfile = {
          ...pRes,
          farmName: sanitizeVietnamese(pRes.farmName) || '',
          location: sanitizeVietnamese(pRes.location) || '',
          fullName: sanitizeVietnamese(pRes.fullName) || '',
          bankAccountName: sanitizeVietnamese(pRes.bankAccountName) || '',
        };
        setProfile(cleanProfile);
        setProfileForm({
          farmName: cleanProfile.farmName,
          farmerType: (pRes.farmerType as any) || 'COOPERATIVE',
          pucCode: pRes.pucCode || '',
          taxCode: pRes.taxCode || '',
          idCardNumber: pRes.idCardNumber || '',
          bankAccount: pRes.bankAccount || '',
          bankName: pRes.bankName || '',
          bankAccountName: cleanProfile.bankAccountName || '',
          farmAddress: cleanProfile.location,
          cultivatedArea: pRes.cultivatedArea || '',
          certifications: pRes.certifications || 'VietGAP, GlobalGAP, OCOP 4 Sao',
          certExpiryDate: pRes.certExpiryDate || '2027-12-31',
          certImageUrl: pRes.certImageUrl || 'https://images.unsplash.com/photo-1595974482597-4b8da8879bc5?w=500&auto=format&fit=crop&q=80',
          contactPhone: pRes.phone || '',
        });
        syncAddressFieldsFromFull(cleanProfile.location);
      }

      // Load contract QC
      if (cRes.length > 0) {
        const firstContract = cRes[0];
        setSelectedContractId(firstContract.id);
        const qc = await getContractQcApi(firstContract.id, firstContract);
        setSelectedContractQc(qc);
      } else {
        setSelectedContractQc(FALLBACK_QC);
      }
    } catch (err) {
      console.error('Error loading farmer portal data:', err);
    } finally {
      setLoading(false);
    }
  };

  const syncDebounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  const debouncedLoadPortalData = useCallback(() => {
    if (syncDebounceTimerRef.current) {
      clearTimeout(syncDebounceTimerRef.current);
    }
    syncDebounceTimerRef.current = setTimeout(() => {
      void loadPortalData();
    }, 400);
  }, []);

  useEffect(() => {
    // Tự động xóa các cache giao dịch mock cũ nếu còn tồn đọng trong localStorage của trình duyệt
    if (typeof window !== 'undefined') {
      try {
        const legacyContracts = localStorage.getItem('hona_b2b_sync_contracts_v2');
        if (legacyContracts && legacyContracts.includes('HD-2026-B2B-0089')) {
          localStorage.removeItem('hona_b2b_sync_contracts_v2');
        }
        const legacyRfqs = localStorage.getItem('hona_b2b_sync_rfqs_v2');
        if (legacyRfqs && legacyRfqs.includes('RFQ-2026-0042')) {
          localStorage.removeItem('hona_b2b_sync_rfqs_v2');
        }
      } catch {}
    }

    const storedUser = getStoredUser();
    if (typeof window !== 'undefined' && storedUser?.id) {
      const prevUserId = localStorage.getItem('hona_active_farmer_id');
      if (prevUserId && prevUserId !== String(storedUser.id)) {
        localStorage.removeItem('hona_b2b_sync_contracts_v2');
        localStorage.removeItem('hona_b2b_sync_rfqs_v2');
        localStorage.removeItem('b2b_farmer_contracts');
        localStorage.removeItem('b2b_farmer_rfqs');
        localStorage.removeItem('b2b_farmer_lots');
        localStorage.removeItem('farmer_local_settlements');
      }
      localStorage.setItem('hona_active_farmer_id', String(storedUser.id));
    }

    setCurrentUser(storedUser);
    loadPortalData();

    // Tự động đồng bộ ngay khi người mua gửi yêu cầu đàm phán RFQ hoặc Admin duyệt/sửa lô hàng (có debounce để tránh bão request)
    const handleRfqUpdate = (e?: Event) => {
      console.log('Farmer Portal: Sync event received, debounced reload...', e);
      debouncedLoadPortalData();
    };
    window.addEventListener('b2b_rfq_updated', handleRfqUpdate);
    window.addEventListener('b2b_lot_updated', handleRfqUpdate);
    window.addEventListener('b2b_sync_event', handleRfqUpdate);
    window.addEventListener('storage', handleRfqUpdate);
    window.addEventListener('focus', handleRfqUpdate);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        debouncedLoadPortalData();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    // ĐỒNG BỘ REALTIME WEBSOCKET STOMP (Thay thế hoàn toàn setInterval polling gây spam log)
    const unsubWsLots = b2bWebSocket.subscribeLots((payload) => {
      const action = String(payload?.action || '').toUpperCase();
      const lotObj = payload?.lot || payload;
      const lotFarmerId = lotObj?.farmerId ?? payload?.farmerId;
      const isOwnedByCurrentFarmer =
        !lotFarmerId || !currentUser?.id || Number(lotFarmerId) === Number(currentUser.id);

      const lotCode = lotObj?.lotCode || payload?.lotCode || 'Lô nông sản';
      const productName = lotObj?.productName || payload?.productName || 'Lô nông sản';
      const lotId = lotObj?.id ?? payload?.id;

      if (isOwnedByCurrentFarmer) {
        if (action === 'LOT_APPROVED' || action === 'APPROVED') {
          setRealtimeNotification(`✓ Lô hàng ${lotCode} đã được Quản trị viên duyệt mở bán sỉ thành công!`);
          setTimeout(() => setRealtimeNotification(null), 6000);
        } else if (action === 'LOT_UPDATED' || action === 'LOT_STATUS_CHANGED') {
          const msg = `Quản trị viên vừa chỉnh sửa/cập nhật thông số lô "${productName}" (${lotCode}).`;
          setRealtimeNotification(msg);
          setTimeout(() => setRealtimeNotification(null), 6000);
          appendAdminLotNotice('UPDATED', lotCode, productName, msg);
        } else if (action === 'LOT_DELETED') {
          const msg = `Quản trị viên đã xóa lô nông sản "${productName}" (${lotCode}) khỏi hệ thống.`;
          setRealtimeNotification(msg);
          setTimeout(() => setRealtimeNotification(null), 7000);
          appendAdminLotNotice('DELETED', lotCode, productName, msg);
          if (lotId) {
            setLots((prev) => prev.filter((l) => Number(l.id) !== Number(lotId)));
          }
        }
      }
      debouncedLoadPortalData();
    });

    const unsubWsRfqs = b2bWebSocket.subscribeRfqs((payload) => {
      debouncedLoadPortalData();
      const rfqCode = payload?.rfqCode || payload?.rfq?.rfqCode || '';
      const act = String(payload?.action || '').toUpperCase();
      setRealtimeNotification(
        act === 'RFQ_EDITED'
          ? `📝 Thương lái vừa cập nhật lại yêu cầu đàm phán (RFQ ${rfqCode})!`
          : `📩 Có đề xuất đàm phán giá sỉ (RFQ ${rfqCode}) vừa được gửi đến!`
      );
      setTimeout(() => setRealtimeNotification(null), 5000);
    });

    const unsubWsContracts = b2bWebSocket.subscribeContracts((payload) => {
      const contractCode = String(
        payload?.contractCode || payload?.contract?.contractCode || payload?.contract?.contract_code || ''
      ).trim();
      const action = String(
        payload?.action || payload?.contract?.status || payload?.contract?.deposit_status || ''
      ).toUpperCase();

      if (action === 'DEPOSIT_PAID' && contractCode) {
        setContracts((prev) =>
          prev.map((c) =>
            c.contractCode && c.contractCode.trim().toUpperCase() === contractCode.toUpperCase()
              ? {
                  ...c,
                  depositStatus: 'DEPOSIT_PAID',
                  status: !c.status || c.status === 'AGREED' || c.status === 'RFQ_SENT' ? 'DEPOSIT_PAID' : c.status,
                }
              : c
          )
        );
        setRealtimeNotification(`Thương lái đã nộp cọc 30% cho hợp đồng ${contractCode}! Bạn có thể bắt đầu thu hoạch.`);
      } else if (action === 'EPOD_SIGNED' || action === 'DELIVERED') {
        if (contractCode) {
          setContracts((prev) =>
            prev.map((c) =>
              c.contractCode && c.contractCode.trim().toUpperCase() === contractCode.toUpperCase()
                ? { ...c, status: 'DELIVERED', fulfillmentStatus: 'DELIVERED', fulfillmentStep: 5 }
                : c
            )
          );
        }
        setRealtimeNotification(`Hợp đồng ${contractCode} đã được ký nhận giao hàng!`);
      } else if (action === 'BALANCE_PAID') {
        if (contractCode) {
          setContracts((prev) =>
            prev.map((c) =>
              c.contractCode && c.contractCode.trim().toUpperCase() === contractCode.toUpperCase()
                ? {
                    ...c,
                    status: 'DELIVERED',
                    fulfillmentStatus: 'COMPLETED',
                    fulfillmentStep: 6,
                    fulfillmentStatusName: 'Hoàn Thành · Buyer Đã Thanh Toán Đủ 100%',
                    remainingPaymentStatus: 'PAID',
                  }
                : c
            )
          );
        }
        setRealtimeNotification(`Thương lái đã thanh toán đủ 70% còn lại cho hợp đồng ${contractCode} · Chờ Kế toán giải ngân!`);
      } else if (action === 'SETTLED' || action === 'FINAL_PAID') {
        if (contractCode) {
          setContracts((prev) =>
            prev.map((c) =>
              c.contractCode && c.contractCode.trim().toUpperCase() === contractCode.toUpperCase()
                ? {
                    ...c,
                    status: 'SETTLED',
                    fulfillmentStatus: 'SETTLED',
                    fulfillmentStep: 6,
                    remainingPaymentStatus: 'PAID',
                  }
                : c
            )
          );
        }
        setRealtimeNotification(`Sàn HoNa Fresh đã giải ngân hoàn tất cho hợp đồng ${contractCode}!`);
      } else {
        setRealtimeNotification(`Hợp đồng ${contractCode} vừa có cập nhật mới!`);
      }
      setTimeout(() => setRealtimeNotification(null), 5000);
      debouncedLoadPortalData();
    });

    // KẾT NỐI BROADCAST CHANNEL (Realtime sync hai chiều tức thì với Buyer Portal & Quản Trị Viên)
    const unsubscribeSync = subscribeB2bSyncEvents((event) => {
      console.log('Farmer Portal received BroadcastChannel event:', event);
      if (event.type === 'RFQ_CREATED') {
        setRealtimeNotification('Có thương lái vừa gửi yêu cầu đàm phán giá mới!');
        setTimeout(() => setRealtimeNotification(null), 5000);
        debouncedLoadPortalData();
      } else if (event.type === 'DEPOSIT_PAID') {
        setRealtimeNotification('Thương lái đã nộp cọc 30% bảo chứng thành công! Bạn có thể bắt đầu thu hoạch.');
        setTimeout(() => setRealtimeNotification(null), 5000);
        debouncedLoadPortalData();
      } else if (event.type === 'EPOD_SIGNED') {
        setRealtimeNotification('Thương lái đã ký nhận hàng! Khoản thanh toán 70% đã được giải ngân về ví.');
        setTimeout(() => setRealtimeNotification(null), 5000);
        debouncedLoadPortalData();
      } else if (event.type === 'RFQ_ACCEPTED_BY_BUYER' || event.type === 'ACCEPTED') {
        const payload: any = event.payload;
        const acceptedRfq = payload?.rfq;
        const newContract = payload?.newContract;
        const rfqCode = acceptedRfq?.rfqCode || payload?.rfqCode;
        const rfqId = acceptedRfq?.id || payload?.rfqId;
        setRealtimeNotification(`✓ Thương lái vừa đồng ý chốt giá cho đơn RFQ ${rfqCode || ''}! Hợp đồng B2B đã được khởi tạo.`);
        setTimeout(() => setRealtimeNotification(null), 6000);

        // Cập nhật lạc quan danh sách RFQ sang ACCEPTED ngay lập tức
        setRfqs((prev) =>
          prev.map((r) => {
            const isMatch = (rfqId && r.id === rfqId) || (rfqCode && r.rfqCode === rfqCode);
            if (isMatch) {
              return {
                ...r,
                status: 'ACCEPTED',
                contractId: newContract?.id || r.contractId,
                contractCode: newContract?.contractCode || r.contractCode,
              };
            }
            return r;
          })
        );

        // Bổ sung hợp đồng mới vào danh sách hợp đồng
        if (newContract) {
          setContracts((prev) => {
            if (prev.some((c) => c.id === newContract.id || c.contractCode === newContract.contractCode)) return prev;
            return [{
              id: newContract.id,
              contractCode: newContract.contractCode,
              rfqId: newContract.id,
              rfqCode: newContract.rfqCode,
              harvestLotId: newContract.lotId,
              lotCode: newContract.lotCode,
              productName: newContract.productName,
              buyerName: newContract.buyerName,
              buyerPhone: newContract.buyerPhone,
              quantity: newContract.quantityKg,
              unitPrice: newContract.agreedPricePerKg,
              totalAmount: newContract.totalAmount,
              depositAmount: newContract.depositAmount,
              depositStatus: newContract.depositStatus,
              fulfillmentStatus: 'WAITING_HARVEST',
              hubName: newContract.deliveryAddress,
              hubDeliveryDate: new Date().toISOString().slice(0, 10),
              createdAt: new Date().toISOString(),
              hasQc: true,
            } as any, ...prev];
          });
        }

        debouncedLoadPortalData();
      } else if (event.type === 'LOT_STATUS_UPDATED') {
        const payload: any = event.payload;
        const status = payload?.status || payload?.lot?.status;
        const lotCode = payload?.lotCode || payload?.lot?.lotCode || 'Lô nông sản';
        const lotId = payload?.lotId || payload?.lot?.id;
        const auditNote = payload?.auditNote || payload?.lot?.auditNote;
        const rejectionReason = payload?.rejectionReason || payload?.lot?.rejectionReason;

        if (status === 'OPEN') {
          setRealtimeNotification(`✓ Lô hàng ${lotCode} đã được Quản trị viên duyệt mở bán sỉ thành công!`);
        } else if (status === 'REJECTED') {
          setRealtimeNotification(`Lô hàng ${lotCode} bị từ chối phê duyệt: ${payload?.rejectionReason || 'Vui lòng kiểm tra lại'}`);
        } else if (status === 'SUSPENDED') {
          setRealtimeNotification(`Lô hàng ${lotCode} đã bị Quản trị viên tạm khóa.`);
        }
        setTimeout(() => setRealtimeNotification(null), 6000);

        // Cập nhật lạc quan state `lots` tức thì 0 giây
        if (status) {
          setLots((prev) =>
            prev.map((l) => {
              const matchCode = lotCode && l.lotCode && (l.lotCode.trim().toUpperCase() === String(lotCode).trim().toUpperCase());
              const matchId = lotId && (String(l.id).trim() === String(lotId).trim());
              if (matchCode || matchId) {
                return {
                  ...l,
                  status,
                  auditNote: auditNote !== undefined ? auditNote : l.auditNote,
                  rejectionReason: rejectionReason !== undefined ? rejectionReason : l.rejectionReason,
                };
              }
              return l;
            })
          );
        }
      } else if (event.type === 'LOT_UPDATED') {
        const payload: any = event.payload;
        const lotObj = payload?.lot || payload?.updatedLot || payload;
        const lotFarmerId = payload?.farmerId ?? lotObj?.farmerId;
        if (!lotFarmerId || !currentUser?.id || Number(lotFarmerId) === Number(currentUser.id)) {
          const lotCode = payload?.lotCode || lotObj?.lotCode || 'Lô nông sản';
          const productName = payload?.productName || lotObj?.productName || 'Lô nông sản';
          const msg = `Quản trị viên vừa cập nhật/chỉnh sửa thông số lô "${productName}" (${lotCode}).`;
          setRealtimeNotification(msg);
          setTimeout(() => setRealtimeNotification(null), 6000);
          appendAdminLotNotice('UPDATED', lotCode, productName, msg);
        }
      } else if (event.type === 'LOT_DELETED') {
        const payload: any = event.payload;
        const lotFarmerId = payload?.farmerId;
        if (!lotFarmerId || !currentUser?.id || Number(lotFarmerId) === Number(currentUser.id)) {
          const lotCode = payload?.lotCode || 'Lô nông sản';
          const productName = payload?.productName || 'Lô nông sản';
          const lotId = payload?.lotId;
          const msg = `Quản trị viên đã xóa lô nông sản "${productName}" (${lotCode}) khỏi hệ thống.`;
          setRealtimeNotification(msg);
          setTimeout(() => setRealtimeNotification(null), 7000);
          appendAdminLotNotice('DELETED', lotCode, productName, msg);
          if (lotId) {
            setLots((prev) => prev.filter((l) => Number(l.id) !== Number(lotId)));
          }
        }
      } else if (event.type === 'LOT_CREATED') {
        const payload: any = event.payload;
        const source = payload?.source || payload?.creatorRole;
        const lot = payload?.lot || payload;
        const productName = lot?.productName || 'Nông sản';
        const lotCode = lot?.lotCode || '';
        if (source === 'ADMIN') {
          setRealtimeNotification(`Ban quản trị vừa đăng lô "${productName}" (${lotCode}) với đầy đủ thông số và mở bán sỉ trên sàn B2B!`);
          setTimeout(() => setRealtimeNotification(null), 6000);
        }
      }
      debouncedLoadPortalData();
    });

    return () => {
      if (syncDebounceTimerRef.current) {
        clearTimeout(syncDebounceTimerRef.current);
      }
      unsubWsLots();
      unsubWsRfqs();
      unsubWsContracts();
      window.removeEventListener('b2b_rfq_updated', handleRfqUpdate);
      window.removeEventListener('b2b_lot_updated', handleRfqUpdate);
      window.removeEventListener('b2b_sync_event', handleRfqUpdate);
      window.removeEventListener('storage', handleRfqUpdate);
      window.removeEventListener('focus', handleRfqUpdate);
      document.removeEventListener('visibilitychange', handleVisibility);
      unsubscribeSync();
    };
  }, [debouncedLoadPortalData]);

  // Danh sách các Nông Dân / HTX thực tế trên sàn
  const SAMPLE_FARMERS = [
    {
      username: 'farmer_donduong',
      name: 'HTX Nông Nghiệp Rau Sạch Đơn Dương',
      phone: '0988.100.222',
      lots: 'Lô 309 (Bắp Cải Mỹ), Lô 310 (Cà Chua Mỹ)',
      desc: 'Sở hữu 2 lô nông sản vừa được Quản trị viên duyệt',
    },
    {
      username: 'farmer_dalat',
      name: 'HTX Nông Nghiệp Đà Lạt GAP',
      phone: '0988.100.222',
      lots: 'Lô 61 (Cải thìa), Lô 62 (Bông cải xanh), Lô 96 (Rau gia vị)',
      desc: 'Vùng trồng nông sản cao nguyên chuẩn VietGAP',
    },
    {
      username: 'farmer_buonho',
      name: 'Hợp Tác Xã Rau Củ Quả Buôn Hồ',
      phone: '0912.345.678',
      lots: 'Lô 59 (Cải bó xôi Đắk Lắk)',
      desc: 'Vùng chuyên canh nông sản Tây Nguyên',
    },
  ];

  const handleSwitchFarmer = async (username: string, label: string) => {
    setIsLoggingIn(true);
    try {
      let user: any;
      try {
        user = await loginApi(username, 'Farmer@123456', true);
      } catch {
        user = await loginApi(username, 'farmer123', true);
      }
      if (user && ('token' in user || 'username' in user || 'accessToken' in user)) {
        setCurrentUser(user as AuthResponse);
      }
      await loadPortalData();
      setRealtimeNotification(`Đã chuyển sang tài khoản nông dân: ${label}`);
      setTimeout(() => setRealtimeNotification(null), 5000);
    } catch (err: unknown) {
      alert(`Không thể đăng nhập vào ${label}: ${(err as Error).message}`);
    } finally {
      setIsLoggingIn(false);
    }
  };

  // Quick Login Action
  const handleQuickLoginFarmer = async () => {
    await handleSwitchFarmer('farmer_dalat', 'HTX Nông Nghiệp Đà Lạt GAP');
  };

  // KIỂM TRA QUYỀN TRUY CẬP: CHỈ TÀI KHOẢN FARMER / COOPERATIVE MỚI ĐƯỢC VÀO
  const isFarmer = Boolean(
    currentUser && (
      currentUser.roles?.some((r) =>
        ['ROLE_FARMER', 'FARMER', 'ROLE_COOPERATIVE', 'COOPERATIVE'].includes(r)
      ) ||
      currentUser.username === 'farmer_dalat'
    )
  );

  const handleLogoutFarmer = async () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('xanhfarm_user');
      sessionStorage.removeItem('xanhfarm_user');
      localStorage.removeItem('user');
      localStorage.removeItem('token');
    }
    setCurrentUser(null);
    setProfile(null);
    setStats(null);
    setLots([]);
    setRfqs([]);
    setContracts([]);
    setSettlements([]);

    try {
      await logoutApi();
    } catch {
      // ignore
    }

    try {
      const channel = new BroadcastChannel('hona-auth');
      channel.postMessage('logout');
      channel.close();
    } catch {
      // ignore
    }

    // Chuyển hướng ngay lập tức về trang Đăng Nhập chính của hệ thống
    if (typeof window !== 'undefined') {
      window.location.href = '/dang-nhap';
    } else {
      router.push('/dang-nhap');
    }
  };

  // Format Currency
  const formatVnd = (num?: number) => {
    if (num === undefined || num === null) return '0 đ';
    return num.toLocaleString('vi-VN') + ' đ';
  };

  // Handle Create Lot
  const handleCreateLot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingLot) return;
    
    // Ràng buộc & Validation chặt chẽ cho Lô Vụ Mùa
    const activePuc = profile?.pucCode || profileForm.pucCode || 'VN-LDO-PUC-0849';
    const errors: Record<string, string> = {};

    if (!newLot.productName || newLot.productName.trim().length < 2) {
      errors.productName = 'Vui lòng nhập tên nông sản rõ ràng (VD: Cà Chua Beef Đà Lạt).';
    }
    if (!newLot.imageUrl) {
      errors.imageUrl = 'Vui lòng cung cấp hình ảnh minh họa thực tế cho lô nông sản.';
    }
    if (newLot.totalQuantity < 100) {
      errors.totalQuantity = 'Sản lượng đăng bán tối thiểu cho sàn B2B là 100 kg.';
    }
    if (newLot.expiryDate <= newLot.harvestDate) {
      errors.expiryDate = 'Hạn bảo quản tươi ngon phải sau ngày dự kiến thu hoạch!';
    }
    if (newLot.minTemp > newLot.maxTemp) {
      errors.temp = 'Nhiệt độ tối thiểu không được lớn hơn nhiệt độ tối đa!';
    }
    if (Number(newLot.tier1Min) >= Number(newLot.tier2Min) || Number(newLot.tier2Min) >= Number(newLot.tier3Min)) {
      errors.tierQty = 'Khối lượng mua sỉ bậc sau phải lớn hơn bậc trước (Bậc 1 < Bậc 2 < Bậc 3).';
    }
    if (Number(newLot.tier1Price) <= 0 || Number(newLot.tier2Price) <= 0 || Number(newLot.tier3Price) <= 0) {
      errors.tierPrice = 'Vui lòng nhập đơn giá sỉ hợp lệ (> 0 đ/kg) cho cả 3 bậc giá.';
    } else if (Number(newLot.tier1Price) < Number(newLot.tier2Price) || Number(newLot.tier2Price) < Number(newLot.tier3Price)) {
      errors.tierPrice = 'Đơn giá sỉ mua số lượng lớn phải ưu đãi hơn hoặc bằng (Bậc 1 >= Bậc 2 >= Bậc 3).';
    }

    if (Object.keys(errors).length > 0) {
      setLotFormErrors(errors);
      alert('Vui lòng kiểm tra lại thông tin lô hàng chưa hợp lệ!');
      return;
    }
    setLotFormErrors({});
    setIsSubmittingLot(true);

    try {
      const minTemp = Number(newLot.minTemp);
      const maxTemp = Number(newLot.maxTemp);
      const basePrice = Number(newLot.tier1Price) || 0;

      const tierPricing = [
        { minKg: Number(newLot.tier1Min), pricePerKg: Number(newLot.tier1Price), price: Number(newLot.tier1Price) },
        { minKg: Number(newLot.tier2Min), pricePerKg: Number(newLot.tier2Price), price: Number(newLot.tier2Price) },
        { minKg: Number(newLot.tier3Min), pricePerKg: Number(newLot.tier3Price), price: Number(newLot.tier3Price) },
      ];

      // NẾU ĐANG Ở CHẾ ĐỘ CHỈNH SỬA LÔ HÀNG ĐÃ ĐĂNG
      if (editingLotId) {
        const updatedLot = await updateHarvestLotApi(editingLotId, {
          productName: newLot.productName.trim(),
          categorySlug: newLot.categorySlug,
          imageUrl: newLot.imageUrl,
          pucCode: newLot.pucCode || activePuc,
          harvestDate: newLot.harvestDate,
          expiryDate: newLot.expiryDate,
          totalQuantity: Number(newLot.totalQuantity),
          unit: newLot.unit,
          minTemp: Number(newLot.minTemp),
          maxTemp: Number(newLot.maxTemp),
          hubLocation: newLot.hubLocation,
          tierPricingJson: JSON.stringify(tierPricing),
        });

        const mergedUpdatedLot = { ...updatedLot, tierPricing };
        setLots((prev) =>
          prev.map((l) => (l.id === editingLotId ? { ...l, ...mergedUpdatedLot } : l))
        );

        // ĐỒNG BỘ THỜI GIAN THỰC LÊN SÀN B2B, BUYER CONSOLE & TRÌNH DUYỆT KHÁC
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('b2b_sync_event', {
              detail: { type: 'LOT_UPDATED', lot: mergedUpdatedLot, lotId: editingLotId },
            })
          );
          window.dispatchEvent(
            new CustomEvent('b2b_lot_updated', {
              detail: { type: 'LOT_UPDATED', lot: mergedUpdatedLot, lotId: editingLotId },
            })
          );
          window.dispatchEvent(new Event('storage'));
        }

        fetch('/api/b2b-shared-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'UPDATE_LOT',
            lotId: editingLotId,
            lot: mergedUpdatedLot,
          }),
        }).catch(() => {});

        alert('Cập nhật thông tin Lô Nông Sản thành công! Dữ liệu đã được đồng bộ trực tiếp lên sàn B2B.');
        setIsLotModalOpen(false);
        setEditingLotId(null);
        return;
      }

      const realFarmName = profile?.farmName || profileForm.farmName || currentUser?.companyName || currentUser?.fullName || 'Nông trại HoNa Fresh';

      // MÃ SỐ VÙNG TRỒNG (PUC) ÁP CỨNG TỪ HỒ SƠ VÙNG TRỒNG ĐÃ XÁC THỰC
      const createdLot = await createHarvestLotApi({
        productName: newLot.productName.trim(),
        farmerName: realFarmName,
        categorySlug: newLot.categorySlug,
        imageUrl: newLot.imageUrl,
        pucCode: activePuc,
        harvestDate: newLot.harvestDate,
        expiryDate: newLot.expiryDate,
        totalQuantity: Number(newLot.totalQuantity),
        unit: newLot.unit,
        minTemp: minTemp,
        maxTemp: maxTemp,
        reqTempMin: minTemp,
        reqTempMax: maxTemp,
        basePricePerKg: basePrice,
        hubLocation: newLot.hubLocation || profile?.location || profileForm.farmAddress || 'Lâm Đồng',
        tierPricingJson: JSON.stringify(tierPricing),
      });

      setLots((prev) => [createdLot, ...prev]);
      if (stats && createdLot.status === 'OPEN') {
        setStats({ ...stats, openLotsCount: stats.openLotsCount + 1 });
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('b2b_sync_event', { detail: { type: 'LOT_CREATED', lot: createdLot } }));
        window.dispatchEvent(new CustomEvent('b2b_lot_updated', { detail: { type: 'LOT_CREATED', lot: createdLot } }));
        window.dispatchEvent(new Event('storage'));
      }
      alert(
        'Đăng ký Lô Nông Sản thành công! Lô hàng đang ở trạng thái "Chờ Quản trị viên xét duyệt & bổ sung thông số". Hệ thống đã gửi thông báo đến Quản trị viên.'
      );
      setIsLotModalOpen(false);
      setActiveTab('lots');
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Lỗi khi tạo lô hàng');
    } finally {
      setIsSubmittingLot(false);
    }
  };

  // Handle RFQ Action
  const handleAcceptRfq = async (rfqId: number) => {
    if (
      !confirm(
        'Bạn có chắc chắn muốn ĐỒNG Ý đề xuất giá này? Hệ thống sẽ tự động xác lập Hợp Đồng và thông báo cho Thương lái nộp cọc 30% bảo chứng an toàn.'
      )
    )
      return;
    try {
      const targetRfq = rfqs.find((r) => r.id === rfqId || (r.rfqCode && String(r.id) === String(rfqId)));
      const rfqIdentifier = targetRfq?.rfqCode || rfqId;

      const serverRfq = await respondToRfqApi(rfqId, { action: 'ACCEPT' });
      let syncResultContract: any = null;
      let canonicalContract: B2BContract | null = null;

      if (serverRfq?.syncSource === 'BACKEND' && serverRfq.contractId) {
        // Backend đã tạo hợp đồng thật. Không tạo thêm hợp đồng local giả;
        // lấy đúng bản ghi server để Buyer/Farmer dùng cùng ID và mã hợp đồng.
        const serverContracts = await getFarmerContractsApi().catch(() => []);
        canonicalContract = serverContracts.find((contract) =>
          contract.id === serverRfq.contractId ||
          (serverRfq.contractCode && contract.contractCode === serverRfq.contractCode) ||
          contract.rfqId === rfqId
        ) || null;
        if (canonicalContract) saveLocalContract(canonicalContract);
      }

      if (!canonicalContract) throw new Error('Chưa tải được hợp đồng từ máy chủ. Hãy làm mới danh sách trước khi đặt cọc.');

      setRfqs((prev) =>
        prev.map((r) => (r.id === rfqId || (r.rfqCode && r.rfqCode === rfqIdentifier) ? { ...r, status: 'ACCEPTED' } : r))
      );

      fetch('/api/b2b-shared-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'UPDATE_RFQ_STATUS',
          rfqCode: targetRfq?.rfqCode,
          id: rfqId,
          status: 'ACCEPTED',
        }),
      }).catch(() => {});

      if (targetRfq) {
        const contractCode = canonicalContract?.contractCode || syncResultContract?.contractCode || `HD-2026-B2B-${Math.floor(100 + Math.random() * 900)}`;
        const resolvedUnitPrice = targetRfq.targetPrice || 15000;
        const resolvedQuantity = targetRfq.requestedQuantity || 1000;
        const total = resolvedQuantity * resolvedUnitPrice;
        const deposit = Math.round(total * 0.3);

        const newContract: B2BContract = canonicalContract || {
          id: syncResultContract?.id || Date.now(),
          contractCode,
          rfqId: targetRfq.id,
          rfqCode: targetRfq.rfqCode,
          harvestLotId: targetRfq.harvestLotId,
          lotCode: targetRfq.harvestLotCode,
          productName: targetRfq.productName,
          buyerName: targetRfq.buyerName,
          buyerPhone: targetRfq.buyerPhone,
          quantity: resolvedQuantity,
          unitPrice: resolvedUnitPrice,
          totalAmount: total,
          depositAmount: deposit,
          depositStatus: syncResultContract?.depositStatus === 'DEPOSIT_PAID' ? 'DEPOSIT_PAID' : 'PENDING_DEPOSIT',
          fulfillmentStatus: 'WAITING_HARVEST',
          hubName: targetRfq.hubLocation || 'Trạm Lạnh Cross-docking Đức Trọng, Lâm Đồng',
          hubDeliveryDate: targetRfq.deliveryDate || new Date().toISOString().slice(0, 10),
          createdAt: new Date().toISOString(),
          hasQc: true,
        };

        const updatedContracts = [newContract, ...contracts.filter((c) => c.contractCode !== newContract.contractCode)];
        setContracts(updatedContracts);
        saveLocalContract(newContract);
        saveLocalRfqUpdate({
          id: targetRfq.id,
          rfqCode: targetRfq.rfqCode,
          status: 'ACCEPTED',
        });

        // ĐỒNG BỘ THỜI GIAN THỰC CHO CẢ BROADCAST CHANNEL LẪN SERVER SHARED SYNC (BUYER THẤY NGAY 0S)
        fetch('/api/b2b-shared-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'REGISTER_CONTRACT', contract: newContract }),
        }).catch(() => {});

        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('b2b_sync_event', { detail: { type: 'CONTRACT_CREATED', contract: newContract } }));
          window.dispatchEvent(new CustomEvent('b2b_contract_updated', { detail: newContract }));
          window.dispatchEvent(new CustomEvent('b2b_rfq_updated', { detail: { id: targetRfq.id, rfqCode: targetRfq.rfqCode, status: 'ACCEPTED' } }));
          window.dispatchEvent(new Event('storage'));
        }

        setSelectedContractId(newContract.id);
        const qc = await getContractQcApi(newContract.id, newContract);
        setSelectedContractQc(qc);

        setStats((prev) => ({
          totalRevenue: (prev?.totalRevenue || 51749500) + newContract.totalAmount,
          escrowHolding: (prev?.escrowHolding || 16500000) + newContract.depositAmount,
          openLotsCount: prev?.openLotsCount || lots.length,
          runningContractsCount: updatedContracts.length,
          pendingRfqCount: Math.max(0, (prev?.pendingRfqCount || rfqs.length) - 1),
        }));
      }

      alert('Đã chấp thuận đề xuất! Hợp đồng B2B đã được khởi tạo thành công và đồng bộ tới Thương lái.');
      setRfqSubTab('contracts');
      setActiveTab('orders');
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Lỗi khi phản hồi RFQ');
    }
  };

  const handleToggleRfqHistory = async (rfqId: number) => {
    if (expandedRfqHistory === rfqId) {
      setExpandedRfqHistory(null);
      return;
    }
    setExpandedRfqHistory(rfqId);
    if (!rfqHistories[rfqId]) {
      const events = await getFarmerRfqHistoryApi(rfqId);
      setRfqHistories((prev) => ({ ...prev, [rfqId]: events as unknown as RfqHistoryEvent[] }));
    }
  };

  const handleCounterRfq = async () => {
    if (!counterModalRfq) return;
    try {
      await respondToRfqApi(counterModalRfq.id, {
        action: 'COUNTER',
        counterPrice: Number(counterPrice),
        counterQuantity: Number(counterQty),
      });

      try {
        farmerRespondRfq(counterModalRfq.id, 'COUNTER', Number(counterPrice));
      } catch (_) {
        try {
          farmerRespondRfq(counterModalRfq.rfqCode, 'COUNTER', Number(counterPrice));
        } catch (e) {}
      }

      saveLocalRfqUpdate({
        id: counterModalRfq.id,
        rfqCode: counterModalRfq.rfqCode,
        status: 'WAITING_BUYER',
        counterPrice: Number(counterPrice),
        counterQuantity: Number(counterQty),
      });

      setRfqs((prev) =>
        prev.map((r) =>
          r.id === counterModalRfq.id
            ? { ...r, counterPrice: Number(counterPrice), counterQuantity: Number(counterQty) }
            : r
        )
      );

      // ĐỒNG BỘ THỜI GIAN THỰC LÊN SERVER SHARED SYNC ĐỂ BÊN BUYER THẤY TỨC THÌ (KHÔNG CẦN F5)
      fetch('/api/b2b-shared-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'UPDATE_RFQ_STATUS',
          id: counterModalRfq.id,
          rfqCode: counterModalRfq.rfqCode,
          status: 'WAITING_BUYER',
          counterPrice: Number(counterPrice),
          counterQuantity: Number(counterQty),
        }),
      }).catch(() => {});

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('b2b_sync_event', {
            detail: {
              type: 'RFQ_UPDATED',
              id: counterModalRfq.id,
              rfqCode: counterModalRfq.rfqCode,
              status: 'WAITING_BUYER',
              counterPrice: Number(counterPrice),
              counterQuantity: Number(counterQty),
            },
          })
        );
        window.dispatchEvent(
          new CustomEvent('b2b_rfq_updated', {
            detail: {
              id: counterModalRfq.id,
              rfqCode: counterModalRfq.rfqCode,
              status: 'WAITING_BUYER',
              counterPrice: Number(counterPrice),
            },
          })
        );
        window.dispatchEvent(new Event('storage'));
      }

      alert('Đã gửi đề xuất thương lượng lại thành công cho Thương lái.');
      setCounterModalRfq(null);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Lỗi khi thương lượng RFQ');
    }
  };

  const handleRejectRfq = async () => {
    if (!rejectModalRfq) return;
    try {
      await respondToRfqApi(rejectModalRfq.id, {
        action: 'REJECT',
        rejectReason,
      });

      try {
        farmerRespondRfq(rejectModalRfq.id, 'REJECT', undefined, rejectReason);
      } catch (_) {
        try {
          farmerRespondRfq(rejectModalRfq.rfqCode, 'REJECT', undefined, rejectReason);
        } catch (e) {}
      }

      saveLocalRfqUpdate({
        id: rejectModalRfq.id,
        rfqCode: rejectModalRfq.rfqCode,
        status: 'REJECTED',
        rejectReason,
      });

      setRfqs((prev) =>
        prev.map((r) =>
          r.id === rejectModalRfq.id ? { ...r, status: 'REJECTED' } : r
        )
      );

      alert('Đã từ chối đề xuất chào mua.');
      setRejectModalRfq(null);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Lỗi khi từ chối RFQ');
    }
  };

  // Handle Save Profile
  const handleSaveProfile = async () => {
    const errors = validateFarmerProfile(profileForm);
    if (Object.keys(errors).length > 0) {
      setProfileErrors(errors);
      alert('Vui lòng kiểm tra và sửa các thông tin chưa hợp lệ (được đánh dấu đỏ)!');
      return;
    }
    setProfileErrors({});

    try {
      const updated = await updateFarmerProfileApi({
        ...profileForm,
        location: profileForm.farmAddress,
        phone: profileForm.contactPhone,
      } as any);
      setProfile(updated);
      setIsEditingProfile(false);
      alert('Đã cập nhật hồ sơ vùng trồng PUC và tài khoản thụ hưởng thành công!');
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Lỗi khi lưu hồ sơ');
    }
  };

  // Handle Select Contract QC
  const handleSelectContractQc = async (contractId: number) => {
    setSelectedContractId(contractId);
    const contract = contracts.find((c) => c.id === contractId);
    const qc = await getContractQcApi(contractId, contract);
    setSelectedContractQc(qc);
  };

  const currentTaxSettlement =
    settlements.find((s) => s.id === viewingTaxSettlementId) || settlements[0];

  // =========================================================================
  // ROLE GUARD: NẾU CHƯA ĐĂNG NHẬP HOẶC KHÔNG PHẢI TÀI KHOẢN NÔNG DÂN
  // =========================================================================
  if (!isFarmer) {
    return (
      <div className="min-h-screen bg-[#F9F9F5] flex flex-col font-sans">
        {/* HEADER ĐƠN GIẢN */}
        <header className="bg-[#10542C] text-white px-6 py-4 flex items-center justify-between shadow-md">
          <div className="flex items-center gap-3">
            <Link href="/" className="inline-flex items-center shrink-0">
              <img
                src="/assets/logo/Logo_full.png"
                alt="HoNa Fresh"
                className="h-12 w-auto object-contain [filter:drop-shadow(1px_0_0_#fff)_drop-shadow(-1px_0_0_#fff)_drop-shadow(0_1px_0_#fff)_drop-shadow(0_-1px_0_#fff)_drop-shadow(0_0_4px_rgba(255,255,255,0.65))]"
              />
            </Link>
            <div>
              <p className="text-xs font-bold text-white">Cổng Quản Trị Vụ Mùa & Chuỗi Cung Ứng Lạnh Nông Dân</p>
            </div>
          </div>
          <Link
            href="/"
            className="flex items-center gap-1.5 text-xs bg-white text-[#10542C] hover:bg-emerald-50 font-bold px-3.5 py-2 rounded-xl transition shadow-xs cursor-pointer"
          >
            <span>Về Sàn Chợ Sỉ</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        </header>

        {/* NỘI DUNG THÔNG BÁO BẢO VỆ QUYỀN TRUY CẬP */}
        <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
          <div className="max-w-md w-full bg-white rounded-3xl border border-[#EAECE8] shadow-xl p-6 sm:p-8 text-center space-y-6">
            <div className="w-20 h-20 mx-auto rounded-3xl bg-emerald-50 text-[#10542C] flex items-center justify-center border-2 border-emerald-200 shadow-inner">
              <Lock className="w-10 h-10 text-emerald-700" />
            </div>

            <div className="space-y-2">
              <span className="inline-block text-[11px] font-bold uppercase tracking-wider text-emerald-800 bg-emerald-100 px-3 py-1 rounded-full">
                Khu Vực Quản Trị Nông Dân
              </span>
              <h2 className="text-xl font-heading font-black text-gray-900">
                {!currentUser
                  ? 'Yêu Cầu Đăng Nhập Tài Khoản Nông Dân'
                  : 'Tài Khoản Không Có Quyền Truy Cập'}
              </h2>
              <p className="text-xs text-gray-600 leading-relaxed">
                {!currentUser
                  ? 'Cổng Nông Trại dành riêng cho Nhà Vườn & Hợp Tác Xã có mã số vùng trồng PUC để quản lý lô thu hoạch, đàm phán giá sỉ và giải ngân.'
                  : `Tài khoản hiện tại (${currentUser.fullName || currentUser.username}) có vai trò Khách Mua Hàng / Thương Lái, không có quyền quản lý vùng trồng.`}
              </p>
            </div>

            {/* HỘP HƯỚNG DẪN TÀI KHOẢN MẪU DEMO */}
            <div className="p-4 bg-emerald-50/80 rounded-2xl border border-emerald-200 text-left text-xs space-y-2.5">
              <span className="font-bold text-[#10542C] block">Chọn Nhà Vườn Trải Nghiệm (Đăng nhập 1-Click):</span>
              
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => handleSwitchFarmer('farmer_donduong', 'HTX Nông Nghiệp Rau Sạch Đơn Dương')}
                  disabled={isLoggingIn}
                  className="w-full p-2.5 bg-white hover:bg-emerald-100/50 rounded-xl border border-emerald-200 text-left transition cursor-pointer flex flex-col gap-0.5"
                >
                  <div className="flex items-center justify-between">
                    <strong className="text-[#10542C] text-xs font-bold">1. HTX Nông Nghiệp Đơn Dương</strong>
                    <span className="font-mono text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded">farmer_donduong</span>
                  </div>
                  <span className="text-[11px] text-emerald-700 font-medium">Lô 309 (Bắp Cải Mỹ) · Lô 310 (Cà Chua Mỹ)</span>
                  <span className="text-[10px] text-gray-500">Xem RFQ đàm phán & hợp đồng của 2 lô vừa duyệt</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSwitchFarmer('farmer_dalat', 'HTX Nông Nghiệp Đà Lạt GAP')}
                  disabled={isLoggingIn}
                  className="w-full p-2.5 bg-white hover:bg-emerald-100/50 rounded-xl border border-emerald-200 text-left transition cursor-pointer flex flex-col gap-0.5"
                >
                  <div className="flex items-center justify-between">
                    <strong className="text-[#10542C] text-xs font-bold">2. HTX Nông Nghiệp Đà Lạt GAP</strong>
                    <span className="font-mono text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded">farmer_dalat</span>
                  </div>
                  <span className="text-[11px] text-emerald-700 font-medium">Lô 61 (Cải thìa) · Lô 62 (Bông cải xanh)</span>
                  <span className="text-[10px] text-gray-500">Vùng trồng rau củ đạt chuẩn VietGAP & OCOP</span>
                </button>
              </div>
            </div>

            {/* CÁC NÚT HÀNH ĐỘNG */}
            <div className="space-y-2.5 pt-2">
              <div className="grid grid-cols-2 gap-2">
                <Link
                  href="/dang-nhap?redirect=/portal/farmer"
                  className="py-2.5 border border-gray-300 hover:bg-gray-50 text-gray-700 font-bold text-xs rounded-xl transition text-center"
                >
                  Đăng Nhập Khác
                </Link>
                <Link
                  href="/"
                  className="py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs rounded-xl transition text-center"
                >
                  Về Trang Chủ
                </Link>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="h-screen overflow-hidden bg-[#F4F6F2] text-[#243A2A] flex flex-col lg:flex-row antialiased font-sans">
      {/* Toast thông báo thời gian thực */}
      {realtimeNotification && (
        <div className="fixed top-4 right-4 z-50 bg-[#10542C] text-white text-xs font-bold px-4 py-2.5 rounded-2xl shadow-xl flex items-center gap-2 animate-in fade-in slide-in-from-top-3">
          <Sparkles className="w-4 h-4 text-[#8BC34A]" />
          <span>{realtimeNotification}</span>
        </div>
      )}

      {/* =========================================================================
          1. MENU DỌC BÊN TRÁI (LEFT SIDEBAR MANAGEMENT - CỐ ĐỊNH, KHÔNG BỊ SCROLL)
      ========================================================================= */}
      <aside className="w-full lg:w-72 lg:h-screen lg:sticky lg:top-0 bg-[#0F3820] text-white flex flex-col shrink-0 border-r border-[#1B4D2E] shadow-xl z-20">
        {/* Logo & Nhãn phân hệ */}
        <div className="p-4 sm:p-5 border-b border-white/10 space-y-2">
          <Link
            href="/"
            className="w-full flex items-center justify-center py-1 transition hover:scale-[1.02]"
          >
            <img
              src="/assets/logo/Logo_full.png"
              alt="HoNa Fresh"
              className="h-16 w-auto object-contain [filter:drop-shadow(1px_0_0_#fff)_drop-shadow(-1px_0_0_#fff)_drop-shadow(0_1px_0_#fff)_drop-shadow(0_-1px_0_#fff)_drop-shadow(0_0_4px_rgba(255,255,255,0.65))]"
            />
          </Link>
          <span className="text-[10px] uppercase font-bold tracking-wider text-[#8BC34A] block text-center">
            Cổng Nông Trại & Nhà Vườn
          </span>
        </div>

        {/* Thông tin nhà vườn tóm tắt */}
        <div className="p-4 mx-4 my-4 rounded-2xl bg-white/5 border border-white/10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-[#8BC34A] text-[#0F3820] flex items-center justify-center font-bold font-heading text-sm shrink-0">
            {profile?.farmName?.charAt(0) || currentUser?.fullName?.charAt(0) || 'N'}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-white truncate">
              {sanitizeVietnamese(profile?.farmName || currentUser?.companyName || 'HTX Nông Nghiệp Đà Lạt GAP')}
            </p>
            <p className="text-[11px] text-[#8BC34A] truncate font-medium">
              Mã PUC: {profile?.pucCode || 'VN-LDO-PUC-0849'}
            </p>
          </div>
        </div>

        {/* Danh sách mục menu */}
        <nav className="flex-1 px-3 space-y-1 overflow-y-auto">
          {[
            { id: 'dashboard', label: 'Tổng Quan Vụ Mùa', icon: LayoutDashboard },
            { id: 'lots', label: 'Lô Vụ Mùa & Mở Bán', icon: Sprout, badge: lots.length },
            { id: 'rfq', label: 'Đơn Đàm Phán Giá Sỉ', icon: Handshake, badge: rfqs.filter((r) => isRfqWaitingForFarmer(r.status)).length },
            { id: 'orders', label: 'Quản Lý Hợp Đồng', icon: FileText, badge: contracts.filter((c) => c.depositStatus === 'DEPOSIT_PAID').length },
            { id: 'settlements', label: 'Ví Tiền & Giải Ngân', icon: Receipt },
            { id: 'profile', label: 'Hồ Sơ Nông Trại & STK', icon: Settings },
            { id: 'ai', label: 'Trợ Lý Nông Nghiệp AI', icon: Sparkles },
          ].map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id as any)}
                className={`w-full flex items-center justify-between px-3.5 py-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  isActive
                    ? 'bg-[#8BC34A] text-[#0F3820] shadow-sm'
                    : 'text-white/80 hover:bg-white/10 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Icon className={`w-4 h-4 ${isActive ? 'text-[#0F3820]' : 'text-[#8BC34A]'}`} />
                  <span>{item.label}</span>
                </div>
                {Boolean(item.badge && item.badge > 0) && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                      isActive ? 'bg-[#0F3820] text-[#8BC34A]' : 'bg-[#E53935] text-white'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Hộp bảo chứng cọc an toàn */}
        <div className="p-3 mx-4 my-2 rounded-2xl bg-white/5 border border-white/10 text-[11px] text-white/80 space-y-1">
          <div className="flex items-center gap-1.5 font-bold text-[#8BC34A]">
            <ShieldCheck className="w-4 h-4 text-[#8BC34A]" />
            <span>Bảo Chứng Đặt Cọc 30%</span>
          </div>
          <p className="text-[10px] text-white/70 leading-relaxed">
            Nông dân an tâm thu hoạch khi thương lái đã nộp cọc 30% vào tài khoản bảo chứng an toàn.
          </p>
        </div>

        {/* Nút đăng xuất ở chân menu */}
        <div className="p-4 border-t border-white/10">
          <button
            type="button"
            onClick={handleLogoutFarmer}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-white/70 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 text-rose-400" />
            <span>Đăng xuất tài khoản</span>
          </button>
        </div>
      </aside>

      {/* =========================================================================
          2. KHU VỰC NỘI DUNG CHÍNH BÊN PHẢI (MAIN CONTENT AREA)
      ========================================================================= */}
      <main className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto">
        {/* Top Header thanh thoát */}
        <header className="h-16 bg-white border-b border-[#EAECE8] px-6 sm:px-8 flex items-center justify-between shrink-0 shadow-2xs">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-[#6B7280]">Bàn làm việc</span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            <strong className="text-[#10542C] capitalize">
              {activeTab === 'dashboard' && 'Tổng quan vụ mùa'}
              {activeTab === 'lots' && 'Quản lý lô thu hoạch'}
              {activeTab === 'rfq' && 'Đơn đàm phán giá sỉ'}
              {activeTab === 'orders' && 'Quản lý hợp đồng'}
              {activeTab === 'settlements' && 'Ví doanh thu & Quyết toán'}
              {activeTab === 'profile' && 'Hồ sơ vùng trồng & STK'}
              {activeTab === 'ai' && 'Trợ lý nông nghiệp HoNa Fresh'}
            </strong>
          </div>

          <div className="flex items-center gap-3">
            {/* Quick Switch Nông Dân */}
            <div className="relative">


              {isFarmerSwitcherOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white rounded-2xl shadow-xl border border-emerald-100 p-2 z-50 animate-in fade-in zoom-in-95">
                  <div className="px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-gray-400">
                    Chọn Nông Dân Để Đồng Bộ & Kiểm Tra
                  </div>
                  <div className="space-y-1">
                    {SAMPLE_FARMERS.map((f) => {
                      const isCurrent = currentUser?.username === f.username;
                      return (
                        <button
                          key={f.username}
                          type="button"
                          onClick={() => {
                            setIsFarmerSwitcherOpen(false);
                            handleSwitchFarmer(f.username, f.name);
                          }}
                          className={`w-full text-left p-2.5 rounded-xl text-xs transition cursor-pointer flex flex-col gap-0.5 ${
                            isCurrent
                              ? 'bg-emerald-50 text-[#10542C] font-bold border border-emerald-200'
                              : 'hover:bg-gray-50 text-gray-700'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-xs">{f.name}</span>
                            {isCurrent && (
                              <span className="w-2 h-2 rounded-full bg-emerald-600" />
                            )}
                          </div>
                          <span className="text-[11px] text-emerald-800 font-medium">{f.lots}</span>
                          <span className="text-[10px] text-gray-500 font-normal">{f.desc}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <B2BNotificationBell audience="FARMER" tone="light" />
            <button
              type="button"
              onClick={() => void loadPortalData()}
              className="px-3.5 py-1.5 rounded-xl bg-[#F4F6F2] hover:bg-[#EAECE8] text-[#10542C] text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Làm mới</span>
            </button>
            <button
              type="button"
              onClick={handleLogoutFarmer}
              className="px-3.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer border border-rose-200"
              title="Đăng xuất khỏi Cổng Nông Trại"
            >
              <LogOut className="w-3.5 h-3.5 text-rose-600" />
              <span>Đăng xuất</span>
            </button>
          </div>
        </header>

        {/* Nội dung chi tiết các Section */}
        <div className="p-6 sm:p-8 space-y-6 flex-1">
          {/* TAB 1: DASHBOARD (REDESIGNED BASED ON 8 CORE DESIGN RULES) */}
          {activeTab === 'dashboard' && (
            <FarmerDashboardView
              stats={stats}
              lots={lots}
              rfqs={rfqs}
              contracts={contracts}
              settlements={settlements}
              profile={profile}
              selectedContractQc={selectedContractQc}
              setActiveTab={setActiveTab}
              handleOpenLotModal={handleOpenLotModal}
              handleAcceptRfq={handleAcceptRfq}
              setCounterModalRfq={setCounterModalRfq}
              setCounterPrice={setCounterPrice}
              setCounterQty={setCounterQty}
              formatVnd={formatVnd}
            />
          )}

          {/* TAB 2: HARVEST LOTS */}
          {activeTab === 'lots' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div>
                  <h2 className="text-lg font-heading font-black text-[#10542C]">
                    Quản Lý Lô Nông Sản Thu Hoạch
                  </h2>
                  <p className="text-xs text-gray-600">
                    Chào bán sỉ theo sản lượng lớn kèm bảng giá ưu đãi theo số lượng và điều kiện bảo quản tươi ngon
                  </p>
                </div>
                <button type="button"
                  onClick={handleOpenLotModal}
                  className="bg-[#10542C] hover:bg-emerald-800 text-white font-bold text-xs px-4 py-2.5 rounded-xl shadow-xs flex items-center gap-2 transition cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Đăng Lô Thu Hoạch Mới</span>
                </button>
              </div>

              {/* THÔNG BÁO SỬA / XÓA LÔ TỪ QUẢN TRỊ VIÊN */}
              {adminLotNotices.length > 0 && (
                <div className="bg-white rounded-2xl border border-amber-200 shadow-xs p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-900 uppercase tracking-wide">
                      <AlertCircle className="w-4 h-4 text-amber-600" />
                      <span>Thông báo thay đổi lô nông sản từ Quản trị viên ({adminLotNotices.length})</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => dismissAdminLotNotice()}
                      className="text-[11px] font-semibold text-gray-500 hover:text-gray-800 cursor-pointer"
                    >
                      Xóa tất cả thông báo
                    </button>
                  </div>
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {adminLotNotices.map((notice) => (
                      <div
                        key={notice.id}
                        className={`flex items-start justify-between gap-3 p-2.5 rounded-xl border text-xs ${
                          notice.type === 'DELETED'
                            ? 'bg-red-50 border-red-200 text-red-900'
                            : 'bg-amber-50/70 border-amber-200 text-amber-950'
                        }`}
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                notice.type === 'DELETED'
                                  ? 'bg-red-100 text-red-700'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {notice.type === 'DELETED' ? 'Đã bị xóa' : 'Đã chỉnh sửa'}
                            </span>
                            <span className="font-bold">{notice.productName}</span>
                            {notice.lotCode && (
                              <span className="font-mono text-[11px] opacity-80">({notice.lotCode})</span>
                            )}
                          </div>
                          <p className="text-[11px] leading-relaxed">{notice.message}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => dismissAdminLotNotice(notice.id)}
                          className="text-gray-400 hover:text-gray-700 shrink-0 p-1 cursor-pointer"
                          title="Đóng thông báo"
                        >
                          <XCircle className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* LOTS GRID */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5" id="farmer-lots-grid">
                {visibleFarmerLots.map((lot) => {
                  const lotStatus = String(lot.status || '').trim().toUpperCase();
                  return (
                  <div
                    key={lot.id}
                    className="bg-white rounded-3xl border border-[#EAECE8] shadow-2xs overflow-hidden flex flex-col justify-between hover:shadow-md transition"
                  >
                    <div>
                      <div className="relative h-44 w-full bg-gray-100">
                        <img
                          src={lot.imageUrl || 'https://images.unsplash.com/photo-1540420773420-3366772f4999?w=600'}
                          alt={lot.productName}
                          className="w-full h-full object-cover"
                          loading="lazy"
                        />
                        <div className="absolute top-3 left-3 bg-[#10542C]/90 backdrop-blur-xs text-white text-[11px] font-mono font-bold px-2.5 py-1 rounded-lg">
                          {lot.lotCode}
                        </div>
                        <div className="absolute top-3 right-3 bg-white/90 backdrop-blur-xs text-[#10542C] text-[11px] font-bold px-2 py-0.5 rounded-md flex items-center gap-1 shadow-2xs">
                          <Thermometer className="w-3.5 h-3.5 text-blue-600" />
                          <span>{(lot.minTemp ?? lot.reqTempMin ?? 2.0)}°C - {(lot.maxTemp ?? lot.reqTempMax ?? 6.0)}°C</span>
                        </div>
                      </div>

                      <div className="p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded-md">
                            PUC: {lot.pucCode}
                          </span>
                          {/* Badge trạng thái đồng bộ với Admin */}
                          {(!lotStatus || lotStatus === 'PENDING_APPROVAL') && (
                            <span className="text-[10px] bg-amber-50 text-amber-800 font-bold px-2.5 py-0.5 rounded-full border border-amber-300 flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                              Chờ Admin duyệt & bổ sung
                            </span>
                          )}
                          {lotStatus === 'OPEN' && (
                            <span className="text-[10px] bg-emerald-50 text-emerald-700 font-bold px-2.5 py-0.5 rounded-full border border-emerald-200 flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              Đang mở bán sỉ
                            </span>
                          )}
                          {lotStatus === 'REJECTED' && (
                            <span className="text-[10px] bg-red-50 text-red-700 font-bold px-2.5 py-0.5 rounded-full border border-red-200 flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                              Bị từ chối
                            </span>
                          )}
                          {lotStatus === 'SUSPENDED' && (
                            <span className="text-[10px] bg-rose-50 text-rose-700 font-bold px-2.5 py-0.5 rounded-full border border-rose-200 flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                              Tạm khóa
                            </span>
                          )}
                          {lotStatus === 'SOLD_OUT' && (
                            <span className="text-[10px] bg-gray-100 text-gray-700 font-bold px-2.5 py-0.5 rounded-full border border-gray-200 flex items-center gap-1">
                              Đã bán hết
                            </span>
                          )}
                        </div>

                        <h4 className="font-heading font-bold text-sm text-gray-900 mt-1 line-clamp-1">
                          {lot.productName}
                        </h4>

                        {/* Thông tin phản hồi / Ghi chú thẩm định từ Admin */}
                        {(!lotStatus || lotStatus === 'PENDING_APPROVAL') && (
                          <div className="p-2.5 bg-amber-50/90 border border-amber-200 rounded-xl text-[11px] space-y-0.5 text-amber-900">
                            <div className="flex items-center gap-1.5 font-bold">
                              <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                              <span>Đang chờ Admin duyệt & bổ sung thông số:</span>
                            </div>
                            <p className="text-amber-800 text-[10px] leading-relaxed">
                              {lot.auditNote || 'Hồ sơ lô hàng đang được rà soát và bổ sung thông số bảo quản trước khi mở bán chính thức.'}
                            </p>
                          </div>
                        )}
                        {lotStatus === 'REJECTED' && (
                          <div className="p-2.5 bg-red-50 border border-red-200 rounded-xl text-[11px] space-y-0.5 text-red-900">
                            <div className="flex items-center gap-1.5 font-bold">
                              <AlertCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                              <span>Lý do từ chối phê duyệt:</span>
                            </div>
                            <p className="text-red-700 text-[10px] leading-relaxed">
                              {lot.rejectionReason || lot.auditNote || 'Chưa đạt chuẩn kiểm nghiệm hoặc thông tin vùng trồng chưa hợp lệ.'}
                            </p>
                          </div>
                        )}
                        {lotStatus === 'SUSPENDED' && (
                          <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-[11px] space-y-0.5 text-rose-900">
                            <div className="flex items-center gap-1.5 font-bold">
                              <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                              <span>Lô hàng đang tạm khóa:</span>
                            </div>
                            <p className="text-rose-700 text-[10px] leading-relaxed">
                              {lot.rejectionReason || lot.auditNote || 'Đang tạm dừng giao dịch để kiểm tra chất lượng chuỗi lạnh.'}
                            </p>
                          </div>
                        )}
                        {lotStatus === 'OPEN' && lot.auditNote && (
                          <div className="p-2 bg-emerald-50/70 border border-emerald-200 rounded-xl text-emerald-800 text-[10px] flex items-center gap-1.5">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                            <span><strong className="font-bold">Đã thẩm định:</strong> {lot.auditNote}</span>
                          </div>
                        )}

                        {/* Harvest & Expiry Dates */}
                        <div className="grid grid-cols-2 gap-2 text-[11px] bg-gray-50 p-2.5 rounded-xl text-gray-600">
                          <div>
                            <span className="text-gray-500">Thu hoạch:</span>
                            <p className="font-bold text-gray-800">{formatDateVi(lot.harvestDate)}</p>
                          </div>
                          <div>
                            <span className="text-gray-500">Hạn bảo quản:</span>
                            <p className="font-bold text-gray-800">{formatDateVi(lot.expiryDate)}</p>
                          </div>
                        </div>

                        {/* Quantity */}
                        <div className="space-y-1 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="text-gray-600 font-medium">Sản lượng dự kiến thu hoạch (Ước tính):</span>
                            <span className="font-bold text-gray-800">
                              {(lot.totalQuantity ?? lot.totalWeightKg ?? 0).toLocaleString()} {lot.unit || 'kg'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-gray-600 font-medium">Sản lượng còn lại:</span>
                            <span className="font-bold text-[#10542C]">
                              {(lot.remainingQuantity ?? lot.availableWeightKg ?? 0).toLocaleString()} {lot.unit || 'kg'}
                            </span>
                          </div>
                        </div>

                        {/* Hub */}
                        <p className="text-[11px] text-gray-600 truncate">
                          📍 {lot.hubLocation || 'Trạm Lạnh Cross-docking Đức Trọng, Lâm Đồng'}
                        </p>

                        {/* Tier Pricing Matrix */}
                        <div className="space-y-1.5 pt-2 border-t border-gray-100">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-[11px] font-bold text-gray-700">Đơn giá sỉ khởi điểm:</span>
                            <span className="font-bold text-[#10542C]">
                              {formatVnd(Number(lot.basePricePerKg ?? (lot.tierPricing && lot.tierPricing[0] ? (lot.tierPricing[0].pricePerKg ?? (lot.tierPricing[0] as any).price) : 0)))} / kg
                            </span>
                          </div>
                          <p className="text-[11px] font-bold text-gray-700">Bảng giá sỉ phân tầng (Tier Pricing):</p>
                          <div className="space-y-1">
                            {(() => {
                              let tiers = lot.tierPricing;
                              if (!tiers || !Array.isArray(tiers) || tiers.length === 0) {
                                if (lot.tierPricingJson) {
                                  try {
                                    tiers = JSON.parse(lot.tierPricingJson);
                                  } catch {}
                                }
                              }
                              return (tiers || []).map((tp: any, idx: number) => (
                                <div
                                  key={idx}
                                  className="flex items-center justify-between text-[11px] bg-emerald-50/50 px-2 py-1 rounded-lg text-emerald-950 font-medium"
                                >
                                  <span>Mua từ {Number(tp.minKg || 0).toLocaleString()} kg:</span>
                                  <strong className="text-[#10542C] font-bold">
                                    {formatVnd(Number(tp.pricePerKg ?? tp.price ?? 0))}/kg
                                  </strong>
                                </div>
                              ));
                            })()}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="p-4 pt-0 space-y-2">
                      <button type="button"
                        onClick={() => handleEditLot(lot)}
                        className="w-full py-2 bg-white hover:bg-emerald-50 text-emerald-800 font-bold text-xs rounded-xl border border-emerald-300 transition cursor-pointer flex items-center justify-center gap-1.5 shadow-2xs hover:border-emerald-500"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Chỉnh Sửa Thông Tin Lô</span>
                      </button>
                      {lotStatus !== 'REJECTED' && lotStatus !== 'SUSPENDED' && (
                        <button
                          type="button"
                          onClick={() => handleOpenRemainingModal(lot)}
                          className="w-full py-2 bg-sky-50 hover:bg-sky-100 text-sky-900 font-bold text-xs rounded-xl border border-sky-300 transition cursor-pointer flex items-center justify-center gap-1.5 shadow-2xs"
                        >
                          <Scale className="w-3.5 h-3.5 text-sky-700" />
                          <span>Điều Chỉnh Sản Lượng Còn Lại</span>
                        </button>
                      )}
                      {(!lotStatus || lotStatus === 'PENDING_APPROVAL') && (
                        <button
                          type="button"
                          onClick={() => {
                            alert(
                              `Lô nông sản ${lot.lotCode} đang được Quản trị viên xét duyệt và bổ sung thông số kỹ thuật (dải nhiệt độ, chuẩn VietGAP/GlobalGAP, buồng lưu trữ). Vui lòng đợi thông báo từ Quản trị viên!`
                            );
                          }}
                          className="w-full py-2 bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold text-xs rounded-xl border border-amber-300 transition cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          <Clock className="w-3.5 h-3.5 text-amber-600" />
                          <span>Chờ Quản Trị Viên Xét Duyệt</span>
                        </button>
                      )}
                      {lotStatus === 'OPEN' && (
                        <button
                          type="button"
                          onClick={() => {
                            alert(`Lô nông sản ${lot.lotCode} đã được đồng bộ công khai lên danh sách chào sỉ B2B toàn quốc.`);
                          }}
                          className="w-full py-2 bg-emerald-50 hover:bg-emerald-100 text-[#10542C] font-bold text-xs rounded-xl border border-emerald-200 transition cursor-pointer"
                        >
                          ✓ Đang Mở Bán Sỉ Trên Sàn
                        </button>
                      )}
                      {lotStatus === 'REJECTED' && (
                        <button
                          type="button"
                          onClick={() => {
                            alert(`Lô nông sản ${lot.lotCode} bị từ chối mở bán. Lý do: ${lot.rejectionReason || lot.auditNote || 'Chưa đạt chuẩn kiểm nghiệm'}`);
                          }}
                          className="w-full py-2 bg-red-50 hover:bg-red-100 text-red-700 font-bold text-xs rounded-xl border border-red-200 transition cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          <XCircle className="w-3.5 h-3.5 text-red-600" />
                          <span>Lô Bị Từ Chối Mở Bán</span>
                        </button>
                      )}
                      {lotStatus === 'SUSPENDED' && (
                        <button
                          type="button"
                          onClick={() => {
                            alert(`Lô nông sản ${lot.lotCode} đang tạm khóa giao dịch. Lý do: ${lot.rejectionReason || lot.auditNote || 'Kiểm tra dư lượng BVTV'}`);
                          }}
                          className="w-full py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs rounded-xl border border-rose-200 transition cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                          <span>Lô Hàng Đang Tạm Khóa</span>
                        </button>
                      )}
                      {lot.status === 'SOLD_OUT' && (
                        <button
                          type="button"
                          disabled
                          className="w-full py-2 bg-gray-100 text-gray-500 font-bold text-xs rounded-xl border border-gray-200 cursor-not-allowed"
                        >
                          Đã Bán Hết Sản Lượng
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
              </div>
              <Pagination currentPage={farmerLotsPage} totalPages={farmerLotsTotalPages} totalItems={lots.length} pageSize={FARMER_LOTS_PAGE_SIZE} onPageChange={setFarmerLotsPage} scrollTargetId="farmer-lots-grid" />
            </div>
          )}

          {/* TAB QUẢN LÝ ĐƠN HÀNG B2B & ESCROW */}
          {activeTab === 'orders' && (
            <FarmerOrderManagementView
              onNavigateToPostSale={(contractId) => {
                setSelectedPostSaleContractId(contractId);
                setActiveTab('orders');
              }}
              formatVnd={formatVnd}
            />
          )}

          {/* TAB 3: RFQ NEGOTIATION & B2B CONTRACTS */}
          {activeTab === 'rfq' && (
            <div className="space-y-5">
              {/* SUBTABS */}
              <div className="flex items-center gap-2 border-b border-[#EAECE8] pb-3">
                <button type="button"
                  onClick={() => setRfqSubTab('inbox')}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
                    rfqSubTab === 'inbox'
                      ? 'bg-[#10542C] text-white shadow-xs'
                      : 'bg-white text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Hộp Thư Báo Giá RFQ ({rfqs.length})</span>
                </button>
                <button type="button"
                  onClick={() => setRfqSubTab('contracts')}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
                    rfqSubTab === 'contracts'
                      ? 'bg-[#10542C] text-white shadow-xs'
                      : 'bg-white text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  <FileText className="w-4 h-4" />
                  <span>Hợp Đồng B2B Đã Ký ({contracts.length})</span>
                </button>
              </div>

              {/* SUBTAB 1: RFQ INBOX */}
              {rfqSubTab === 'inbox' && (() => {
                const waitingFarmerCount = rfqs.filter((r) => isRfqWaitingForFarmer(r.status) && !isRfqExpiredAt(r.expiresAt, r.createdAt, r.status)).length;
                const waitingBuyerCount = rfqs.filter((r) => r.status === 'WAITING_BUYER').length;
                const acceptedCount = rfqs.filter((r) => r.status === 'ACCEPTED').length;
                const rejectedCount = rfqs.filter((r) => r.status === 'REJECTED' || isRfqExpiredAt(r.expiresAt, r.createdAt, r.status)).length;

                const filteredRfqs = rfqs.filter((r) => {
                  if (rfqFilterStatus === 'ALL') return true;
                  if (rfqFilterStatus === 'WAITING_FARMER') return isRfqWaitingForFarmer(r.status) && !isRfqExpiredAt(r.expiresAt, r.createdAt, r.status);
                  if (rfqFilterStatus === 'WAITING_BUYER') return r.status === 'WAITING_BUYER';
                  if (rfqFilterStatus === 'ACCEPTED') return r.status === 'ACCEPTED';
                  if (rfqFilterStatus === 'REJECTED') return r.status === 'REJECTED' || isRfqExpiredAt(r.expiresAt, r.createdAt, r.status);
                  return true;
                });

                return (
                  <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-emerald-100 shadow-2xs">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <h3 className="font-heading font-black text-sm text-[#10542C]">Hộp Thư Đàm Phán Báo Giá Sỉ (RFQ)</h3>
                          <span className="flex items-center gap-1 text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                            Trực Tuyến Thời Gian Thực
                          </span>
                        </div>
                        <p className="text-xs text-gray-600">
                          Hệ thống tự động đồng bộ đề xuất giá sỉ từ các thương lái, siêu thị và chuỗi bán lẻ toàn quốc
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        {syncNotice && (
                          <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg animate-fade-in">
                            {syncNotice}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={handleSyncRfqs}
                          disabled={isSyncingRfqs}
                          className="px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-[#10542C] border border-emerald-200 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${isSyncingRfqs ? 'animate-spin text-emerald-600' : ''}`} />
                          <span>{isSyncingRfqs ? 'Đang Đồng Bộ...' : 'Đồng Bộ Thời Gian Thực'}</span>
                        </button>
                      </div>
                    </div>

                    {/* BỘ LỌC TRẠNG THÁI RFQ */}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setRfqFilterStatus('ALL')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                          rfqFilterStatus === 'ALL'
                            ? 'bg-[#10542C] text-white shadow-2xs'
                            : 'bg-white hover:bg-gray-100 text-gray-700 border border-gray-200'
                        }`}
                      >
                        Tất cả ({rfqs.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setRfqFilterStatus('WAITING_FARMER')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                          rfqFilterStatus === 'WAITING_FARMER'
                            ? 'bg-amber-600 text-white shadow-2xs'
                            : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200'
                        }`}
                      >
                        <span className="w-2 h-2 rounded-full bg-amber-500" />
                        Cần phản hồi ({waitingFarmerCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => setRfqFilterStatus('WAITING_BUYER')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                          rfqFilterStatus === 'WAITING_BUYER'
                            ? 'bg-sky-600 text-white shadow-2xs'
                            : 'bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200'
                        }`}
                      >
                        Chờ thương lái ({waitingBuyerCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => setRfqFilterStatus('ACCEPTED')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                          rfqFilterStatus === 'ACCEPTED'
                            ? 'bg-emerald-700 text-white shadow-2xs'
                            : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200'
                        }`}
                      >
                        Đã chốt HĐ ({acceptedCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => setRfqFilterStatus('REJECTED')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                          rfqFilterStatus === 'REJECTED'
                            ? 'bg-gray-700 text-white shadow-2xs'
                            : 'bg-gray-100 hover:bg-gray-200 text-gray-600 border border-gray-200'
                        }`}
                      >
                        Đã từ chối ({rejectedCount})
                      </button>
                    </div>

                    {filteredRfqs.length === 0 ? (
                      <div className="bg-white p-8 sm:p-12 rounded-3xl border border-[#EAECE8] text-center space-y-4 shadow-2xs">
                        <div className="w-16 h-16 bg-emerald-50 text-emerald-700 rounded-3xl mx-auto flex items-center justify-center border border-emerald-100 shadow-2xs">
                          <MessageSquare className="w-8 h-8 text-[#10542C]" />
                        </div>
                        <div className="max-w-md mx-auto space-y-1">
                          <h4 className="font-heading font-black text-base text-gray-900">
                            Chưa có đề xuất đàm phán giá sỉ nào trong mục này
                          </h4>
                          <p className="text-xs text-gray-600 leading-relaxed">
                            Nhà vườn hiện tại: <strong>{sanitizeVietnamese(profile?.farmName || currentUser?.companyName || currentUser?.fullName || 'HTX Nông Nghiệp Đà Lạt GAP')}</strong>
                          </p>
                        </div>
                      </div>
                    ) : (() => {
                      const totalRfqPages = Math.max(1, Math.ceil(filteredRfqs.length / FARMER_B2B_PAGE_SIZE));
                      const safeRfqPage = Math.min(farmerRfqsPage, totalRfqPages);
                      const pagedRfqs = filteredRfqs.slice(
                        (safeRfqPage - 1) * FARMER_B2B_PAGE_SIZE,
                        safeRfqPage * FARMER_B2B_PAGE_SIZE
                      );
                      return (
                      <>
                      <div id="farmer-rfqs-list" className="grid grid-cols-1 gap-4">
                        {pagedRfqs.map((rfq) => (
                          <div
                            key={`farmer-rfq-${rfq.rfqCode || "rfq"}-${rfq.id}`}
                            className="bg-white p-5 rounded-3xl border border-[#EAECE8] shadow-2xs hover:border-emerald-200 transition space-y-4"
                          >
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-100 pb-3">
                              <div className="flex items-center gap-2.5">
                                <span className="font-mono text-xs font-bold bg-[#10542C] text-white px-2.5 py-1 rounded-lg">
                                  {rfq.rfqCode}
                                </span>
                                <div>
                                  <h4 className="font-heading font-bold text-sm text-gray-900">
                                    {rfq.buyerCompany || rfq.buyerName || 'Đơn vị mua sỉ'}
                                  </h4>
                                  <p className="text-[11px] text-gray-600 flex items-center gap-1.5 flex-wrap">
                                    <span>Người liên hệ: <strong>{rfq.buyerName}</strong> · SĐT:</span>
                                    {rfq.depositStatus === 'PAID' || rfq.depositStatus === 'DEPOSITED' || rfq.depositStatus === 'DEPOSIT_PAID' ? (
                                      <strong className="font-mono text-gray-900">{rfq.buyerPhone}</strong>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-200" title="Bảo mật giao dịch: Số điện thoại chỉ hiển thị sau khi đối tác thanh toán cọc bảo chứng Escrow">
                                        <Lock className="w-3 h-3 text-amber-600" />
                                        <span>•••••••••• (Hiện sau khi cọc)</span>
                                      </span>
                                    )}
                                  </p>
                                </div>
                              </div>
                              <span className={`text-xs font-bold px-3 py-1 rounded-xl self-start sm:self-auto ${getRfqStatusMeta(isRfqExpiredAt(rfq.expiresAt, rfq.createdAt, rfq.status) ? 'EXPIRED' : rfq.status, 'FARMER').className}`}>
                                {getRfqStatusMeta(isRfqExpiredAt(rfq.expiresAt, rfq.createdAt, rfq.status) ? 'EXPIRED' : rfq.status, 'FARMER').label}
                              </span>
                            </div>

                            {/* Details grid */}
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-gray-50/70 p-3.5 rounded-2xl text-xs">
                              <div>
                                <span className="text-gray-500">Lô nông sản:</span>
                                <p className="font-bold text-gray-900">{rfq.productName}</p>
                                <p className="font-mono text-[11px] text-[#10542C] font-semibold mt-0.5">
                                  {rfq.harvestLotCode || 'Lô vụ mùa'}
                                </p>
                              </div>
                              <div>
                                <span className="text-gray-500">Khối lượng đề xuất:</span>
                                <p className="font-bold text-emerald-800 text-sm">
                                  {(rfq.requestedQuantity || 0).toLocaleString()} kg
                                </p>
                              </div>
                              <div>
                                <span className="text-gray-500">Mức giá đề xuất:</span>
                                <p className="font-bold text-[#10542C] text-sm">
                                  {formatVnd(rfq.targetPrice || 0)} / kg
                                </p>
                                <p className="text-[10px] text-gray-500">
                                  Tổng: {formatVnd((rfq.requestedQuantity || 0) * (rfq.targetPrice || 0))}
                                </p>
                              </div>
                              <div>
                                <span className="text-gray-500">Giao nhận & Điểm hẹn:</span>
                                <p className="font-bold text-gray-900 truncate" title={rfq.hubLocation || 'Thỏa thuận theo hợp đồng'}>
                                  {rfq.hubLocation || 'Kho trung chuyển'}
                                </p>
                                <p className="text-[10px] text-gray-500">Hạn nhận: {rfq.deliveryDate || 'Theo hợp đồng'}</p>
                                <div className="mt-1 flex items-center gap-1 text-[11px] text-[#10542C] font-semibold">
                                  <Truck className="w-3.5 h-3.5 shrink-0 text-emerald-700" />
                                  <span className="truncate" title={getShippingMethodLabel(rfq.shippingOption).title}>
                                    {getShippingMethodLabel(rfq.shippingOption).title}
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* THỜI GIAN HÌNH THÀNH ĐÀM PHÁN THỜI GIAN THỰC & TIẾN ĐỘ */}
                            {(() => {
                              const rfqTime = formatRealtimeTimestamp(rfq.createdAt, realtimeTime);
                              return (
                                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-gray-100 text-xs text-gray-500">
                                  <div className="flex items-center gap-2">
                                    <Clock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                                    <span>
                                      Thời gian nhận đề xuất:{' '}
                                      <strong className="text-gray-900 font-mono">
                                        {rfqTime.full}
                                      </strong>{' '}
                                      {rfqTime.isRecent ? (
                                        <span className="inline-flex items-center gap-1 bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded-full text-[10px] animate-pulse">
                                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                                          {rfqTime.relative}
                                        </span>
                                      ) : (
                                        <span className="text-emerald-700 font-semibold">
                                          ({rfqTime.relative})
                                        </span>
                                      )}
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200">
                                    <Calendar className="w-3 h-3 text-amber-600" />
                                    <RfqCountdown expiresAt={rfq.expiresAt} createdAt={rfq.createdAt} />
                                  </div>
                                </div>
                              );
                            })()}

                            {/* Counter offer info if any */}
                            {rfq.counterPrice && (
                              <div className="p-3 bg-amber-50 rounded-xl text-xs text-amber-900 border border-amber-200">
                                <strong>Đề xuất thương lượng lại:</strong> {formatVnd(rfq.counterPrice)}/kg cho {(rfq.counterQuantity || 0).toLocaleString()} kg.
                              </div>
                            )}

                            {rfq.contractCode && (() => {
                              const linkedContract = contracts.find(
                                (ct) =>
                                  (rfq.contractId && Number(ct.id) === Number(rfq.contractId)) ||
                                  (ct.contractCode && ct.contractCode.trim().toUpperCase() === rfq.contractCode!.trim().toUpperCase())
                              );
                              const depStatus = String(linkedContract?.depositStatus || '').toUpperCase();
                              const fulStatus = String(linkedContract?.fulfillmentStatus || linkedContract?.status || '').toUpperCase();
                              const isDepositPaid =
                                depStatus === 'DEPOSIT_PAID' ||
                                [
                                  'DEPOSIT_PAID',
                                  'HARVESTING',
                                  'HARVESTED',
                                  'PACKAGING_APPROVED',
                                  'PICKUP_DISPATCHED',
                                  'IN_TRANSIT_HUB',
                                  'AT_HUB_QC',
                                  'QC_PASSED',
                                  'OUTBOUND_DISPATCHED',
                                  'IN_TRANSIT',
                                  'DELIVERED',
                                  'SETTLED',
                                  'COMPLETED',
                                ].includes(fulStatus);
                              const isCompleted = fulStatus === 'COMPLETED' || fulStatus === 'SETTLED';

                              let statusDesc = 'Chờ đối tác đặt cọc 30% bảo chứng.';
                              if (isCompleted) {
                                statusDesc = 'Hợp đồng đã giao nhận & quyết toán hoàn tất.';
                              } else if (isDepositPaid) {
                                statusDesc = linkedContract?.fulfillmentStatusName
                                  ? `Đã nhận cọc 30% · ${linkedContract.fulfillmentStatusName}`
                                  : 'Đã nhận cọc 30% bảo chứng · Sẵn sàng thu hoạch & thực hiện hợp đồng.';
                              }

                              return (
                                <div
                                  className={`p-3 rounded-xl text-xs border flex items-center justify-between gap-2 flex-wrap ${
                                    isDepositPaid
                                      ? 'bg-emerald-50 text-emerald-950 border-emerald-300'
                                      : 'bg-amber-50/80 text-amber-950 border-amber-200'
                                  }`}
                                >
                                  <div>
                                    <strong>Hợp đồng {rfq.contractCode}:</strong> {statusDesc}
                                  </div>
                                  {isDepositPaid && (
                                    <button
                                      type="button"
                                      onClick={() => setActiveTab('orders')}
                                      className="px-3 py-1 bg-[#10542C] hover:bg-[#0C3E20] text-white font-bold rounded-lg text-[11px] cursor-pointer transition-colors"
                                    >
                                      Thực hiện hợp đồng →
                                    </button>
                                  )}
                                </div>
                              );
                            })()}

                            <div className="border-t border-gray-100 pt-3">
                              <button
                                type="button"
                                onClick={() => void handleToggleRfqHistory(rfq.id)}
                                className="text-xs font-bold text-sky-700 hover:text-sky-900 cursor-pointer"
                              >
                                {expandedRfqHistory === rfq.id ? 'Ẩn lịch sử đàm phán' : 'Xem lịch sử phiên bản giá'}
                              </button>
                              {expandedRfqHistory === rfq.id && (
                                <div className="mt-3">
                                  <RfqHistoryTimeline events={rfqHistories[rfq.id] || []} />
                                </div>
                              )}
                            </div>

                            {/* Actions */}
                            <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100 flex-wrap">
                              <button
                                type="button"
                                onClick={() => setViewingFarmerRfqModal(rfq)}
                                className="px-3.5 py-2 border border-emerald-300 text-[#10542C] hover:bg-emerald-50 text-xs font-bold rounded-xl transition flex items-center gap-1.5 cursor-pointer shadow-2xs"
                              >
                                <Eye className="w-4 h-4 text-emerald-700" />
                                <span>Xem Chi Tiết</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  markChatAsRead(rfq.rfqCode);
                                  setActiveChatRfq(rfq);
                                }}
                                className="relative px-3.5 py-2 border border-sky-300 text-sky-800 hover:bg-sky-50 text-xs font-bold rounded-xl transition flex items-center gap-1.5 cursor-pointer shadow-2xs"
                                title="Nhắn tin đàm phán realtime với đối tác"
                              >
                                <MessageSquare className="w-4 h-4 text-sky-600" />
                                <span>Nhắn Tin</span>
                                {(unreadChatCounts[rfq.rfqCode] || 0) > 0 && (
                                  <span className="absolute -top-2 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center shadow-sm ring-2 ring-white">
                                    {unreadChatCounts[rfq.rfqCode] > 99 ? '99+' : unreadChatCounts[rfq.rfqCode]}
                                  </span>
                                )}
                              </button>

                              {isRfqWaitingForFarmer(rfq.status) && !isRfqExpiredAt(rfq.expiresAt, rfq.createdAt, rfq.status) && (
                                <>
                                  <button type="button"
                                    onClick={() => setRejectModalRfq(rfq)}
                                    className="px-3.5 py-2 border border-red-200 text-red-600 hover:bg-red-50 text-xs font-bold rounded-xl transition cursor-pointer"
                                  >
                                    Từ Chối
                                  </button>
                                  <button type="button"
                                    onClick={() => {
                                      setCounterModalRfq(rfq);
                                      setCounterPrice(rfq.targetPrice);
                                      setCounterQty(rfq.requestedQuantity);
                                    }}
                                    className="px-4 py-2 border border-[#10542C] text-[#10542C] hover:bg-emerald-50 text-xs font-bold rounded-xl transition cursor-pointer"
                                  >
                                    Thương Lượng Lại
                                  </button>
                                  <button type="button"
                                    onClick={() => handleAcceptRfq(rfq.id)}
                                    className="px-5 py-2 bg-[#10542C] hover:bg-emerald-800 text-white text-xs font-bold rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <CheckCircle2 className="w-4 h-4" />
                                    <span>Chấp Thuận & Ký HĐ</span>
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                      <Pagination
                        currentPage={safeRfqPage}
                        totalPages={totalRfqPages}
                        totalItems={filteredRfqs.length}
                        pageSize={FARMER_B2B_PAGE_SIZE}
                        onPageChange={setFarmerRfqsPage}
                        scrollTargetId="farmer-rfqs-list"
                        itemLabel="yêu cầu báo giá"
                      />
                      </>
                      );
                    })()}
                  </div>
                );
              })()}

              {/* SUBTAB 2: B2B CONTRACTS */}
              {rfqSubTab === 'contracts' && (() => {
                const totalContractPages = Math.max(1, Math.ceil(contracts.length / FARMER_B2B_PAGE_SIZE));
                const safeContractPage = Math.min(farmerContractsPage, totalContractPages);
                const pagedContracts = contracts.slice(
                  (safeContractPage - 1) * FARMER_B2B_PAGE_SIZE,
                  safeContractPage * FARMER_B2B_PAGE_SIZE
                );
                return (
                <div id="farmer-contracts-list" className="space-y-4">
                  <div className="grid grid-cols-1 gap-4">
                    {pagedContracts.map((c) => (
                      <div
                        key={`${c.contractCode || "contract"}-${c.id}`}
                        className="bg-white p-5 rounded-3xl border border-[#EAECE8] shadow-2xs space-y-4"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-100 pb-3">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold bg-[#10542C] text-white px-2.5 py-1 rounded-lg">
                              {c.contractCode}
                            </span>
                            <span className="font-bold text-sm text-gray-800">{c.productName}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs bg-emerald-100 text-emerald-800 font-bold px-2.5 py-1 rounded-lg flex items-center gap-1">
                              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                              Đã Nhận Cọc 30% ({formatVnd(c.depositAmount)})
                            </span>
                            <span className="text-xs bg-blue-100 text-blue-800 font-bold px-2.5 py-1 rounded-lg">
                              {c.fulfillmentStatus}
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-gray-50/70 p-3.5 rounded-2xl">
                          <div>
                            <span className="text-gray-500">Thương lái mua:</span>
                            <p className="font-bold text-gray-900">{c.buyerName}</p>
                          </div>
                          <div>
                            <span className="text-gray-500">Sản lượng hợp đồng:</span>
                            <p className="font-bold text-gray-900">{c.quantity.toLocaleString()} kg</p>
                          </div>
                          <div>
                            <span className="text-gray-500">Đơn giá chốt:</span>
                            <p className="font-bold text-[#10542C]">{formatVnd(c.unitPrice)}/kg</p>
                          </div>
                          <div>
                            <span className="text-gray-500">Tổng giá trị hợp đồng:</span>
                            <p className="font-bold text-emerald-800">{formatVnd(c.totalAmount)}</p>
                          </div>
                        </div>

                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-3 border-t border-gray-100 text-xs">
                          <div className="text-gray-600 space-y-1">
                            <div className="flex items-center gap-1.5">
                              <Truck className="w-3.5 h-3.5 text-[#10542C]" />
                              <span>Trạm trung chuyển: <strong className="text-gray-800">{c.hubName || 'Trạm Cross-docking Đức Trọng'}</strong></span>
                            </div>
                            <div className="flex items-center gap-2 text-[11px] text-gray-500">
                              <span>Hẹn giao: <strong className="text-[#10542C]">{c.hubDeliveryDate}</strong></span>
                              <span>•</span>
                              <span>Khung giờ: <strong>{c.deliveryTimeSlot || '06:00 - 09:00 (Sáng sớm)'}</strong></span>
                              {c.truckType && (
                                <>
                                  <span>•</span>
                                  <span>Xe: {c.truckType}</span>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setViewingContractModal({
                                  id: c.id,
                                  contractCode: c.contractCode,
                                  rfqCode: c.rfqCode,
                                  lotCode: c.lotCode,
                                  productName: c.productName,
                                  buyerName: c.buyerName || 'Trần Thị Thương',
                                  buyerCompany: (c as any).buyerCompany || c.buyerName || 'Công Ty TNHH Thu Mua Sỉ Nông Sản Sài Gòn',
                                  buyerRepresentative: c.buyerName || 'Trần Thị Thương',
                                  buyerPhone: c.buyerPhone || '0987.654.321',
                                  buyerAddress: (c as any).buyerAddress || (c as any).deliveryAddress || c.hubName || '',
                                  farmerName: (c as any).farmerName || profile?.fullName || profile?.farmName || 'HTX Nông Nghiệp Đà Lạt GAP',
                                  farmerCompany: (c as any).farmerCompany || profile?.farmName || profileForm.farmName || 'HTX Nông Nghiệp Đà Lạt GAP',
                                  farmerRepresentative: (c as any).farmerName || profile?.fullName || profile?.farmName || '',
                                  farmerPhone: (c as any).farmerPhone || profile?.phone || profileForm.contactPhone || '0912.345.678',
                                  farmerPuc: (c as any).pucCode || profile?.pucCode || profileForm.pucCode || 'VN-LDO-PUC-0849',
                                  farmerAddress: (c as any).farmerAddress || profile?.location || profileForm.farmAddress || '',
                                  quantityKg: c.quantity,
                                  unitPrice: c.unitPrice,
                                  totalAmount: c.totalAmount,
                                  goodsAmount: (c.quantity || 0) * (c.unitPrice || 0),
                                  shippingOption: (c as any).shippingOption || (c as any).shipping_option || 'CROSS_DOCKING_HUB',
                                  shippingFee: (c as any).shippingFee,
                                  depositAmount: c.depositAmount,
                                  remainingAmount: c.totalAmount - c.depositAmount,
                                  depositStatus: c.depositStatus,
                                  fulfillmentStatusName: c.fulfillmentStatus,
                                  deliveryAddress: (c as any).buyerAddress || (c as any).deliveryAddress || c.hubName || 'Kho Tổng Hợp Chuỗi Lạnh Thủ Đức, TP.HCM',
                                  deliveryTimeSlot: c.hubDeliveryDate,
                                  createdAt: c.createdAt,
                                })
                              }
                              className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#10542C] font-bold flex items-center gap-1.5 text-xs transition border border-emerald-200 cursor-pointer shadow-2xs"
                            >
                              <FileText className="w-3.5 h-3.5 text-[#10542C]" />
                              <span>Xem Hợp Đồng B2B</span>
                            </button>

                            {!['CANCELLED', 'SETTLED', 'COMPLETED'].includes(String(c.status || '').toUpperCase()) && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCancelModalContract(c);
                                  setCancelReason('');
                                }}
                                className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold flex items-center gap-1.5 text-xs transition border border-rose-200 cursor-pointer"
                              >
                                <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                                <span>Yêu cầu hủy hợp đồng</span>
                              </button>
                            )}

                            {(c.status === 'IN_TRANSIT' || c.fulfillmentStatus === 'IN_TRANSIT') && (
                              <button
                                type="button"
                                onClick={() => setLiveTrackingContract(c)}
                                className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold flex items-center gap-1.5 text-xs transition cursor-pointer shadow-2xs"
                              >
                                <MapPin className="w-3.5 h-3.5" />
                                <span>Xem Đường Đi GPS</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleOpenScheduleModal(c)}
                              className="px-3 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold flex items-center gap-1.5 text-xs transition cursor-pointer"
                            >
                              <Calendar className="w-3.5 h-3.5 text-[#10542C]" />
                              <span>Lịch Giao Trạm</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                handleSelectContractQc(c.id);
                                setActiveTab('orders');
                              }}
                              className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#10542C] font-bold flex items-center gap-1 text-xs transition cursor-pointer"
                            >
                              <span>Biên Bản QC</span>
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>

                            <a
                              href={getContractPrintUrl(c.id)}
                              target="_blank"
                              rel="noreferrer"
                              className="px-3 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold flex items-center gap-1 text-xs transition cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>In HĐ B2B</span>
                            </a>

                            {c.fulfillmentStatus !== 'COMPLETED' && c.status !== 'SETTLED' && (
                              <span className="px-3 py-1.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 font-bold text-xs flex items-center gap-1">
                                <Clock className="w-3.5 h-3.5" />
                                {(c as any).remainingPaymentStatus === 'PAID'
                                  ? 'Chờ Sàn giải ngân về STK'
                                  : 'Đang theo dõi giao nhận'}
                              </span>
                            )}
                            {(c.fulfillmentStatus === 'COMPLETED' || c.status === 'SETTLED') && (
                              <>
                                <span className="px-3 py-1.5 rounded-xl bg-emerald-100 border border-emerald-300 text-emerald-900 font-bold text-xs flex items-center gap-1">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Đã giải ngân xong
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleOpenFarmerReview(c.id)}
                                  className="px-3.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold text-xs transition flex items-center gap-1"
                                >
                                  <Star className="w-3.5 h-3.5" /> Đánh giá Buyer
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                        {reviewContractId === c.id && c.fulfillmentStatus === 'COMPLETED' && (
                          <div className="p-4 rounded-2xl bg-amber-50/60 border border-amber-100 space-y-3">
                            <div className="flex items-center gap-2">
                              {[1, 2, 3, 4, 5].map((star) => (
                                <button key={star} type="button" onClick={() => setReviewStars(star)} className="p-1 hover:scale-110 transition-transform" aria-label={`Chọn ${star} sao`}>
                                  <Star className={`w-6 h-6 ${star <= reviewStars ? 'text-amber-400 fill-amber-400' : 'text-slate-300'}`} />
                                </button>
                              ))}
                              <span className="text-xs font-bold text-slate-500">{reviewStars}/5 sao</span>
                            </div>
                            <textarea value={reviewComment} onChange={(event) => setReviewComment(event.target.value)} maxLength={2000} rows={2} placeholder="Chia sẻ về phối hợp và thanh toán của Buyer..." className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-sm focus:outline-none focus:border-amber-400" />
                            <div className="flex items-center justify-between gap-3">
                              <span className="text-xs text-emerald-700">{reviewMessage}</span>
                              <button type="button" onClick={() => handleSubmitFarmerReview(c.id)} disabled={reviewLoading} className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs disabled:opacity-50">
                                {reviewLoading ? 'Đang lưu...' : 'Lưu đánh giá'}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  <Pagination
                    currentPage={safeContractPage}
                    totalPages={totalContractPages}
                    totalItems={contracts.length}
                    pageSize={FARMER_B2B_PAGE_SIZE}
                    onPageChange={setFarmerContractsPage}
                    scrollTargetId="farmer-contracts-list"
                    itemLabel="hợp đồng"
                  />
                </div>
                );
              })()}
            </div>
          )}

          {/* TAB 4: QC INSPECTIONS AT CROSS-DOCKING HUB (TỔNG QUAN TOÀN BỘ BIÊN BẢN) */}
          {activeTab === 'qc' && (
            <FarmerQcOverviewView
              contracts={contracts}
              initialSelectedId={selectedContractId}
              onNavigateToSettlement={() => setActiveTab('settlements')}
              formatVnd={formatVnd}
            />
          )}

          {/* TAB 5: VÍ TIỀN & QUYẾT TOÁN GIẢI NGÂN (SETTLEMENTS & ESCROW) */}
          {activeTab === 'settlements' && (
            <div className="space-y-6">
              {/* ========================================================================= */}
              {/* FINTECH COMMAND HEADER BANNER */}
              {/* ========================================================================= */}
              <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#0C3E20] via-[#10542C] to-[#082B16] text-white p-6 sm:p-7 shadow-sm border border-emerald-900/50">
                {/* Ambient Mesh Glow & Watermark */}
                <div
                  className="absolute -right-12 -bottom-16 w-80 h-80 bg-emerald-400/10 rounded-full blur-3xl pointer-events-none"
                  aria-hidden="true"
                />
                <div
                  className="absolute right-4 top-1/2 -translate-y-1/2 opacity-5 pointer-events-none hidden lg:block"
                  aria-hidden="true"
                >
                  <Wallet className="w-56 h-56 text-white" />
                </div>

                <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                  {/* Cột trái: Tiêu đề & Thông tin giao thức Escrow */}
                  <div className="space-y-2 max-w-2xl">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="bg-emerald-500/25 text-emerald-200 border border-emerald-400/40 text-[10px] sm:text-[11px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        Hệ Thống Thanh Toán & Bảo Chứng An Toàn
                      </span>
                      <span className="text-emerald-300 text-xs flex items-center gap-1 font-semibold">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                        Bảo Chứng 3 Bên Ngân Hàng
                      </span>
                    </div>

                    <h2 className="text-xl sm:text-2xl font-black font-heading text-white tracking-tight">
                      Ví Doanh Thu & Quyết Toán Hợp Đồng Nông Sản
                    </h2>

                    <p className="text-emerald-100/90 text-xs sm:text-sm leading-relaxed">
                      Bảo chứng tiền cọc 30% liên ngân hàng, tự động đối soát và chuyển khoản thẳng vào tài khoản ngân hàng nhà vườn sau khi nghiệm thu nông sản đạt chuẩn. Khấu trừ phí sàn 3% minh bạch và hỗ trợ xuất chứng từ thuế hợp pháp.
                    </p>

                    <div className="flex items-center gap-2.5 pt-2">
                      <button
                        type="button"
                        onClick={loadPortalData}
                        className="px-3.5 py-2 bg-white/10 hover:bg-white/20 border border-white/20 rounded-xl text-xs font-bold text-white transition flex items-center gap-1.5 cursor-pointer shadow-xs focus-visible:ring-2 focus-visible:ring-white/60 active:scale-[0.98]"
                      >
                        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Làm mới số dư ví</span>
                      </button>

                      <div className="text-[11px] text-emerald-200/80 font-mono flex items-center gap-1 pl-2 border-l border-white/20">
                        <span>Hệ thống: Trực Tuyến 24/7</span>
                      </div>
                    </div>
                  </div>

                  {/* Cột phải: Beneficiary Virtual Bank Card (Thẻ thụ hưởng định danh) */}
                  <div className="shrink-0 w-full lg:w-auto">
                    <div className="relative rounded-2xl bg-gradient-to-br from-white/15 via-white/10 to-white/5 backdrop-blur-md border border-white/25 p-4 sm:p-5 shadow-xl text-white max-w-sm ml-auto">
                      {/* Top row: Bank chip & Name */}
                      <div className="flex items-center justify-between gap-3 mb-3">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-6 rounded bg-gradient-to-tr from-amber-400 to-amber-200 border border-amber-300 shadow-inner flex items-center justify-center">
                            <div className="w-5 h-3.5 border border-amber-600/40 rounded-xs grid grid-cols-2 gap-0.5 p-0.5">
                              <span className="bg-amber-600/40 rounded-2xs" />
                              <span className="bg-amber-600/40 rounded-2xs" />
                            </div>
                          </div>
                          <span className="font-heading font-black text-sm tracking-wide text-white">
                            {profile?.bankName || 'Agribank'}
                          </span>
                        </div>

                        <span className="bg-emerald-400/20 text-emerald-300 border border-emerald-400/40 text-[10px] font-black px-2 py-0.5 rounded-full flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                          ĐÃ XÁC MINH DANH TÍNH
                        </span>
                      </div>

                      {/* Card number masked */}
                      <div className="font-mono text-base sm:text-lg font-bold tracking-widest text-emerald-100 mb-2">
                        •••• •••• •••• {profile?.bankAccount ? profile.bankAccount.slice(-4) : '6868'}
                      </div>

                      {/* Bottom row: Card holder & Escrow badge */}
                      <div className="flex items-center justify-between text-[11px] text-emerald-200/90 pt-2 border-t border-white/15">
                        <div>
                          <div className="text-[9px] uppercase tracking-wider text-emerald-300/70 font-semibold">Chủ thụ hưởng</div>
                          <div className="font-bold tracking-wider uppercase text-white truncate max-w-[140px]">
                            {profile?.bankAccountName || profile?.fullName || 'NGUYỄN VĂN NÔNG DÂN'}
                          </div>
                        </div>

                        <div className="text-right">
                          <div className="text-[9px] uppercase tracking-wider text-emerald-300/70 font-semibold">Tài khoản</div>
                          <div className="font-bold text-emerald-300">Nhận Tiền Tức Thì</div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Thông tin tài khoản thụ hưởng & đối soát */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-[#EAECE8] shadow-2xs">
                <div className="flex items-center gap-2 text-xs font-bold text-[#10542C]">
                  <Wallet className="w-4 h-4 text-[#4CAF50]" aria-hidden="true" />
                  <span>Ví Doanh Thu, Tiền Cọc Bảo Chứng & Lịch Sử Giải Ngân ({settlements.length} đợt đã tất toán)</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-gray-600">
                  <span className="flex items-center gap-1.5 font-medium bg-gray-50 px-3 py-1.5 rounded-xl border border-gray-200">
                    <Landmark className="w-3.5 h-3.5 text-[#10542C]" aria-hidden="true" />
                    <span>Tài khoản nhận tiền: <strong>{profile?.bankAccount || '5400205219999'}</strong> ({profile?.bankName || 'Agribank'})</span>
                  </span>
                </div>
              </div>

              {/* PHẦN 1: VÍ TIỀN, KÝ QUỸ ESCROW & ĐƠN CHỜ GIẢI NGÂN */}
              <div className="space-y-6">
                  {/* 3 THẺ TÀI CHÍNH BENTO (FINANCIAL BENTO TRIO) */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {/* Thẻ 1: HERO WEALTH CARD - Tổng Thu Nhập Thực Nhận */}
                    <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0C3E20] via-[#10542C] to-[#156736] text-white p-5 sm:p-6 shadow-md border border-emerald-600/30 flex flex-col justify-between gap-4 group transition-all hover:shadow-lg">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-emerald-200 text-xs font-bold">
                          <span className="tracking-wide">TỔNG THU NHẬP THỰC NHẬN</span>
                          <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                            <DollarSign className="w-4 h-4" aria-hidden="true" />
                          </div>
                        </div>

                        <div className="font-heading text-2xl sm:text-3xl font-black tracking-tight tabular-nums text-white">
                          {formatVnd(
                            settlements.reduce((sum, s) => sum + (Number(s.payoutAmount) || 0), 0) ||
                              stats?.totalRevenue ||
                              39023100
                          )}
                        </div>
                      </div>

                      <div className="text-[11px] text-emerald-100 flex items-center justify-between pt-3 border-t border-emerald-600/40">
                        <span className="flex items-center gap-1.5 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
                          Đã giải ngân thẳng vào STK
                        </span>
                        <span className="text-[10px] font-mono font-bold bg-emerald-900/60 text-emerald-300 px-2 py-0.5 rounded-md border border-emerald-500/30">
                          100% Đối Soát
                        </span>
                      </div>
                    </div>

                    {/* Thẻ 2: ESCROW TRUST CARD - Quỹ Bảo Chứng Escrow Cọc 30% */}
                    <div className="relative overflow-hidden rounded-3xl bg-gradient-to-b from-blue-50/70 via-white to-white p-5 sm:p-6 border border-blue-100/90 shadow-2xs flex flex-col justify-between gap-4 group transition-all hover:border-blue-300 hover:shadow-xs">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-blue-900 text-xs font-bold">
                          <span className="tracking-wide">QUỸ TIỀN CỌC BẢO CHỨNG (30%)</span>
                          <div className="p-2 rounded-xl bg-blue-100 text-blue-700 border border-blue-200">
                            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                          </div>
                        </div>

                        <div className="font-heading text-2xl sm:text-3xl font-black text-blue-900 tracking-tight tabular-nums">
                          {formatVnd(
                            contracts
                              .filter((c) => c.depositStatus === 'DEPOSIT_PAID' && c.status !== 'SETTLED' && c.status !== 'COMPLETED' && c.status !== 'CANCELLED')
                              .reduce((sum, c) => sum + (Number(c.depositAmount) || 0), 0) ||
                              stats?.escrowHolding ||
                              12150000
                          )}
                        </div>
                      </div>

                      <div className="text-[11px] text-blue-800 font-semibold flex items-center justify-between pt-3 border-t border-blue-100">
                        <span className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-blue-600 animate-pulse shrink-0" />
                          Sàn & Ngân hàng bảo chứng phong tỏa
                        </span>
                        <span className="text-[10px] font-bold text-blue-700 bg-blue-100/80 px-2 py-0.5 rounded-md">
                          An toàn 100%
                        </span>
                      </div>
                    </div>

                    {/* Thẻ 3: PENDING SETTLEMENT CARD - Doanh Thu Chờ Quyết Toán */}
                    <div className="relative overflow-hidden rounded-3xl bg-gradient-to-b from-amber-50/70 via-white to-white p-5 sm:p-6 border border-amber-100/90 shadow-2xs flex flex-col justify-between gap-4 group transition-all hover:border-amber-300 hover:shadow-xs">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-amber-900 text-xs font-bold">
                          <span className="tracking-wide">DOANH THU CHỜ QUYẾT TOÁN</span>
                          <div className="p-2 rounded-xl bg-amber-100 text-amber-700 border border-amber-200">
                            <Clock className="w-4 h-4" aria-hidden="true" />
                          </div>
                        </div>

                        <div className="font-heading text-2xl sm:text-3xl font-black text-amber-700 tracking-tight tabular-nums">
                          {formatVnd(
                            contracts
                              .filter((c) => c.depositStatus === 'DEPOSIT_PAID' && c.status !== 'SETTLED' && c.status !== 'COMPLETED' && c.status !== 'CANCELLED')
                              .reduce((sum, c) => sum + (Number((c as any).totalGoodsAmount || (c.quantity || 0) * (c.unitPrice || 0)) * 0.975 || 0), 0) || 0
                          )}
                        </div>
                      </div>

                      <div className="text-[11px] text-amber-900 font-semibold flex items-center justify-between pt-3 border-t border-amber-100">
                        <span className="flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" aria-hidden="true" />
                          Giải ngân 60s sau nghiệm thu QC
                        </span>
                        <span className="text-[10px] font-bold text-amber-800 bg-amber-100/80 px-2 py-0.5 rounded-md">
                          Chờ hạ hàng
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Hợp đồng đang chờ Sàn đối soát & giải ngân */}
                  {contracts.filter((c) => c.status !== 'SETTLED' && c.status !== 'COMPLETED' && c.status !== 'CANCELLED' && c.status !== 'REJECTED').length > 0 ? (
                    <div className="bg-white rounded-3xl border border-[#D7EED6] p-5 sm:p-6 space-y-4 shadow-2xs">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-100 pb-3">
                        <div className="flex items-center gap-2">
                          <div className="p-1.5 rounded-lg bg-amber-100 text-amber-700">
                            <Clock className="w-4 h-4" />
                          </div>
                          <h3 className="font-heading font-black text-sm text-[#10542C]">
                            Hợp Đồng Đang Thực Hiện & Chờ Sàn Giải Ngân
                          </h3>
                        </div>
                        <span className="text-xs text-gray-500 font-medium">
                          Sau khi Thương lái thanh toán đủ 100%, Kế toán Sàn HoNa sẽ chuyển khoản giải ngân trực tiếp vào STK của bạn
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {contracts
                          .filter((c) => c.status !== 'SETTLED' && c.status !== 'COMPLETED' && c.status !== 'CANCELLED' && c.status !== 'REJECTED')
                          .map((c) => {
                            const isBuyerPaid100 =
                              (c.status === 'DELIVERED' || c.fulfillmentStatus === 'COMPLETED') &&
                              ((c as any).remainingPaymentStatus === 'PAID' || (c as any).remaining_payment_status === 'PAID');
                            const rawOpt = String((c as any).shippingOption || (c as any).shipping_option || '').toUpperCase();
                            const isPa3 = rawOpt === 'PA3' || rawOpt === 'FARM_PICKUP' || rawOpt.includes('PICKUP') || rawOpt.includes('SELF');
                            const goodsAmount = (c.quantity || 0) * (c.unitPrice || 0) || c.totalAmount || 0;
                            const feeRate = Number((c as any).platformFeeRate ?? 2.5);
                            const commissionFee = Math.round((goodsAmount * feeRate) / 100);
                            const logisticsFee = Number((c as any).shippingFee ?? (c as any).logisticsFeeAmount ?? 0);
                            const vatRate = Number((c as any).serviceVatRate ?? 10);
                            const vatFee = Math.round(((commissionFee + logisticsFee) * vatRate) / 100);
                            const netPayout = Math.max(0, goodsAmount - commissionFee - vatFee);

                            return (
                            <div
                              key={c.id}
                              className="bg-[#F8F9FA] p-5 rounded-2xl border border-gray-200/80 shadow-xs flex flex-col justify-between gap-4 transition-all hover:border-[#10542C] hover:bg-white"
                            >
                              <div className="space-y-2 text-xs">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-mono font-bold text-[#10542C] bg-[#10542C]/10 px-2.5 py-1 rounded-md text-xs">
                                    {c.contractCode}
                                  </span>
                                  <span className="text-[11px] font-bold text-blue-800 bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-200 flex items-center gap-1">
                                    <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
                                    {isPa3 ? 'ĐÃ KÝ QUỸ CỌC 100%' : 'ĐÃ KÝ QUỸ CỌC 30%'}
                                  </span>
                                </div>

                                <h4 className="font-heading font-black text-base text-gray-900 pt-1">{c.productName}</h4>
                                <p className="text-[11px] text-gray-600">
                                  Thương lái: <strong>{c.buyerName}</strong> • SĐT: <span className="font-mono">{c.buyerPhone}</span>
                                </p>

                                <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                                  <div className="bg-white p-2.5 rounded-xl border border-gray-100">
                                    <div className="text-[10px] text-gray-500 font-medium uppercase tracking-wider">Sản lượng</div>
                                    <div className="font-black text-gray-900 font-heading text-sm tabular-nums">
                                      {c.quantity.toLocaleString()} kg
                                    </div>
                                  </div>
                                  <div className="bg-white p-2.5 rounded-xl border border-gray-100">
                                    <div className="text-[10px] text-gray-500 font-medium uppercase tracking-wider">Tổng tiền hàng</div>
                                    <div className="font-black text-gray-900 font-heading text-sm tabular-nums">
                                      {formatVnd(goodsAmount)}
                                    </div>
                                  </div>
                                </div>

                                <div className="bg-white p-3 rounded-xl border border-gray-200 space-y-1.5 text-[11px]">
                                  <div className="flex items-center justify-between text-gray-600">
                                    <span>Tổng giá trị nông sản:</span>
                                    <strong className="font-mono text-gray-900">{formatVnd(goodsAmount)}</strong>
                                  </div>
                                  <div className="flex items-center justify-between text-rose-700">
                                    <span>(-) Phí hoa hồng sàn ({feeRate}%):</span>
                                    <span className="font-mono font-bold">-{formatVnd(commissionFee)}</span>
                                  </div>
                                  <div className="flex items-center justify-between text-rose-700">
                                    <span>(-) Thuế VAT dịch vụ ({vatRate}%):</span>
                                    <span className="font-mono font-bold">-{formatVnd(vatFee)}</span>
                                  </div>
                                  <div className="flex items-center justify-between pt-1.5 border-t border-gray-100 text-[#10542C] text-xs">
                                    <span className="font-bold">Thực nhận còn lại (Nhà vườn):</span>
                                    <strong className="font-mono font-black text-sm">{formatVnd(netPayout)}</strong>
                                  </div>
                                </div>

                                <div className="flex items-center justify-between text-blue-900 bg-blue-50/80 p-2.5 rounded-xl font-medium text-xs border border-blue-100">
                                  <span className="flex items-center gap-1">
                                    <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
                                    Tiền cọc bảo chứng đang giữ ({isPa3 ? '100%' : '30%'}):
                                  </span>
                                  <strong className="text-blue-950 font-black tabular-nums">{formatVnd(c.depositAmount)}</strong>
                                </div>
                              </div>

                              <div
                                className={`w-full py-2.5 px-3 font-heading font-bold text-xs rounded-xl border flex items-center justify-center gap-2 ${
                                  isBuyerPaid100
                                    ? 'bg-blue-50 border-blue-200 text-blue-900'
                                    : 'bg-amber-50 border-amber-200 text-amber-900'
                                }`}
                              >
                                <Clock className="w-4 h-4 shrink-0" />
                                <span>
                                  {isBuyerPaid100
                                    ? 'Buyer đã trả đủ 100% · Chờ Kế toán Sàn giải ngân về STK'
                                    : c.status === 'DELIVERED'
                                    ? 'Đã giao hàng · Chờ Buyer thanh toán nốt 70% về Sàn'
                                    : 'Đang xử lý giao nhận · Chờ đối soát giải ngân'}
                                </span>
                              </div>
                            </div>
                            );
                          })}
                      </div>
                    </div>
                  ) : (
                    <div className="bg-white rounded-3xl border border-[#D7EED6] p-8 text-center space-y-2 shadow-2xs">
                      <div className="w-12 h-12 rounded-full bg-emerald-50 text-[#10542C] mx-auto flex items-center justify-center border border-emerald-100">
                        <CheckCircle2 className="w-6 h-6 text-[#10542C]" />
                      </div>
                      <h4 className="font-heading font-black text-base text-gray-900">
                        Tất Cả Hợp Đồng Đã Được Giải Ngân Hoàn Tất
                      </h4>
                      <p className="text-xs text-gray-500 max-w-md mx-auto">
                        Hiện tại không có hợp đồng nào đang chờ giải ngân. Toàn bộ tiền hàng đã được chuyển thẳng vào tài khoản ngân hàng của bạn.
                      </p>
                    </div>
                  )}
                </div>

              {/* PHẦN 2: BẢNG KÊ CHI TIẾT CÁC KHOẢN ĐÃ GIẢI NGÂN & CHỨNG TỪ THUẾ */}
              <div className="space-y-4">
                  {/* Danh sách Quyết toán */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2">
                    <h3 className="font-heading font-black text-base text-[#10542C] flex items-center gap-2">
                      <Receipt className="w-4 h-4 text-[#4CAF50]" />
                      <span>Bảng Kê Chi Tiết Các Khoản Giải Ngân ({settlements.length})</span>
                    </h3>
                    <div className="text-xs text-gray-600 flex items-center gap-1.5 bg-gray-50 px-3 py-1.5 rounded-xl border border-gray-200">
                      <Landmark className="w-3.5 h-3.5 text-[#10542C]" />
                      <span>Thụ hưởng: <strong>{profile?.bankAccount || '5400205219999'}</strong> ({profile?.bankName || 'Agribank'})</span>
                    </div>
                  </div>

                  <div className="space-y-4">
                    {settlements.map((s) => (
                      <div
                        key={s.id}
                        className="bg-white rounded-3xl border border-[#EAECE8] shadow-2xs p-5 sm:p-6 space-y-4 transition-all hover:border-[#10542C]"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-3">
                          <div className="flex items-center gap-3">
                            <span className="font-mono text-xs font-black bg-[#10542C] text-white px-2.5 py-1 rounded-lg">
                              {s.settlementCode}
                            </span>
                            <div>
                              <h4 className="font-heading font-black text-sm text-gray-900">{s.productName}</h4>
                              <p className="text-[11px] text-gray-600">
                                Hợp đồng: <strong>{s.contractCode}</strong> • Mã giao dịch ngân hàng:{' '}
                                <span className="font-mono font-bold text-[#10542C]">{s.bankReference}</span>
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <span className="text-xs bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold px-3 py-1 rounded-full flex items-center gap-1.5 shadow-2xs">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                              <span>ĐÃ GIẢI NGÂN VỀ STK</span>
                            </span>
                          </div>
                        </div>

                        {/* Phân rã dòng tiền minh bạch */}
                        <div className="bg-[#F8F9FA] p-4 rounded-2xl border border-gray-200 space-y-2.5 text-xs">
                          <div className="flex items-center justify-between text-gray-700">
                            <span>
                              Tiền hàng thực tế ({Number(s.qualifiedWeight || 0).toLocaleString()} kg đạt chuẩn QC × {formatVnd(s.unitPrice)}):
                            </span>
                            <span className="font-bold tabular-nums">{formatVnd(s.grossAmount)}</span>
                          </div>
                          <div className="flex items-center justify-between text-rose-600">
                            <span>Khấu trừ phí dịch vụ nền tảng Sàn ({s.platformFeePercent}%):</span>
                            <span className="font-bold tabular-nums">- {formatVnd(s.platformFee)}</span>
                          </div>
                          <div className="flex items-center justify-between pt-2.5 border-t border-gray-200 text-sm font-bold text-[#10542C]">
                            <span className="uppercase tracking-wide">Số tiền thực nhận vào tài khoản ngân hàng:</span>
                            <span className="text-base sm:text-lg text-emerald-800 font-black tabular-nums">
                              {formatVnd(s.payoutAmount)}
                            </span>
                          </div>
                        </div>

                        {/* Bank info & Actions */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 text-xs">
                          <div className="text-gray-600 flex items-center gap-1.5">
                            <Landmark className="w-3.5 h-3.5 text-gray-400" />
                            <span>
                              Chuyển khoản tới: <strong>{s.bankName}</strong> • STK:{' '}
                              <span className="font-mono font-bold text-gray-900">{s.bankAccount}</span> ({s.bankAccountName})
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setTaxDocType('01_TNDN');
                                setViewingTaxSettlementId(s.id);
                              }}
                              className="px-3.5 py-2 bg-[#10542C] hover:bg-[#0C3E20] text-white font-bold rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer text-xs active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-emerald-700"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>Bảng Kê Mẫu 01/TNDN</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setTaxDocType('INVOICE_KCT');
                                setViewingTaxSettlementId(s.id);
                              }}
                              className="px-3.5 py-2 bg-white hover:bg-gray-50 text-[#10542C] border border-[#10542C] font-bold rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer text-xs active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-emerald-700"
                            >
                              <FileText className="w-3.5 h-3.5 text-[#10542C]" />
                              <span>Hóa Đơn Điện Tử KCT</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
            </div>
          )}

          {/* TAB 6: HỒ SƠ VÙNG TRỒNG, CHỨNG NHẬN & TÀI KHOẢN NGÂN HÀNG */}
          {activeTab === 'profile' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-heading font-black text-[#10542C] flex items-center gap-2">
                    <Building2 className="w-5 h-5 text-[#4CAF50]" />
                    <span>Hồ Sơ Vùng Trồng, Chứng Nhận & Tài Khoản Ngân Hàng</span>
                  </h2>
                  <p className="text-xs text-gray-600">
                    Hồ sơ pháp lý định danh vùng trồng PUC, giấy chứng nhận VietGAP/GlobalGAP và tài khoản thụ hưởng giải ngân
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {!isEditingProfile ? (
                    <button
                      type="button"
                      onClick={() => {
                        setIsEditingProfile(true);
                        setProfileErrors({});
                        syncAddressFieldsFromFull(profileForm.farmAddress);
                      }}
                      className="px-4 py-2.5 bg-[#10542C] hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                      <span>Chỉnh Sửa Hồ Sơ</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setIsEditingProfile(false);
                          setProfileErrors({});
                        }}
                        className="px-3.5 py-2 border border-gray-300 text-gray-600 hover:bg-gray-100 rounded-xl text-xs font-bold transition cursor-pointer"
                      >
                        Hủy Bỏ
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveProfile}
                        className="px-4 py-2 bg-[#10542C] hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Lưu Thay Đổi</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* ================= VIEW MODE (CHẾ ĐỘ XEM HỒ SƠ ĐÃ XÁC THỰC) ================= */}
              {!isEditingProfile ? (
                <div className="space-y-6">
                  {/* Banner Trạng Thái Xác Thực */}
                  <div className="bg-gradient-to-r from-emerald-800 to-[#10542C] text-white p-6 rounded-3xl shadow-md relative overflow-hidden">
                    <div className="absolute right-0 top-0 translate-x-10 -translate-y-10 w-64 h-64 bg-white/5 rounded-full blur-2xl" />
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 relative z-10">
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2">
                          <span className="bg-white/20 backdrop-blur-md text-white text-[10px] font-bold px-2.5 py-0.5 rounded-full border border-white/30 flex items-center gap-1">
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
                            ĐÃ ĐƯỢC CHI CỤC TRỒNG TRỌT & BVTV XÁC THỰC
                          </span>
                          <span className="text-[10px] text-emerald-200">Cập nhật: 2026</span>
                        </div>
                        <h3 className="font-heading font-black text-xl sm:text-2xl text-white">
                          {sanitizeVietnamese(profileForm.farmName || 'HTX Nông Nghiệp Đà Lạt GAP')}
                        </h3>
                        <p className="text-xs text-emerald-100 max-w-xl">
                          Chủ thể: <strong>{profileForm.farmerType === 'COOPERATIVE' ? 'Hợp Tác Xã / Doanh Nghiệp (Xuất Hóa Đơn KCT)' : 'Hộ Nông Dân Cá Thể (Bảng Kê Mẫu 01/TNDN)'}</strong> • Diện tích: <strong>{profileForm.cultivatedArea || '45 Hecta'}</strong>
                        </p>
                      </div>

                      <div className="bg-white/10 backdrop-blur-md p-4 rounded-2xl border border-white/20 text-center shrink-0">
                        <span className="block text-[10px] text-emerald-200 font-semibold uppercase tracking-wider">MÃ SỐ VÙNG TRỒNG (PUC)</span>
                        <span className="text-lg font-mono font-black text-amber-300 block tracking-wider mt-0.5">
                          {profileForm.pucCode || 'VN-LDO-PUC-0849'}
                        </span>
                        <span className="text-[10px] text-emerald-100 mt-1 block">✓ Đạt chuẩn lưu hành toàn quốc & xuất khẩu</span>
                      </div>
                    </div>
                  </div>

                  {/* Thông Tin Chi Tiết Dạng Thẻ */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Thẻ 1: Thông tin pháp lý & Địa chỉ */}
                    <div className="bg-white rounded-3xl border border-[#EAECE8] shadow-2xs p-6 space-y-4">
                      <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                        <h4 className="font-heading font-bold text-sm text-[#10542C] flex items-center gap-2">
                          <Building2 className="w-4 h-4 text-emerald-600" />
                          <span>Thông Tin Định Danh & Địa Điểm</span>
                        </h4>
                        <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">
                          KYC Cấp 3
                        </span>
                      </div>

                      <div className="space-y-3 text-xs">
                        <div>
                          <span className="text-gray-500 block">Địa chỉ vườn trồng / Trụ sở:</span>
                          <p className="font-bold text-gray-900 mt-0.5 flex items-start gap-1.5">
                            <MapPin className="w-4 h-4 text-[#10542C] shrink-0 mt-0.5" />
                            <span>{sanitizeVietnamese(profileForm.farmAddress || 'Tiểu khu 158, Phường 8, Thành phố Đà Lạt, Tỉnh Lâm Đồng')}</span>
                          </p>
                        </div>

                        <div className="grid grid-cols-2 gap-3 pt-2 border-t border-gray-100">
                          <div>
                            <span className="text-gray-500 block">
                              {profileForm.farmerType === 'COOPERATIVE' ? 'Mã Số Thuế (MST):' : 'Số CCCD Đại Diện:'}
                            </span>
                            <span className="font-mono font-bold text-gray-900">
                              {profileForm.farmerType === 'COOPERATIVE' ? (profileForm.taxCode || '5801459201') : (profileForm.idCardNumber || '049088019284')}
                            </span>
                          </div>
                          <div>
                            <span className="text-gray-500 block">Số Điện Thoại:</span>
                            <span className="font-mono font-bold text-gray-900">
                              {profileForm.contactPhone || '0912 345 678'}
                            </span>
                          </div>
                        </div>

                        <div className="pt-2 border-t border-gray-100">
                          <span className="text-gray-500 block">Cơ chế phát hành chứng từ thuế:</span>
                          <p className="font-semibold text-emerald-800 mt-0.5">
                            {profileForm.farmerType === 'COOPERATIVE'
                              ? '✓ Phát hành Hóa đơn điện tử KCT (Không chịu thuế GTGT) theo Nghị định 123/2020/NĐ-CP'
                              : '✓ Giải ngân bảo chứng qua Bảng kê thu mua Mẫu 01/TNDN (Thông tư 78/2021/TT-BTC)'}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Thẻ 2: Tài khoản thụ hưởng thanh toán */}
                    <div className="bg-white rounded-3xl border border-[#EAECE8] shadow-2xs p-6 space-y-4">
                      <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                        <h4 className="font-heading font-bold text-sm text-[#10542C] flex items-center gap-2">
                          <Wallet className="w-4 h-4 text-emerald-600" />
                          <span>Tài Khoản Ngân Hàng Thụ Hưởng</span>
                        </h4>
                        <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">
                          Giải Ngân 24/7
                        </span>
                      </div>

                      <div className="p-4 bg-emerald-50/60 rounded-2xl border border-emerald-100 space-y-2">
                        <span className="text-[11px] text-gray-500 block">Số Tài Khoản Nhận Tiền Hợp Đồng:</span>
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-black text-lg text-[#10542C] tracking-wider">
                            {profileForm.bankAccount || '5400205219999'}
                          </span>
                          <span className="text-[10px] bg-white border border-emerald-200 text-emerald-800 font-bold px-2 py-0.5 rounded-md">
                            Khớp KYC
                          </span>
                        </div>
                        <div className="text-xs space-y-0.5 pt-1 border-t border-emerald-200/50">
                          <p className="text-gray-700">Ngân hàng: <strong>{profileForm.bankName || 'Agribank - Chi nhánh Lâm Đồng'}</strong></p>
                          <p className="text-gray-700">Chủ tài khoản: <strong className="font-mono uppercase">{profileForm.bankAccountName || 'HTX RAU SACH DA LAT GAP'}</strong></p>
                        </div>
                      </div>

                      <p className="text-[11px] text-gray-500">
                        * Tiền ký quỹ 30% cọc và 70% giải ngân sau QC Pass sẽ được hệ thống thanh toán tự động chuyển trực tiếp vào tài khoản này.
                      </p>
                    </div>

                    {/* Thẻ 3: Giấy chứng nhận chất lượng VietGAP / GlobalGAP */}
                    <div className="md:col-span-2 bg-white rounded-3xl border border-[#EAECE8] shadow-2xs p-6 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-100 pb-3">
                        <div>
                          <h4 className="font-heading font-bold text-sm text-[#10542C] flex items-center gap-2">
                            <ShieldCheck className="w-4 h-4 text-emerald-600" />
                            <span>Chứng Nhận Tiêu Chuẩn Nông Sản & Kiểm Định Chất Lượng</span>
                          </h4>
                          <p className="text-xs text-gray-500">
                            Tiêu chuẩn: <strong className="text-gray-900">{profileForm.certifications || 'VietGAP, GlobalGAP, OCOP 4 Sao'}</strong> • Hiệu lực đến: <strong className="text-emerald-800">{profileForm.certExpiryDate || '31/12/2027'}</strong>
                          </p>
                        </div>
                        <span className="text-xs font-bold text-emerald-800 bg-emerald-100 px-3 py-1 rounded-xl self-start sm:self-auto">
                          ✓ Đạt Chuẩn Sàn Sỉ HoNa Fresh
                        </span>
                      </div>

                      <div className="flex flex-col sm:flex-row items-center gap-5 bg-gray-50/80 p-4 rounded-2xl border border-gray-200">
                        {profileForm.certImageUrl ? (
                          <div className="relative group shrink-0">
                            <img
                              src={profileForm.certImageUrl}
                              alt="Giấy chứng nhận VietGAP"
                              className="w-36 h-48 sm:w-44 sm:h-56 object-cover rounded-xl shadow-md border border-gray-300"
                            />
                            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition rounded-xl flex items-center justify-center text-white text-xs font-bold gap-1 pointer-events-none">
                              <Eye className="w-4 h-4" /> Xem ảnh gốc
                            </div>
                          </div>
                        ) : (
                          <div className="w-36 h-48 bg-gray-200 rounded-xl flex items-center justify-center text-gray-400 text-xs">
                            Chưa có ảnh
                          </div>
                        )}

                        <div className="space-y-2 text-xs text-gray-600">
                          <h5 className="font-heading font-bold text-sm text-[#10542C]">
                            Bản Gốc Giấy Chứng Nhận Tiêu Chuẩn Nông Sản An Toàn
                          </h5>
                          <p>
                            • Tổ chức chứng nhận: <strong>Trung Tâm Kiểm Định & Khảo Nghiệm Nông Lâm Thủy Sản</strong>
                          </p>
                          <p>
                            • Mã số chứng chỉ: <strong>GAP-VN-2024-88921/TTTT</strong>
                          </p>
                          <p>
                            • Danh mục sản phẩm được cấp phép: Rau ăn lá, Cà chua, Dưa leo, Ớt chuông, Cà rốt, Củ dền.
                          </p>
                          <p className="text-emerald-700 font-semibold">
                            ✓ Đã được đối soát chéo và phê duyệt bởi Ban Quản Trị Hệ Thống Chuỗi HoNa Fresh.
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                /* ================= EDIT MODE (CHẾ ĐỘ CHỈNH SỬA BIỂU MẪU) ================= */
                <div className="bg-white rounded-3xl border border-[#EAECE8] shadow-2xs p-6 sm:p-8 space-y-6">
                  {/* 1. Phân loại chủ thể canh tác */}
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-gray-900 uppercase tracking-wider">
                      1. Phân Loại Chủ Thể Canh Tác (Xác định chế độ xuất chứng từ thuế)
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => setProfileForm({ ...profileForm, farmerType: 'HOUSEHOLD' })}
                        className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                          profileForm.farmerType === 'HOUSEHOLD'
                            ? 'border-[#10542C] bg-emerald-50/50 ring-2 ring-[#10542C]'
                            : 'border-gray-200 bg-white hover:bg-gray-50'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-heading font-black text-sm text-[#10542C]">Hộ Nông Dân Cá Thể</span>
                          <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                            Miễn thuế TNCN/GTGT
                          </span>
                        </div>
                        <p className="text-[11px] text-gray-600">
                          Theo Thông tư 78/2021/TT-BTC, tiền bán hàng nông sản được giải ngân bảo chứng qua <strong>Bảng kê thu mua Mẫu 01/TNDN</strong> (không cần hóa đơn).
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setProfileForm({ ...profileForm, farmerType: 'COOPERATIVE' })}
                        className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                          profileForm.farmerType === 'COOPERATIVE'
                            ? 'border-[#10542C] bg-emerald-50/50 ring-2 ring-[#10542C]'
                            : 'border-gray-200 bg-white hover:bg-gray-50'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-heading font-black text-sm text-[#10542C]">Hợp Tác Xã / Doanh Nghiệp</span>
                          <span className="text-[10px] font-bold bg-blue-100 text-blue-800 px-2 py-0.5 rounded-full">
                            Xuất Hóa Đơn KCT
                          </span>
                        </div>
                        <p className="text-[11px] text-gray-600">
                          Kê khai Mã số thuế (MST) của Hợp tác xã để phát hành <strong>Hóa đơn bán lẻ điện tử đối tượng KCT (Không chịu thuế GTGT)</strong> cho thương lái.
                        </p>
                      </button>
                    </div>
                  </div>

                  {/* 2. Thông tin vùng trồng & PUC */}
                  <div className="space-y-3 pt-2 border-t border-gray-100">
                    <label className="block text-xs font-bold text-gray-900 uppercase tracking-wider">
                      2. Định Danh Vùng Trồng Nông Sản (PUC Profile)
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                      <div>
                        <label className="block text-gray-700 font-semibold mb-1">Tên Nông Trại / Hợp Tác Xã *</label>
                        <input
                          type="text"
                          value={profileForm.farmName}
                          onChange={(e) => setProfileForm({ ...profileForm, farmName: e.target.value })}
                          className={`w-full px-3.5 py-2.5 rounded-xl border font-bold text-gray-900 focus:outline-none ${
                            profileErrors.farmName ? 'border-red-500 bg-red-50/30' : 'border-gray-300 focus:border-[#10542C]'
                          }`}
                          placeholder="Ví dụ: HTX Nông Nghiệp Đà Lạt GAP"
                        />
                        {profileErrors.farmName && (
                          <p className="text-[11px] text-red-600 font-semibold mt-1">✕ {profileErrors.farmName}</p>
                        )}
                      </div>

                      <div>
                        <label className="block text-gray-700 font-semibold mb-1 flex items-center justify-between">
                          <span>Mã Số Vùng Trồng (PUC Code) do Chi cục Trồng trọt cấp *</span>
                          <span className="text-[10px] text-[#10542C] font-mono font-bold">Chuẩn Chi cục</span>
                        </label>
                        <input
                          type="text"
                          value={profileForm.pucCode}
                          onChange={(e) => setProfileForm({ ...profileForm, pucCode: e.target.value.toUpperCase().trim() })}
                          className={`w-full px-3.5 py-2.5 rounded-xl border font-mono font-bold text-[#10542C] focus:outline-none ${
                            profileErrors.pucCode ? 'border-red-500 bg-red-50/30' : 'border-gray-300 focus:border-[#10542C]'
                          }`}
                          placeholder="Ví dụ: VN-LDO-PUC-0849"
                        />
                        {profileErrors.pucCode && (
                          <p className="text-[11px] text-red-600 font-semibold mt-1">✕ {profileErrors.pucCode}</p>
                        )}
                      </div>

                      <div>
                        <label className="block text-gray-700 font-semibold mb-1">
                          {profileForm.farmerType === 'COOPERATIVE' ? 'Mã Số Thuế HTX (MST) *' : 'Mã Số Thuế (Nếu có)'}
                        </label>
                        <input
                          type="text"
                          value={profileForm.taxCode}
                          onChange={(e) => setProfileForm({ ...profileForm, taxCode: e.target.value })}
                          className={`w-full px-3.5 py-2.5 rounded-xl border font-mono focus:outline-none ${
                            profileErrors.taxCode ? 'border-red-500 bg-red-50/30' : 'border-gray-300 focus:border-[#10542C]'
                          }`}
                          placeholder="5801459201"
                        />
                        {profileErrors.taxCode && (
                          <p className="text-[11px] text-red-600 font-semibold mt-1">✕ {profileErrors.taxCode}</p>
                        )}
                      </div>

                      <div>
                        <label className="block text-gray-700 font-semibold mb-1">
                          {profileForm.farmerType === 'HOUSEHOLD' ? 'Số CCCD Người Đại Diện (Hộ Cá Thể) *' : 'Số CCCD Người Đại Diện Pháp Luật'}
                        </label>
                        <input
                          type="text"
                          value={profileForm.idCardNumber}
                          onChange={(e) => setProfileForm({ ...profileForm, idCardNumber: e.target.value })}
                          className={`w-full px-3.5 py-2.5 rounded-xl border font-mono focus:outline-none ${
                            profileErrors.idCardNumber ? 'border-red-500 bg-red-50/30' : 'border-gray-300 focus:border-[#10542C]'
                          }`}
                          placeholder="049088019284"
                        />
                        {profileErrors.idCardNumber && (
                          <p className="text-[11px] text-red-600 font-semibold mt-1">✕ {profileErrors.idCardNumber}</p>
                        )}
                      </div>

                      <div>
                        <label className="block text-gray-700 font-semibold mb-1">Số Điện Thoại Liên Hệ *</label>
                        <input
                          type="text"
                          value={profileForm.contactPhone}
                          onChange={(e) => setProfileForm({ ...profileForm, contactPhone: e.target.value })}
                          className={`w-full px-3.5 py-2.5 rounded-xl border font-mono focus:outline-none ${
                            profileErrors.contactPhone ? 'border-red-500 bg-red-50/30' : 'border-gray-300 focus:border-[#10542C]'
                          }`}
                          placeholder="0912345678"
                        />
                        {profileErrors.contactPhone && (
                          <p className="text-[11px] text-red-600 font-semibold mt-1">✕ {profileErrors.contactPhone}</p>
                        )}
                      </div>

                      <div>
                        <label className="block text-gray-700 font-semibold mb-1">Quy Mô Diện Tích Canh Tác (Hecta) *</label>
                        <input
                          type="text"
                          value={profileForm.cultivatedArea}
                          onChange={(e) => setProfileForm({ ...profileForm, cultivatedArea: e.target.value })}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 focus:outline-none focus:border-[#10542C]"
                          placeholder="Ví dụ: 45 Hecta"
                        />
                      </div>
                    </div>

                    {/* ĐỊA CHỈ VƯỜN TRỒNG / TRỤ SỞ HTX (GỢI Ý GOONG MAPS) */}
                    <div className="p-4 bg-gray-50/80 rounded-2xl border border-gray-200 space-y-2 mt-3">
                      <label className="flex items-center gap-1.5 text-xs font-bold text-[#10542C]">
                        <MapPin className="w-4 h-4 text-emerald-600" />
                        <span>Địa Chỉ Vườn Trồng / Trụ Sở HTX (Gợi ý Goong Maps) *</span>
                      </label>
                      <AddressAutocomplete
                        value={profileForm.farmAddress}
                        onChange={(val) => {
                          setProfileForm((prev) => ({ ...prev, farmAddress: val }));
                          setProfileErrors((prev) => ({ ...prev, farmAddress: undefined }));
                        }}
                        onSelectAddress={(data) => {
                          setProfileForm((prev) => ({ ...prev, farmAddress: data.address }));
                          setProfileErrors((prev) => ({ ...prev, farmAddress: undefined }));
                        }}
                        placeholder="Nhập số nhà, tên đường, xã/phường, tỉnh/thành (Gợi ý Goong Maps)..."
                      />
                      <p className="text-[11px] text-gray-500">
                        Địa chỉ chính xác giúp hệ thống định vị Goong Maps và điều phối xe lạnh thu gom đúng vị trí vườn.
                      </p>
                      {profileErrors.farmAddress && (
                        <p className="text-[11px] text-red-600 font-semibold">✕ {profileErrors.farmAddress}</p>
                      )}
                    </div>
                  </div>

                  {/* 3. Chứng nhận chất lượng an toàn thực phẩm */}
                  <div className="space-y-3 pt-2 border-t border-gray-100">
                    <label className="block text-xs font-bold text-gray-900 uppercase tracking-wider">
                      3. Chứng Nhận Tiêu Chuẩn Nông Sản & Thời Hạn
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                      <div>
                        <label className="block text-gray-700 font-semibold mb-1">Các Tiêu Chuẩn Đạt Được</label>
                        <input
                          type="text"
                          value={profileForm.certifications}
                          onChange={(e) => setProfileForm({ ...profileForm, certifications: e.target.value })}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 focus:outline-none focus:border-[#10542C]"
                          placeholder="VietGAP, GlobalGAP, Organic, OCOP 4 Sao"
                        />
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {['VietGAP', 'GlobalGAP', 'Organic (Hữu cơ)', 'OCOP 4 Sao'].map((tag) => (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => {
                                const curr = profileForm.certifications || '';
                                if (!curr.includes(tag)) {
                                  setProfileForm({
                                    ...profileForm,
                                    certifications: curr ? `${curr}, ${tag}` : tag,
                                  });
                                }
                              }}
                              className="text-[10px] bg-emerald-50 text-[#10542C] border border-emerald-200 px-2.5 py-1 rounded-md font-semibold cursor-pointer hover:bg-emerald-100"
                            >
                              + {tag}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="block text-gray-700 font-semibold mb-1">Thời Hạn Giấy Chứng Nhận Có Hiệu Lực</label>
                        <input
                          type="date"
                          value={profileForm.certExpiryDate}
                          onChange={(e) => setProfileForm({ ...profileForm, certExpiryDate: e.target.value })}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 focus:outline-none focus:border-[#10542C]"
                        />
                      </div>

                      {/* CHỌN ẢNH CHỨNG NHẬN: URL INTERNET HOẶC CHỌN TỆP TỪ MÁY */}
                      <div className="sm:col-span-2 space-y-2">
                        <label className="block text-gray-700 font-semibold">
                          Ảnh Chụp Giấy Chứng Nhận Tiêu Chuẩn (VietGAP / GlobalGAP) *
                        </label>

                        {/* Tabs URL / Upload */}
                        <div className="flex items-center gap-2 border-b border-gray-200 pb-2">
                          <button
                            type="button"
                            onClick={() => setCertImageTab('url')}
                            className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                              certImageTab === 'url' ? 'bg-[#10542C] text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                            }`}
                          >
                            🌐 Nhập Đường Dẫn URL
                          </button>
                          <button
                            type="button"
                            onClick={() => setCertImageTab('upload')}
                            className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                              certImageTab === 'upload' ? 'bg-[#10542C] text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                            }`}
                          >
                            📁 Chọn Tệp Từ Máy (Choose File)
                          </button>
                        </div>

                        {certImageTab === 'url' ? (
                          <input
                            type="text"
                            value={profileForm.certImageUrl}
                            onChange={(e) => setProfileForm({ ...profileForm, certImageUrl: e.target.value })}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 focus:outline-none focus:border-[#10542C] text-gray-600"
                            placeholder="https://..."
                          />
                        ) : (
                          <div className="flex items-center gap-3">
                            <label className="px-4 py-2.5 bg-emerald-50 hover:bg-emerald-100 text-[#10542C] font-bold text-xs rounded-xl border border-emerald-300 cursor-pointer flex items-center gap-2">
                              <Upload className="w-4 h-4" />
                              <span>Chọn Tệp Ảnh Từ Máy Tính...</span>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={handleCertFileUpload}
                                className="hidden"
                              />
                            </label>
                            <span className="text-gray-500 text-[11px]">Hỗ trợ JPG, PNG, WEBP tối đa 5MB</span>
                          </div>
                        )}

                        {profileForm.certImageUrl && (
                          <div className="mt-2 flex items-center gap-4 p-3 bg-gray-50 rounded-2xl border border-gray-200 max-w-lg">
                            <img
                              src={profileForm.certImageUrl}
                              alt="Xem trước Giấy chứng nhận"
                              className="w-20 h-24 object-cover rounded-xl border border-gray-300 shrink-0 shadow-xs"
                            />
                            <div className="text-[11px] text-gray-600 space-y-1">
                              <span className="font-bold text-[#10542C] block text-xs">Xem Trước Giấy Chứng Nhận</span>
                              <p>Hiệu lực đến: <strong>{profileForm.certExpiryDate || '31/12/2027'}</strong></p>
                              <span className="inline-block text-emerald-700 font-semibold bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                                ✓ Đủ điều kiện xác thực hồ sơ lưu hành
                              </span>
                              <div>
                                <button
                                  type="button"
                                  onClick={() => setProfileForm({ ...profileForm, certImageUrl: '' })}
                                  className="text-red-600 hover:text-red-700 font-semibold cursor-pointer underline text-[11px]"
                                >
                                  ✕ Xóa ảnh này
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* 4. Tài khoản thụ hưởng giải ngân */}
                  <div className="space-y-3 pt-2 border-t border-gray-100">
                    <label className="block text-xs font-bold text-gray-900 uppercase tracking-wider">
                      4. Cài Đặt Tài Khoản Thụ Hưởng Nhận Giải Ngân Tự Động
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                      <div>
                        <label className="block text-gray-700 font-semibold mb-1">Số Tài Khoản Ngân Hàng *</label>
                        <input
                          type="text"
                          value={profileForm.bankAccount}
                          onChange={(e) => setProfileForm({ ...profileForm, bankAccount: e.target.value.replace(/\s/g, '') })}
                          className={`w-full px-3.5 py-2.5 rounded-xl border font-mono font-bold text-gray-900 focus:outline-none ${
                            profileErrors.bankAccount ? 'border-red-500 bg-red-50/30' : 'border-gray-300 focus:border-[#10542C]'
                          }`}
                          placeholder="5400205219999"
                        />
                        {profileErrors.bankAccount && (
                          <p className="text-[11px] text-red-600 font-semibold mt-1">✕ {profileErrors.bankAccount}</p>
                        )}
                      </div>

                      <div>
                        <label className="block text-gray-700 font-semibold mb-1">Ngân Hàng Thụ Hưởng *</label>
                        <input
                          type="text"
                          value={profileForm.bankName}
                          onChange={(e) => setProfileForm({ ...profileForm, bankName: e.target.value })}
                          className={`w-full px-3.5 py-2.5 rounded-xl border focus:outline-none ${
                            profileErrors.bankName ? 'border-red-500 bg-red-50/30' : 'border-gray-300 focus:border-[#10542C]'
                          }`}
                          placeholder="Agribank - CN Lâm Đồng"
                        />
                        {profileErrors.bankName && (
                          <p className="text-[11px] text-red-600 font-semibold mt-1">✕ {profileErrors.bankName}</p>
                        )}
                      </div>

                      <div>
                        <label className="block text-gray-700 font-semibold mb-1">Tên Chủ Tài Khoản (In Hoa Không Dấu) *</label>
                        <input
                          type="text"
                          value={profileForm.bankAccountName}
                          onChange={(e) => setProfileForm({ ...profileForm, bankAccountName: e.target.value.toUpperCase() })}
                          className={`w-full px-3.5 py-2.5 rounded-xl border font-bold focus:outline-none ${
                            profileErrors.bankAccountName ? 'border-red-500 bg-red-50/30' : 'border-gray-300 focus:border-[#10542C]'
                          }`}
                          placeholder="HTX RAU SACH DA LAT GAP"
                        />
                        {profileErrors.bankAccountName && (
                          <p className="text-[11px] text-red-600 font-semibold mt-1">✕ {profileErrors.bankAccountName}</p>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <span className="text-xs text-gray-500">
                      * Mọi thay đổi sẽ được cập nhật tự động lên hệ thống Bảng Kê Thu Mua 01/TNDN và Hóa Đơn KCT.
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setIsEditingProfile(false);
                          setProfileErrors({});
                        }}
                        className="px-5 py-2.5 border border-gray-300 text-gray-600 hover:bg-gray-100 rounded-xl text-xs font-bold transition cursor-pointer"
                      >
                        Hủy
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveProfile}
                        className="px-7 py-2.5 bg-[#10542C] hover:bg-emerald-800 text-white font-heading font-black text-xs rounded-xl shadow-md transition cursor-pointer flex items-center gap-1.5"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Lưu Hồ Sơ Vùng Trồng & Ngân Hàng</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* ================= KHỐI GIẢI THÍCH CHUYÊN SÂU: MÃ SỐ VÙNG TRỒNG (PUC) & CƠ CHẾ XÁC THỰC ================= */}
              <div className="bg-gradient-to-br from-emerald-50/90 to-teal-50/70 rounded-3xl border border-emerald-200/80 p-6 sm:p-7 space-y-4">
                <div className="flex items-center gap-2.5 text-[#10542C]">
                  <HelpCircle className="w-5 h-5 text-emerald-700 shrink-0" />
                  <h4 className="font-heading font-black text-sm sm:text-base">
                    Cẩm Nang Pháp Lý & Hướng Dẫn Nhận Biết Mã Số Vùng Trồng (PUC) Đã Xác Thực
                  </h4>
                </div>

                <p className="text-xs text-gray-700 leading-relaxed">
                  <strong>Mã Số Vùng Trồng (Production Unit Code - PUC)</strong> là mã định danh bắt buộc do <strong>Chi cục Trồng trọt và Bảo vệ Thực vật các tỉnh</strong> trực tiếp cấp cho từng diện tích canh tác xác định, tuân thủ Tiêu chuẩn cơ sở <strong>TCCS 774:2020/BVTV</strong> của Bộ Nông nghiệp & Phát triển Nông thôn.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="bg-white p-4 rounded-2xl border border-emerald-100 shadow-2xs space-y-1.5">
                    <div className="flex items-center gap-1.5 text-emerald-900 font-bold">
                      <span className="w-5 h-5 rounded-full bg-emerald-100 text-[#10542C] flex items-center justify-center text-xs">1</span>
                      <span>Tra Cứu CSDL Quốc Gia</span>
                    </div>
                    <p className="text-gray-600 text-[11px] leading-relaxed">
                      Mọi mã số PUC hợp lệ đều được đồng bộ trên Cổng phần mềm Cơ sở Dữ liệu Quốc gia của Cục Bảo vệ Thực vật (<code className="font-mono bg-gray-100 px-1 py-0.5 rounded text-[#10542C]">csdl.ppd.gov.vn</code>). Thương lái và người tiêu dùng có thể tra cứu minh bạch nhật ký canh tác và tọa độ ranh giới GPS.
                    </p>
                  </div>

                  <div className="bg-white p-4 rounded-2xl border border-emerald-100 shadow-2xs space-y-1.5">
                    <div className="flex items-center gap-1.5 text-emerald-900 font-bold">
                      <span className="w-5 h-5 rounded-full bg-emerald-100 text-[#10542C] flex items-center justify-center text-xs">2</span>
                      <span>Văn Bản Mộc Đỏ Chi Cục</span>
                    </div>
                    <p className="text-gray-600 text-[11px] leading-relaxed">
                      Hồ sơ bắt buộc phải có Giấy xác nhận / Quyết định cấp mã vùng trồng bản gốc có dấu mộc đỏ pháp lý của Chi cục Trồng trọt & BVTV Tỉnh ký duyệt sau khi đã kiểm tra thực địa, phân tích mẫu đất và dư lượng thuốc BVTV đạt chuẩn.
                    </p>
                  </div>

                  <div className="bg-white p-4 rounded-2xl border border-emerald-100 shadow-2xs space-y-1.5">
                    <div className="flex items-center gap-1.5 text-emerald-900 font-bold">
                      <span className="w-5 h-5 rounded-full bg-emerald-100 text-[#10542C] flex items-center justify-center text-xs">3</span>
                      <span>Cơ Chế Khóa Cứng Trên Sàn</span>
                    </div>
                    <p className="text-gray-600 text-[11px] leading-relaxed">
                      Trên Sàn B2B HoNa Fresh, sau khi Nông dân được Ban Quản Trị duyệt hồ sơ KYC, mã PUC sẽ được <strong>áp cứng và khóa chặt (read-only)</strong> vào mọi lô thu hoạch. Nông dân không thể tùy tiện sửa mã để tuyệt đối ngăn chặn hiện tượng mượn danh hoặc giả mạo xuất xứ.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}{/* TAB 7: AGRI-AI ASSISTANT (TRỢ LÝ HONA FRESH) */}
          {activeTab === 'ai' && (
            <FarmerAiChatView farmerName={profile?.farmName || profile?.fullName} />
          )}

          {/* TAB 8: THEO DÕI LÔ HÀNG SAU BÁN & CHUỖI LẠNH IOT */}
          {activeTab === 'post_sale' && (
            <FarmerPostSaleView lots={lots} contracts={contracts} formatVnd={formatVnd} initialContractId={selectedPostSaleContractId} />
          )}
        </div>
      </main>

      {/* ================= MODAL: CREATE HARVEST LOT ================= */}
      {isLotModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[92vh] overflow-y-auto p-6 sm:p-7 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2.5 text-[#10542C]">
                <div className="w-8 h-8 rounded-xl bg-emerald-100 text-[#10542C] flex items-center justify-center">
                  <Sprout className="w-5 h-5 text-emerald-700" />
                </div>
                <div>
                  <h3 className="font-heading font-black text-base">
                    {editingLotId ? 'Chỉnh Sửa Thông Tin Lô Nông Sản' : 'Đăng Lô Thu Hoạch Vụ Mùa Mới'}
                  </h3>
                  <p className="text-[11px] text-gray-500">
                    {editingLotId
                      ? 'Cập nhật lại sản lượng, ngày thu hoạch, giá sỉ hoặc điều kiện bảo quản cho lô hàng này'
                      : 'Thiết lập dải nhiệt bảo quản AI Cold-Chain và bảng giá sỉ phân tầng B2B'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsLotModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 text-lg font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateLot} className="space-y-4 text-xs">
              {/* THÔNG TIN NÔNG TRẠI THẬT ĐÃ KIỂM ĐỊNH */}
              <div className="p-3.5 bg-gradient-to-r from-emerald-50 to-teal-50/70 rounded-2xl border border-emerald-200 flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#10542C] text-white flex items-center justify-center shrink-0 shadow-2xs">
                  <Building2 className="w-5 h-5 text-emerald-300" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-heading font-black text-sm text-[#10542C]">
                      {sanitizeVietnamese(profile?.farmName || profileForm.farmName || currentUser?.companyName || 'HTX Nông Nghiệp Đà Lạt GAP')}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-900 bg-emerald-200/90 px-2 py-0.5 rounded-full shadow-2xs">
                      <CheckCircle2 className="w-3 h-3 text-emerald-700" />
                      Nông Trại Thật Đã Xác Thực
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-600 mt-0.5">
                    📍 {sanitizeVietnamese(profile?.location || profileForm.farmAddress || 'Tiểu khu 158, Phường 8, TP. Đà Lạt, Tỉnh Lâm Đồng')} • Mã PUC: <strong className="font-mono text-[#10542C]">{profile?.pucCode || profileForm.pucCode || 'VN-LDO-PUC-0849'}</strong>
                  </p>
                  <p className="text-[10.5px] text-amber-900 bg-amber-50/90 px-2.5 py-1 rounded-lg border border-amber-200 mt-2 font-medium">
                    🔔 <strong>Quy trình đăng bán:</strong> Khi nông dân gửi đăng, sản phẩm sẽ ở trạng thái <span className="font-bold text-amber-700">Chờ Quản Trị Viên Duyệt</span>. Khi Quản trị viên duyệt mở bán, sản phẩm sẽ <strong>tự động xuất hiện công khai trên trang /san-pham</strong> để Thương lái toàn quốc đặt mua.
                  </p>
                </div>
              </div>

              {/* TÊN NÔNG SẢN, NGÀNH HÀNG & MÃ PUC ÁP CỨNG */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">
                    Tên Nông Sản Thu Hoạch *
                  </label>
                  <input
                    type="text"
                    required
                    value={newLot.productName}
                    onChange={(e) => handleLotProductNameChange(e.target.value)}
                    placeholder="VD: Cà Chua Beef Đà Lạt VietGAP"
                    className={`w-full px-3 py-2.5 rounded-xl border font-bold text-gray-900 focus:outline-none ${
                      lotFormErrors.productName ? 'border-red-500 bg-red-50/30' : 'border-gray-300 focus:border-[#10542C]'
                    }`}
                  />
                  {lotFormErrors.productName && (
                    <p className="text-[11px] text-red-600 font-semibold mt-1">✕ {lotFormErrors.productName}</p>
                  )}
                  <p className="text-[10px] text-gray-500 mt-1">
                    * AI tự động phân loại dải nhiệt lạnh và ngành hàng.
                  </p>
                </div>

                <div>
                  <label className="block font-semibold text-gray-700 mb-1">
                    Ngành Hàng Nông Sản *
                  </label>
                  <select
                    value={newLot.categorySlug}
                    onChange={(e) => setNewLot({ ...newLot, categorySlug: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-300 font-semibold text-[#10542C] bg-white focus:outline-none focus:border-[#10542C]"
                  >
                    <option value="rau-an-la">🥬 Rau Ăn Lá</option>
                    <option value="cu-qua-tuoi">🥕 Củ & Quả Tươi</option>
                    <option value="nam-tuoi-huu-co">🍄 Nấm Tươi & Hữu Cơ</option>
                    <option value="rau-gia-vi">🌿 Rau Gia Vị & Thảo Mộc</option>
                  </select>
                  <p className="text-[10px] text-gray-500 mt-1">
                    * AI gợi ý tự động hoặc chọn thủ công.
                  </p>
                </div>

                <div>
                  <label className="block font-semibold text-gray-700 mb-1 flex items-center justify-between">
                    <span className="flex items-center gap-1">
                      <Lock className="w-3.5 h-3.5 text-gray-500" />
                      Mã PUC *
                    </span>
                    <span className="text-[9px] text-emerald-800 font-bold bg-emerald-100 px-1.5 py-0.5 rounded-full">
                      ✓ Đã duyệt
                    </span>
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={profile?.pucCode || profileForm.pucCode || 'VN-LDO-PUC-0849'}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-300 font-mono font-black text-[#10542C] bg-gray-100 cursor-not-allowed select-none"
                  />
                  <p className="text-[10px] text-gray-500 mt-1">
                    🔒 Áp cố định theo hồ sơ vùng trồng.
                  </p>
                </div>
              </div>

              {/* SẢN LƯỢNG & THỜI HẠN THU HOẠCH - FEFO */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Sản Lượng Dự Kiến Thu Hoạch (Ước tính kg) *</label>
                  <input
                    type="number"
                    required
                    min={100}
                    value={newLot.totalQuantity}
                    onChange={(e) => setNewLot({ ...newLot, totalQuantity: Number(e.target.value) })}
                    className={`w-full px-3 py-2 rounded-xl border font-bold ${
                      lotFormErrors.totalQuantity ? 'border-red-500 bg-red-50/30' : 'border-gray-300 focus:border-[#10542C]'
                    }`}
                  />
                  {lotFormErrors.totalQuantity && (
                    <p className="text-[11px] text-red-600 font-semibold mt-1">✕ {lotFormErrors.totalQuantity}</p>
                  )}
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Ngày Dự Kiến Thu Hoạch *</label>
                  <input
                    type="date"
                    required
                    value={newLot.harvestDate}
                    onChange={(e) => setNewLot({ ...newLot, harvestDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-gray-300 focus:outline-none focus:border-[#10542C]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Hạn Bảo Quản Tươi Ngon *</label>
                  <input
                    type="date"
                    required
                    value={newLot.expiryDate}
                    onChange={(e) => setNewLot({ ...newLot, expiryDate: e.target.value })}
                    className={`w-full px-3 py-2 rounded-xl border ${
                      lotFormErrors.expiryDate ? 'border-red-500 bg-red-50/30' : 'border-gray-300 focus:border-[#10542C]'
                    }`}
                  />
                  {lotFormErrors.expiryDate && (
                    <p className="text-[11px] text-red-600 font-semibold mt-1">✕ {lotFormErrors.expiryDate}</p>
                  )}
                </div>
              </div>

              {/* DẢI NHIỆT ĐỘ LẠNH & KHỐI AI COLD-CHAIN GỢI Ý */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block font-semibold text-gray-700">
                    Tiêu Chuẩn Chuỗi Lạnh (Cold-Chain Logistics)
                  </label>
                  <button
                    type="button"
                    onClick={handleApplyAiColdChain}
                    className="text-[11px] font-bold text-[#10542C] hover:text-emerald-800 flex items-center gap-1 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                    <span>AI Gợi Ý Nhiệt Độ Lại</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-gray-500 mb-1">Nhiệt Độ Lạnh Tối Thiểu (°C)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={newLot.minTemp}
                      onChange={(e) => setNewLot({ ...newLot, minTemp: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-xl border border-gray-300 font-mono font-bold focus:outline-none focus:border-[#10542C]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-gray-500 mb-1">Nhiệt Độ Lạnh Tối Đa (°C)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={newLot.maxTemp}
                      onChange={(e) => setNewLot({ ...newLot, maxTemp: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-xl border border-gray-300 font-mono font-bold focus:outline-none focus:border-[#10542C]"
                    />
                  </div>
                </div>

                {/* Hộp gợi ý AI Cold-Chain */}
                {aiTempAdvice ? (
                  <div className="p-3 bg-emerald-50/80 rounded-2xl border border-emerald-200 text-xs space-y-1 animate-fade-in">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#10542C] flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        AI Cold-Chain: {aiTempAdvice.categoryName}
                      </span>
                      <span className="text-[10px] font-bold bg-emerald-200 text-emerald-900 px-2 py-0.5 rounded-full">
                        Độ ẩm: {aiTempAdvice.humidity}
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-700 leading-relaxed">
                      💡 {aiTempAdvice.advice}
                    </p>
                  </div>
                ) : (
                  <div className="p-2.5 bg-gray-50 rounded-xl border border-dashed border-gray-200 text-[11px] text-gray-500 flex items-center gap-2">
                    <Info className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                    <span>Nhập tên nông sản phía trên (VD: Cà chua, Xà lách, Cà rốt...) để kích hoạt AI gợi ý dải nhiệt tự động.</span>
                  </div>
                )}
              </div>

              {/* HÌNH ẢNH MINH HỌA SẢN PHẨM: URL INTERNET HOẶC CHỌN TỆP TỪ MÁY */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block font-semibold text-gray-700">
                    Hình Ảnh Minh Họa Nông Sản Thực Tế *
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setLotImageTab('url')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                        lotImageTab === 'url' ? 'bg-[#10542C] text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                      }`}
                    >
                      🌐 URL Internet
                    </button>
                    <button
                      type="button"
                      onClick={() => setLotImageTab('upload')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                        lotImageTab === 'upload' ? 'bg-[#10542C] text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                      }`}
                    >
                      📁 Chọn Tệp (Choose File)
                    </button>
                  </div>
                </div>

                {lotImageTab === 'url' ? (
                  <input
                    type="text"
                    value={newLot.imageUrl}
                    onChange={(e) => {
                      setNewLot({ ...newLot, imageUrl: e.target.value });
                      if (lotFormErrors.imageUrl) {
                        setLotFormErrors((prev) => {
                          const copy = { ...prev };
                          delete copy.imageUrl;
                          return copy;
                        });
                      }
                    }}
                    placeholder="https://images.unsplash.com/..."
                    className={`w-full px-3 py-2 rounded-xl border focus:outline-none ${
                      lotFormErrors.imageUrl ? 'border-red-500 bg-red-50/30' : 'border-gray-300 focus:border-[#10542C]'
                    }`}
                  />
                ) : (
                  <div className="flex items-center gap-3">
                    <label className="px-4 py-2 bg-emerald-50 hover:bg-emerald-100 text-[#10542C] font-bold text-xs rounded-xl border border-emerald-300 cursor-pointer flex items-center gap-2">
                      <Upload className="w-4 h-4" />
                      <span>Chọn Ảnh Từ Máy Tính...</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleLotFileUpload}
                        className="hidden"
                      />
                    </label>
                    <span className="text-gray-500 text-[11px]">Hỗ trợ JPG, PNG, WEBP (tối đa 5MB)</span>
                  </div>
                )}
                {lotFormErrors.imageUrl && (
                  <p className="text-[11px] text-red-600 font-semibold">✕ {lotFormErrors.imageUrl}</p>
                )}

                {/* Khung xem trước ảnh sản phẩm */}
                {newLot.imageUrl && (
                  <div className="relative group max-w-sm rounded-2xl overflow-hidden border border-gray-200 shadow-2xs">
                    <img
                      src={newLot.imageUrl}
                      alt="Xem trước nông sản"
                      className="w-full h-36 object-cover"
                    />
                    <div className="absolute top-2 left-2 bg-black/60 backdrop-blur-xs text-white text-[10px] font-semibold px-2 py-0.5 rounded-md">
                      Ảnh minh họa trên Sàn B2B
                    </div>
                    <button
                      type="button"
                      onClick={() => setNewLot({ ...newLot, imageUrl: '' })}
                      className="absolute top-2 right-2 bg-red-600 hover:bg-red-700 text-white w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shadow-md cursor-pointer"
                      title="Xóa ảnh"
                    >
                      ✕
                    </button>
                  </div>
                )}
              </div>

              {/* TIER PRICING INPUTS */}
              <div className="p-3.5 bg-emerald-50/60 rounded-2xl border border-emerald-100 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <p className="font-bold text-emerald-900">Thiết Lập Bảng Giá Sỉ Phân Tầng (3 Bậc Số Lượng & Giá):</p>
                  <span className="text-[10px] text-emerald-800 font-semibold bg-emerald-100 px-2 py-0.5 rounded-full border border-emerald-200">
                    {detectAgriCategory(newLot.productName).label}: {detectAgriCategory(newLot.productName).description}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] text-gray-500 mb-1">Bậc 1: Mua từ (kg)</label>
                    <input
                      type="number"
                      value={newLot.tier1Min}
                      onChange={(e) => setNewLot({ ...newLot, tier1Min: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white"
                    />
                    <input
                      type="number"
                      placeholder="0"
                      value={newLot.tier1Price}
                      onFocus={(e) => {
                        if (Number(newLot.tier1Price) === 0) e.target.select();
                      }}
                      onChange={(e) => setNewLot({ ...newLot, tier1Price: e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)) })}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white mt-1 font-bold text-[#10542C]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-gray-500 mb-1">Bậc 2: Mua từ (kg)</label>
                    <input
                      type="number"
                      value={newLot.tier2Min}
                      onChange={(e) => setNewLot({ ...newLot, tier2Min: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white"
                    />
                    <input
                      type="number"
                      placeholder="0"
                      value={newLot.tier2Price}
                      onFocus={(e) => {
                        if (Number(newLot.tier2Price) === 0) e.target.select();
                      }}
                      onChange={(e) => setNewLot({ ...newLot, tier2Price: e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)) })}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white mt-1 font-bold text-[#10542C]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-gray-500 mb-1">Bậc 3: Mua từ (kg)</label>
                    <input
                      type="number"
                      value={newLot.tier3Min}
                      onChange={(e) => setNewLot({ ...newLot, tier3Min: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white"
                    />
                    <input
                      type="number"
                      placeholder="0"
                      value={newLot.tier3Price}
                      onFocus={(e) => {
                        if (Number(newLot.tier3Price) === 0) e.target.select();
                      }}
                      onChange={(e) => setNewLot({ ...newLot, tier3Price: e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)) })}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white mt-1 font-bold text-[#10542C]"
                    />
                  </div>
                </div>
                {(lotFormErrors.tierPrice || lotFormErrors.tierQty) && (
                  <p className="text-[11px] text-red-600 font-semibold mt-1">✕ {lotFormErrors.tierPrice || lotFormErrors.tierQty}</p>
                )}
              </div>

              {/* HÀNG NÚT THAO TÁC: LÀM MỚI, HỦY BỎ, CÔNG KHAI */}
              <div className="flex items-center justify-between pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={handleResetLotForm}
                  className="px-3.5 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl font-bold flex items-center gap-1.5 transition cursor-pointer text-xs"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-gray-500" />
                  <span>Làm Mới Form</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsLotModalOpen(false)}
                    className="px-4 py-2 border border-gray-200 rounded-xl text-gray-600 font-bold hover:bg-gray-50 cursor-pointer"
                  >
                    Hủy Bỏ
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingLot}
                    className="px-5 py-2 bg-[#10542C] hover:bg-emerald-800 disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {isSubmittingLot
                        ? 'Đang gửi...'
                        : editingLotId
                          ? 'Lưu Thay Đổi Lô Hàng'
                          : 'Gửi Duyệt & Mở Bán Sỉ B2B'}
                    </span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: COUNTER OFFER (VỪA CHO GÕ TAY VỪA CHO BẤM NÚT TĂNG/GIẢM +/-) ================= */}
      {counterModalRfq && (() => {
        const curPrice = Number(counterPrice) || 0;
        const curQty = Number(counterQty) || 0;
        const buyerTargetPrice = counterModalRfq.targetPrice || 0;
        const priceDiff = curPrice - buyerTargetPrice;
        const estTotal = curPrice * curQty;

        const adjustPrice = (delta: number) => {
          setCounterPrice((prev) => Math.max(1000, (Number(prev) || 0) + delta));
        };

        const adjustQty = (delta: number) => {
          setCounterQty((prev) => Math.max(50, (Number(prev) || 0) + delta));
        };

        return (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
            <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-7 space-y-4 shadow-2xl border border-emerald-100 text-xs">
              <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-emerald-100 text-[#10542C] flex items-center justify-center font-bold">
                    <Handshake className="w-4 h-4 text-[#10542C]" />
                  </div>
                  <div>
                    <h3 className="font-heading font-black text-sm text-[#10542C]">
                      Thương Lượng Lại Giá RFQ ({counterModalRfq.rfqCode})
                    </h3>
                    <p className="text-[11px] text-gray-500">
                      Đối tác: <strong>{counterModalRfq.buyerCompany || counterModalRfq.buyerName}</strong> · Lô: {counterModalRfq.productName}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCounterModalRfq(null)}
                  className="w-7 h-7 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-600 flex items-center justify-center font-bold cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {/* Thông tin chào mua ban đầu của Buyer */}
              <div className="grid grid-cols-2 gap-2 bg-gray-50 p-3 rounded-2xl border border-gray-100 text-xs">
                <div>
                  <span className="text-[10px] text-gray-500 block">Thương lái đề xuất ban đầu:</span>
                  <strong className="text-gray-900 font-mono text-sm">{formatVnd(buyerTargetPrice)}/kg</strong>
                </div>
                <div>
                  <span className="text-[10px] text-gray-500 block">Khối lượng thương lái hỏi mua:</span>
                  <strong className="text-gray-900 font-mono text-sm">{(counterModalRfq.requestedQuantity || 0).toLocaleString()} kg</strong>
                </div>
              </div>

              {/* 1. ĐIỀU CHỈNH ĐƠN GIÁ (NHẬP TỰ DO BÀN PHÍM + NÚT TĂNG/GIẢM +/-) */}
              <div className="space-y-2">
                <label className="block font-bold text-gray-800">
                  1. Đơn Giá Nhà Vườn Muốn Đề Xuất (VNĐ/kg):
                </label>

                {/* Input + Stepper +/- */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => adjustPrice(-500)}
                    className="w-10 h-10 rounded-2xl bg-gray-100 hover:bg-gray-200 active:scale-95 text-gray-700 font-black text-lg flex items-center justify-center transition border border-gray-200 cursor-pointer shrink-0"
                    title="Giảm 500 đ/kg"
                  >
                    −
                  </button>

                  <div className="relative flex-1">
                    <input
                      type="number"
                      min={1000}
                      step={100}
                      value={counterPrice}
                      onChange={(e) => setCounterPrice(e.target.value === '' ? 0 : Number(e.target.value))}
                      className="w-full px-3.5 py-2.5 bg-[#FAFBF9] border-2 border-emerald-200 rounded-2xl font-mono font-black text-[#10542C] text-center text-sm focus:outline-none focus:border-[#10542C] focus:bg-white transition"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400 pointer-events-none">
                      đ/kg
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => adjustPrice(500)}
                    className="w-10 h-10 rounded-2xl bg-[#10542C] hover:bg-[#0C3E20] active:scale-95 text-white font-black text-lg flex items-center justify-center transition shadow-xs cursor-pointer shrink-0"
                    title="Tăng 500 đ/kg"
                  >
                    +
                  </button>
                </div>

                {/* Nút bấm nhanh bước giá */}
                <div className="grid grid-cols-6 gap-1 pt-1">
                  {[
                    { label: '-2.000', val: -2000 },
                    { label: '-1.000', val: -1000 },
                    { label: '-500', val: -500 },
                    { label: '+500', val: 500 },
                    { label: '+1.000', val: 1000 },
                    { label: '+2.000', val: 2000 },
                  ].map((btn) => (
                    <button
                      key={btn.label}
                      type="button"
                      onClick={() => adjustPrice(btn.val)}
                      className={`py-1 rounded-xl text-[10px] font-bold transition cursor-pointer border ${
                        btn.val < 0
                          ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                          : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                      }`}
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 2. ĐIỀU CHỈNH KHỐI LƯỢNG (NHẬP TỰ DO BÀN PHÍM + NÚT TĂNG/GIẢM +/-) */}
              <div className="space-y-2">
                <label className="block font-bold text-gray-800">
                  2. Khối Lượng Có Thể Bán (kg):
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => adjustQty(-100)}
                    className="w-10 h-10 rounded-2xl bg-gray-100 hover:bg-gray-200 active:scale-95 text-gray-700 font-bold text-xs flex items-center justify-center transition border border-gray-200 cursor-pointer shrink-0"
                    title="Giảm 100 kg"
                  >
                    -100
                  </button>

                  <div className="relative flex-1">
                    <input
                      type="number"
                      min={50}
                      step={50}
                      value={counterQty}
                      onChange={(e) => setCounterQty(e.target.value === '' ? 0 : Number(e.target.value))}
                      className="w-full px-3.5 py-2.5 bg-[#FAFBF9] border rounded-2xl font-mono font-bold text-gray-800 text-center text-sm focus:outline-none focus:border-[#10542C] focus:bg-white transition"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400 pointer-events-none">
                      kg
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => adjustQty(100)}
                    className="w-10 h-10 rounded-2xl bg-gray-100 hover:bg-gray-200 active:scale-95 text-gray-700 font-bold text-xs flex items-center justify-center transition border border-gray-200 cursor-pointer shrink-0"
                    title="Tăng 100 kg"
                  >
                    +100
                  </button>
                </div>
              </div>

              {/* Bảng so sánh và tổng tiền tức thì */}
              <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-100 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-gray-600">Chênh lệch so với giá Buyer đề xuất:</span>
                  <strong
                    className={`font-mono font-bold ${
                      priceDiff > 0 ? 'text-emerald-700' : priceDiff < 0 ? 'text-rose-600' : 'text-gray-600'
                    }`}
                  >
                    {priceDiff > 0 ? `+${formatVnd(priceDiff)}` : formatVnd(priceDiff)} / kg
                  </strong>
                </div>
                <div className="flex justify-between pt-1 border-t border-emerald-200/60">
                  <span className="text-gray-700 font-semibold">Tổng giá trị đơn hàng mới:</span>
                  <strong className="text-[#10542C] font-mono font-black text-sm">
                    {formatVnd(estTotal)}
                  </strong>
                </div>
                <div className="flex justify-between text-[11px] text-emerald-800">
                  <span>Tiền cọc 30% bảo chứng thương lái sẽ nộp:</span>
                  <strong className="font-mono">{formatVnd(Math.round(estTotal * 0.3))}</strong>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setCounterModalRfq(null)}
                  className="px-4 py-2 border border-gray-200 rounded-xl font-bold text-gray-600 hover:bg-gray-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={!curPrice || curPrice <= 0 || !curQty || curQty <= 0}
                  onClick={handleCounterRfq}
                  className="px-5 py-2.5 bg-[#10542C] text-white rounded-xl font-bold shadow-md hover:bg-emerald-800 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Gửi Mức Giá Mới Tới Thương Lái</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ================= MODAL: REJECT REASON ================= */}
      {rejectModalRfq && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-xl text-xs">
            <h3 className="font-heading font-bold text-sm text-red-600">
              Từ Chối Yêu Cầu Báo Giá ({rejectModalRfq.rfqCode})
            </h3>
            <p className="text-gray-600">Vui lòng cung cấp lý do từ chối để hệ thống phản hồi thương lái:</p>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              className="w-full p-3 rounded-xl border border-gray-300"
            />
            <div className="flex items-center justify-end gap-2">
              <button type="button"
                onClick={() => setRejectModalRfq(null)}
                className="px-3.5 py-1.5 border border-gray-200 rounded-xl font-bold text-gray-600 cursor-pointer"
              >
                Hủy
              </button>
              <button type="button"
                onClick={handleRejectRfq}
                className="px-4 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-xl font-bold shadow-xs cursor-pointer"
              >
                Xác Nhận Từ Chối
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: XEM CHI TIẾT BÁO GIÁ ĐÀM PHÁN B2B PHÍA NHÀ VƯỜN ================= */}
      {viewingFarmerRfqModal && (() => {
        const rfq =
          rfqs.find(
            (r) =>
              r.id === viewingFarmerRfqModal.id ||
              (r.rfqCode && viewingFarmerRfqModal.rfqCode && r.rfqCode === viewingFarmerRfqModal.rfqCode)
          ) || viewingFarmerRfqModal;
        const shippingMeta = getShippingMethodLabel(rfq.shippingOption);
        const estTotal = (rfq.requestedQuantity || 0) * (rfq.targetPrice || 0);
        const isWaiting = isRfqWaitingForFarmer(rfq.status) && !isRfqExpiredAt(rfq.expiresAt, rfq.createdAt, rfq.status);
        const statusMeta = getRfqStatusMeta(
          isRfqExpiredAt(rfq.expiresAt, rfq.createdAt, rfq.status) ? 'EXPIRED' : rfq.status,
          'FARMER'
        );

        return (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150">
            <div className="bg-white rounded-3xl max-w-2xl w-full p-6 sm:p-7 space-y-5 shadow-2xl border border-emerald-100 max-h-[92vh] overflow-y-auto">
              {/* Header */}
              <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-[#10542C] flex items-center justify-center font-bold shrink-0">
                    <FileText className="w-5 h-5 text-[#10542C]" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-black text-white bg-[#10542C] px-2.5 py-0.5 rounded-lg">
                        {rfq.rfqCode}
                      </span>
                      <span className={`text-xs font-bold px-2.5 py-0.5 rounded-lg ${statusMeta.className}`}>
                        {statusMeta.label}
                      </span>
                    </div>
                    <h3 className="font-heading font-black text-base sm:text-lg text-gray-900 mt-1">
                      Chi Tiết Đề Xuất Thu Mua Sỉ Nông Sản
                    </h3>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingFarmerRfqModal(null)}
                  className="w-8 h-8 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-500 hover:text-gray-800 flex items-center justify-center font-bold cursor-pointer text-base transition"
                >
                  ✕
                </button>
              </div>

              {/* Thông tin Bên Mua (Buyer / Thương Lái) */}
              <div className="bg-gray-50/80 rounded-2xl p-4 border border-gray-100 space-y-2.5 text-xs sm:text-sm">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-800">
                  <Building2 className="w-4 h-4 text-emerald-700" />
                  <span>Thông Tin Bên Thu Mua (Khách Hàng B2B)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <span className="text-gray-500 text-xs block">Đơn vị / Doanh nghiệp:</span>
                    <strong className="text-gray-900 font-bold block">{rfq.buyerCompany || 'Vựa Nông Sản B2B'}</strong>
                  </div>
                  <div>
                    <span className="text-gray-500 text-xs block">Đại diện & Liên hệ:</span>
                    <div className="flex items-center gap-2 flex-wrap mt-0.5">
                      <strong className="text-gray-900 font-bold">{rfq.buyerName}</strong>
                      <span className="text-gray-400">•</span>
                      <span className="text-gray-500 text-xs font-semibold">SĐT:</span>
                      {rfq.depositStatus === 'PAID' || rfq.depositStatus === 'DEPOSITED' || rfq.depositStatus === 'DEPOSIT_PAID' ? (
                        <strong className="font-mono text-gray-900 font-bold">{rfq.buyerPhone}</strong>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-semibold text-amber-800 bg-amber-50 px-2.5 py-0.5 rounded-md border border-amber-200 text-xs" title="Bảo mật giao dịch: Số điện thoại chỉ hiển thị sau khi đối tác thanh toán cọc bảo chứng Escrow">
                          <Lock className="w-3 h-3 text-amber-600" />
                          <span>•••••••••• (Hiện sau khi cọc)</span>
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-gray-500 text-xs block">Địa chỉ kho nhận hàng thực tế của Buyer:</span>
                    <div className="flex items-start gap-1.5 mt-0.5">
                      <MapPin className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                      <p className="text-gray-900 font-semibold break-words leading-relaxed">
                        {rfq.hubLocation || 'Theo thỏa thuận hợp đồng điều phối chuỗi lạnh'}
                      </p>
                    </div>
                  </div>
                  <div>
                    <span className="text-gray-500 text-xs block">Ngày giao hàng mong muốn:</span>
                    <div className="flex items-center gap-1.5 mt-0.5 font-bold text-gray-900 font-mono">
                      <Calendar className="w-3.5 h-3.5 text-emerald-700" />
                      <span>{formatDateVi(rfq.deliveryDate)}</span>
                    </div>
                  </div>
                  <div>
                    <span className="text-gray-500 text-xs block">Thời điểm gửi báo giá:</span>
                    <div className="flex items-center gap-1.5 mt-0.5 text-xs text-gray-700 font-medium">
                      <Clock className="w-3.5 h-3.5 text-gray-400" />
                      <span>{formatDateVi(rfq.createdAt)}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Chi Tiết Đơn Hàng & Giá Cả */}
              <div className="bg-emerald-50/40 rounded-2xl p-4 border border-emerald-100 space-y-3 text-xs sm:text-sm">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#10542C]">
                    <Sprout className="w-4 h-4 text-emerald-700" />
                    <span>Lô Nông Sản & Mức Giá Đàm Phán</span>
                  </div>
                  <span className="font-mono text-xs font-bold text-[#10542C] bg-white px-2.5 py-1 rounded-md border border-emerald-200">
                    {rfq.harvestLotCode || 'Lô thu hoạch'}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
                  <div>
                    <span className="text-gray-500 text-xs block">Tên nông sản:</span>
                    <strong className="text-gray-900 font-bold text-sm sm:text-base">{rfq.productName}</strong>
                  </div>
                  <div>
                    <span className="text-gray-500 text-xs block">Sản lượng đặt mua:</span>
                    <strong className="text-emerald-800 font-black text-sm sm:text-base font-mono">
                      {(rfq.requestedQuantity || 0).toLocaleString()} kg
                    </strong>
                  </div>
                  <div>
                    <span className="text-gray-500 text-xs block">Đơn giá Buyer đề xuất:</span>
                    <strong className="text-[#10542C] font-black text-sm sm:text-base font-mono">
                      {formatVnd(rfq.targetPrice || 0)} / kg
                    </strong>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-emerald-200/60 flex items-center justify-between">
                  <span className="text-gray-600 font-medium text-xs">Tổng giá trị đơn hàng sơ bộ:</span>
                  <span className="text-base sm:text-lg font-black text-[#10542C] font-mono">
                    {formatVnd(estTotal)}
                  </span>
                </div>

                {rfq.counterPrice && (
                  <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-900">
                    <span className="font-bold block mb-0.5">Lịch sử đề xuất gần nhất của Nhà Vườn:</span>
                    <span>
                      Giá chào lại: <strong>{formatVnd(rfq.counterPrice)}/kg</strong> cho sản lượng{' '}
                      <strong>{(rfq.counterQuantity || 0).toLocaleString()} kg</strong>.
                    </span>
                  </div>
                )}

                {rfq.notes && (
                  <div className="p-3 bg-white rounded-xl border border-emerald-200 text-xs text-gray-800">
                    <span className="font-bold text-[#10542C] block mb-0.5">Ghi chú / Yêu cầu từ Thương lái:</span>
                    <p className="whitespace-pre-line leading-relaxed">{rfq.notes}</p>
                  </div>
                )}
              </div>

              {/* Phương Thức Vận Chuyển Chuỗi Lạnh & HoNa QC */}
              <div className="bg-sky-50/50 rounded-2xl p-4 border border-sky-100 space-y-2.5 text-xs sm:text-sm">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-900">
                  <Truck className="w-4 h-4 text-sky-700" />
                  <span>Phương Thức Vận Chuyển Chuỗi Lạnh HoNa Fresh</span>
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 bg-sky-600 text-white font-bold rounded-lg text-xs">
                      {shippingMeta.title.split(':')[0] || 'PA2'}
                    </span>
                    <strong className="text-sky-950 font-bold">{shippingMeta.title}</strong>
                  </div>
                  <p className="text-gray-600 text-xs leading-relaxed pl-1">
                    {shippingMeta.badge || 'Quy chuẩn bảo quản lạnh HoNa Fresh'}
                  </p>
                </div>
                <div className="pt-2 border-t border-sky-100 flex items-center justify-between text-xs text-sky-950">
                  <span>Quy chế bảo chứng hợp đồng (Escrow):</span>
                  <span className="font-bold text-emerald-800">
                    {String(rfq.shippingOption || '').includes('farm_pickup') || String(rfq.shippingOption || '').includes('BUYER')
                      ? 'Tất toán 100% trước khi xuất kho'
                      : 'Ký quỹ 30% bảo chứng sàn HoNa'}
                  </span>
                </div>
              </div>

              {/* Lời Nhắn & Ghi Chú Từ Bên Mua */}
              {rfq.notes && (
                <div className="bg-amber-50/40 rounded-2xl p-3.5 border border-amber-200/60 text-xs">
                  <span className="font-bold text-amber-900 block mb-1">Ghi chú & Yêu cầu từ Bên Mua:</span>
                  <p className="text-gray-700 italic bg-white p-2.5 rounded-xl border border-amber-100 leading-relaxed">
                    "{rfq.notes}"
                  </p>
                </div>
              )}

              {/* Actions Footer */}
              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-gray-100 flex-wrap">
                <button
                  type="button"
                  onClick={() => setViewingFarmerRfqModal(null)}
                  className="px-5 py-2.5 border border-gray-300 rounded-xl font-bold text-gray-700 hover:bg-gray-50 cursor-pointer text-xs sm:text-sm transition"
                >
                  Đóng
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const target = viewingFarmerRfqModal;
                    setViewingFarmerRfqModal(null);
                    setActiveChatRfq(target);
                  }}
                  className="px-4 py-2.5 border border-sky-300 text-sky-900 bg-sky-50 hover:bg-sky-100 text-xs sm:text-sm font-bold rounded-xl transition flex items-center gap-1.5 cursor-pointer shadow-2xs"
                  title="Mở phòng chat realtime đàm phán với khách mua"
                >
                  <MessageSquare className="w-4 h-4 text-sky-700" />
                  <span>Nhắn Tin Với Khách Mua</span>
                </button>

                {isWaiting && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const target = viewingFarmerRfqModal;
                        setViewingFarmerRfqModal(null);
                        setRejectModalRfq(target);
                      }}
                      className="px-4 py-2.5 border border-red-200 text-red-600 hover:bg-red-50 text-xs sm:text-sm font-bold rounded-xl transition cursor-pointer"
                    >
                      Từ Chối
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const target = viewingFarmerRfqModal;
                        setViewingFarmerRfqModal(null);
                        setCounterModalRfq(target);
                        setCounterPrice(target.targetPrice);
                        setCounterQty(target.requestedQuantity);
                      }}
                      className="px-4 py-2.5 border border-[#10542C] text-[#10542C] hover:bg-emerald-50 text-xs sm:text-sm font-bold rounded-xl transition cursor-pointer"
                    >
                      Thương Lượng Lại
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const target = viewingFarmerRfqModal;
                        setViewingFarmerRfqModal(null);
                        handleAcceptRfq(target.id);
                      }}
                      className="px-5 py-2.5 bg-[#10542C] hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Chấp Thuận & Ký HĐ</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* ================= MODAL: XEM CHỨNG TỪ THUẾ (BẢNG KÊ 01/TNDN & HÓA ĐƠN KCT) ================= */}
      {viewingTaxSettlementId && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-4xl w-full h-[92vh] flex flex-col overflow-hidden shadow-2xl">
            {/* Modal Header */}
            <div className="p-4 bg-[#10542C] text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <FileText className="w-5 h-5 text-emerald-400" />
                <div>
                  <h3 className="font-heading font-bold text-sm">
                    {taxDocType === '01_TNDN'
                      ? 'Bảng Kê Thu Mua Nông Sản Mẫu 01/TNDN (Thông tư 78/2021/TT-BTC)'
                      : 'Hóa Đơn Bán Hàng Nông Sản Điện Tử (Đối tượng KCT - Không chịu thuế GTGT)'}
                  </h3>
                  <span className="text-[11px] text-emerald-200">
                    Số chứng từ: <strong>{currentTaxSettlement?.settlementCode}</strong> • Bảo chứng bởi Sàn HoNa Fresh
                  </span>
                </div>
              </div>

              {/* Actions Header */}
              <div className="flex items-center gap-2">
                {/* Switch Document Type Tabs */}
                <div className="bg-emerald-900/60 p-0.5 rounded-lg flex text-xs">
                  <button
                    type="button"
                    onClick={() => setTaxDocType('01_TNDN')}
                    className={`px-3 py-1 rounded-md font-bold transition-all cursor-pointer ${
                      taxDocType === '01_TNDN' ? 'bg-white text-[#10542C]' : 'text-emerald-200 hover:text-white'
                    }`}
                  >
                    Mẫu 01/TNDN
                  </button>
                  <button
                    type="button"
                    onClick={() => setTaxDocType('INVOICE_KCT')}
                    className={`px-3 py-1 rounded-md font-bold transition-all cursor-pointer ${
                      taxDocType === 'INVOICE_KCT' ? 'bg-white text-[#10542C]' : 'text-emerald-200 hover:text-white'
                    }`}
                  >
                    Hóa Đơn KCT
                  </button>
                </div>

                <a
                  href={
                    taxDocType === '01_TNDN'
                      ? getPdf01TndnUrl(currentTaxSettlement?.id || 1)
                      : getInvoiceKctUrl(currentTaxSettlement?.id || 1)
                  }
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-600 text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                  title="Mở link trực tiếp từ backend"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Mở Tab Mới</span>
                </a>

                <button type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 bg-white text-[#10542C] hover:bg-emerald-50 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> In
                </button>
                <button type="button"
                  onClick={() => setViewingTaxSettlementId(null)}
                  className="text-white hover:text-gray-300 font-bold px-2 text-base cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Modal Body: Document Viewer */}
            <div className="flex-1 bg-white p-6 sm:p-10 overflow-y-auto text-xs text-black space-y-6 print:p-0">
              {taxDocType === '01_TNDN' ? (
                <>
                  {/* Quốc hiệu tiêu ngữ */}
                  <div className="text-center space-y-1 border-b pb-4">
                    <p className="font-bold uppercase tracking-wider text-sm">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</p>
                    <p className="italic font-medium">Độc lập - Tự do - Hạnh phúc</p>
                    <div className="w-32 h-[1px] bg-black mx-auto mt-1" />
                  </div>

                  {/* Tiêu đề bảng kê */}
                  <div className="text-center space-y-1">
                    <h2 className="text-base sm:text-lg font-black uppercase text-[#10542C]">
                      BẢNG KÊ THU MUA HÀNG HÓA NÔNG SẢN KHÔNG CÓ HÓA ĐƠN
                    </h2>
                    <p className="italic text-gray-700">
                      (Mẫu số 01/TNDN - Ban hành kèm theo Thông tư số 78/2021/TT-BTC của Bộ Tài chính)
                    </p>
                    <p className="font-mono text-gray-600 text-[11px]">
                      Mã chứng từ: <strong>{currentTaxSettlement?.settlementCode}</strong> • Ngày lập: {currentTaxSettlement?.paidAt?.slice(0, 10) || '28/10/2026'}
                    </p>
                  </div>

                  {/* Thông tin bên mua và bên bán */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-gray-50 p-4 rounded-xl border border-gray-200">
                    <div className="space-y-1">
                      <p className="font-bold text-emerald-950 uppercase">Đơn vị thu mua bảo chứng (Bên Mua):</p>
                      <p><strong>CÔNG TY CỔ PHẦN NÔNG SẢN SỈ B2B HONA FRESH</strong></p>
                      <p>Mã số thuế: <strong>0318992019</strong></p>
                      <p>Địa chỉ: Tầng 6, Innovation Hub, Khu Công Nghệ Cao, TP. Thủ Đức, TP. Hồ Chí Minh</p>
                    </div>
                    <div className="space-y-1">
                      <p className="font-bold text-emerald-950 uppercase">Người bán nông sản trực tiếp:</p>
                      <p>Họ tên / HTX: <strong>{sanitizeVietnamese(profile?.farmName || currentTaxSettlement?.bankAccountName || 'HTX Nông Nghiệp Đà Lạt GAP')}</strong></p>
                      <p>Mã số vùng trồng (PUC): <strong className="font-mono text-[#10542C]">{profile?.pucCode || 'VN-LDO-PUC-0849'}</strong></p>
                      <p>Số CCCD / MST: <strong>{profile?.idCardNumber || profile?.taxCode || '049088019284'}</strong></p>
                      <p>Địa chỉ vườn trồng: {sanitizeVietnamese(profile?.location || 'Tiểu khu 158, Phường 8, TP. Đà Lạt, Tỉnh Lâm Đồng')}</p>
                    </div>
                  </div>

                  {/* Bảng chi tiết nông sản */}
                  <table className="w-full border-collapse border border-gray-300 text-center">
                    <thead>
                      <tr className="bg-gray-100 font-bold">
                        <th className="border border-gray-300 p-2">STT</th>
                        <th className="border border-gray-300 p-2 text-left">Tên Nông Sản Thu Mua</th>
                        <th className="border border-gray-300 p-2">ĐVT</th>
                        <th className="border border-gray-300 p-2">Sản Lượng QC Đạt</th>
                        <th className="border border-gray-300 p-2">Đơn Giá Chốt</th>
                        <th className="border border-gray-300 p-2 text-right">Thành Tiền (VNĐ)</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td className="border border-gray-300 p-2">1</td>
                        <td className="border border-gray-300 p-2 text-left font-bold">{currentTaxSettlement?.productName}</td>
                        <td className="border border-gray-300 p-2">kg</td>
                        <td className="border border-gray-300 p-2 font-bold">{Number(currentTaxSettlement?.qualifiedWeight || 0).toLocaleString()}</td>
                        <td className="border border-gray-300 p-2">{formatVnd(currentTaxSettlement?.unitPrice)}</td>
                        <td className="border border-gray-300 p-2 text-right font-bold">{formatVnd(currentTaxSettlement?.grossAmount)}</td>
                      </tr>
                      <tr className="bg-gray-50">
                        <td colSpan={5} className="border border-gray-300 p-2 text-right font-semibold">Tổng giá trị tiền hàng:</td>
                        <td className="border border-gray-300 p-2 text-right font-bold">{formatVnd(currentTaxSettlement?.grossAmount)}</td>
                      </tr>
                      <tr className="text-red-700 bg-red-50/50">
                        <td colSpan={5} className="border border-gray-300 p-2 text-right">Khấu trừ phí nền tảng Sàn ({currentTaxSettlement?.platformFeePercent}%):</td>
                        <td className="border border-gray-300 p-2 text-right font-bold">- {formatVnd(currentTaxSettlement?.platformFee)}</td>
                      </tr>
                      {(() => {
                        const vatDiff = Math.max(
                          0,
                          Number(currentTaxSettlement?.grossAmount || 0) -
                            Number(currentTaxSettlement?.platformFee || 0) -
                            Number(currentTaxSettlement?.payoutAmount || 0)
                        );
                        return vatDiff > 0 ? (
                          <tr className="text-red-700 bg-red-50/30">
                            <td colSpan={5} className="border border-gray-300 p-2 text-right">Thuế GTGT trên phí dịch vụ sàn:</td>
                            <td className="border border-gray-300 p-2 text-right font-bold">- {formatVnd(vatDiff)}</td>
                          </tr>
                        ) : null;
                      })()}
                      <tr className="bg-emerald-50 text-emerald-950 font-bold text-sm">
                        <td colSpan={5} className="border border-gray-300 p-2.5 text-right uppercase">SỐ TIỀN THỰC CHI TRẢ VỀ TÀI KHOẢN NÔNG DÂN:</td>
                        <td className="border border-gray-300 p-2.5 text-right font-black text-[#10542C]">{formatVnd(currentTaxSettlement?.payoutAmount)}</td>
                      </tr>
                    </tbody>
                  </table>

                  <p className="italic text-gray-700">
                    Phương thức chi trả: Chuyển khoản ngân hàng <strong>{currentTaxSettlement?.bankName}</strong> • STK: <strong>{currentTaxSettlement?.bankAccount}</strong> • Mã giao dịch: <strong>{currentTaxSettlement?.bankReference}</strong>
                  </p>

                  {/* Chữ ký hai bên */}
                  <div className="grid grid-cols-2 pt-8 text-center">
                    <div className="space-y-16">
                      <p className="font-bold uppercase">NGƯỜI BÁN NÔNG SẢN</p>
                      <p className="font-bold">{sanitizeVietnamese(profile?.farmName || currentTaxSettlement?.bankAccountName || 'Đại diện Hộ Nông Dân')}</p>
                    </div>
                    <div className="space-y-16">
                      <p className="font-bold uppercase">ĐẠI DIỆN SÀN HONA FRESH B2B</p>
                      <p className="font-bold">HoNa Fresh B2B Platform (Đã ký điện tử)</p>
                    </div>
                  </div>
                </>
              ) : (
                /* Hóa đơn KCT cho Hợp tác xã */
                <>
                  <div className="text-center space-y-1 border-b pb-4">
                    <h3 className="font-bold uppercase text-base text-[#10542C]">{sanitizeVietnamese(profile?.farmName || 'HTX NÔNG NGHIỆP ĐÀ LẠT GAP')}</h3>
                    <p className="text-gray-600">Địa chỉ: {sanitizeVietnamese(profile?.location || 'Tiểu khu 158, Phường 8, TP. Đà Lạt, Tỉnh Lâm Đồng')}</p>
                    <p>Mã số thuế: <strong>{profile?.taxCode || '5801459201'}</strong> | Hotline: 0988.100.222</p>
                    <div className="w-40 h-[1px] bg-[#10542C] mx-auto mt-2" />
                  </div>

                  <div className="flex justify-between items-center text-xs">
                    <div>
                      <span>Ký hiệu mẫu số: <strong>1C26TND</strong></span><br />
                      <span>Ký hiệu hóa đơn: <strong>C26MHD</strong></span>
                    </div>
                    <div className="text-right">
                      <span>Số hóa đơn: <strong className="text-red-600 text-sm">{currentTaxSettlement?.settlementCode.replace('STL-', 'HD-KCT-')}</strong></span><br />
                      <span>Ngày lập: <strong>{currentTaxSettlement?.paidAt?.slice(0, 10) || '28/10/2026'}</strong></span>
                    </div>
                  </div>

                  <div className="text-center">
                    <h2 className="text-base sm:text-lg font-black uppercase text-[#10542C]">
                      HÓA ĐƠN BÁN HÀNG NÔNG SẢN (ĐỐI TƯỢNG KCT)
                    </h2>
                    <p className="italic text-gray-600">
                      (Nghị định 123/2020/NĐ-CP & Thông tư 78/2021/TT-BTC - Đối tượng không chịu thuế GTGT)
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-gray-50 p-4 rounded-xl border border-gray-200">
                    <div className="space-y-1">
                      <p className="font-bold text-gray-900">Đơn vị bán hàng:</p>
                      <p><strong>{profile?.farmName || 'HTX NÔNG NGHIỆP ĐÀ LẠT GAP'}</strong></p>
                      <p>Mã vùng trồng (PUC): <strong className="font-mono text-[#10542C]">{profile?.pucCode || 'VN-LDO-PUC-0849'}</strong></p>
                    </div>
                    <div className="space-y-1">
                      <p className="font-bold text-gray-900">Đơn vị thu mua / Sàn bảo chứng:</p>
                      <p><strong>CÔNG TY CỔ PHẦN NÔNG SẢN SỈ B2B HONA FRESH</strong></p>
                      <p>Hợp đồng tham chiếu: <strong>{currentTaxSettlement?.contractCode}</strong></p>
                    </div>
                  </div>

                  <table className="w-full border-collapse border border-gray-300 text-center">
                    <thead>
                      <tr className="bg-gray-100 font-bold">
                        <th className="border border-gray-300 p-2">STT</th>
                        <th className="border border-gray-300 p-2 text-left">Tên Hàng Hóa Nông Sản</th>
                        <th className="border border-gray-300 p-2">ĐVT</th>
                        <th className="border border-gray-300 p-2">Số Lượng QC</th>
                        <th className="border border-gray-300 p-2">Đơn Giá</th>
                        <th className="border border-gray-300 p-2 text-right">Thành Tiền (VNĐ)</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td className="border border-gray-300 p-2">1</td>
                        <td className="border border-gray-300 p-2 text-left font-bold">
                          {currentTaxSettlement?.productName}
                          <br /><small className="text-gray-500 font-normal">(Nông sản trồng trọt sơ chế chưa chế biến - KCT)</small>
                        </td>
                        <td className="border border-gray-300 p-2">kg</td>
                        <td className="border border-gray-300 p-2 font-bold">{Number(currentTaxSettlement?.qualifiedWeight || 0).toLocaleString()}</td>
                        <td className="border border-gray-300 p-2">{formatVnd(currentTaxSettlement?.unitPrice)}</td>
                        <td className="border border-gray-300 p-2 text-right font-bold">{formatVnd(currentTaxSettlement?.grossAmount)}</td>
                      </tr>
                      <tr>
                        <td colSpan={5} className="border border-gray-300 p-2 text-right font-semibold">Thuế suất GTGT:</td>
                        <td className="border border-gray-300 p-2 text-right font-bold text-emerald-800">KCT (Không chịu thuế)</td>
                      </tr>
                      <tr>
                        <td colSpan={5} className="border border-gray-300 p-2 text-right">Khấu trừ phí sàn ({currentTaxSettlement?.platformFeePercent ?? 2.5}%):</td>
                        <td className="border border-gray-300 p-2 text-right font-bold text-red-600">- {formatVnd(currentTaxSettlement?.platformFee)}</td>
                      </tr>
                      {(() => {
                        const vatDiff = Math.max(
                          0,
                          Number(currentTaxSettlement?.grossAmount || 0) -
                            Number(currentTaxSettlement?.platformFee || 0) -
                            Number(currentTaxSettlement?.payoutAmount || 0)
                        );
                        return vatDiff > 0 ? (
                          <tr>
                            <td colSpan={5} className="border border-gray-300 p-2 text-right">Thuế GTGT trên phí dịch vụ sàn:</td>
                            <td className="border border-gray-300 p-2 text-right font-bold text-red-600">- {formatVnd(vatDiff)}</td>
                          </tr>
                        ) : null;
                      })()}
                      <tr className="bg-emerald-50 font-bold text-sm">
                        <td colSpan={5} className="border border-gray-300 p-2.5 text-right uppercase text-[#10542C]">TỔNG TIỀN THỰC NHẬN:</td>
                        <td className="border border-gray-300 p-2.5 text-right font-black text-[#10542C]">{formatVnd(currentTaxSettlement?.payoutAmount)}</td>
                      </tr>
                    </tbody>
                  </table>

                  <div className="grid grid-cols-2 pt-6 text-center">
                    <div className="space-y-14">
                      <p className="font-bold uppercase">NGƯỜI MUA HÀNG</p>
                      <p className="font-bold">Đại diện Thương lái (Đã ký số)</p>
                    </div>
                    <div className="space-y-4">
                      <p className="font-bold uppercase">NGƯỜI BÁN HÀNG (HỢP TÁC XÃ)</p>
                      <div className="p-3 border-2 border-dashed border-[#10542C] rounded-xl text-left text-[11px] text-[#10542C] font-mono bg-emerald-50/50 inline-block">
                        ✓ CHỮ KÝ SỐ HỢP CHUẨN CKS<br />
                        Ký bởi: {profile?.farmName || 'HTX NÔNG NGHIỆP ĐÀ LẠT GAP'}<br />
                        MST: {profile?.taxCode || '5801459201'}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
      {/* ================= MODAL: XEM VĂN BẢN HỢP ĐỒNG B2B ĐIỆN TỬ 3 BÊN ================= */}
      <B2bContractViewModal
        isOpen={Boolean(viewingContractModal)}
        contract={viewingContractModal}
        onClose={() => setViewingContractModal(null)}
      />

      {/* ================= MODAL: THEO DÕI LỘ TRÌNH GPS TÀI XẾ ================= */}
      {liveTrackingContract && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-3xl rounded-3xl p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Theo Dõi Lộ Trình Giao Hàng GPS — {liveTrackingContract.contractCode || liveTrackingContract.contract_code}
                </h3>
                <p className="text-xs text-slate-500">
                  Vị trí GPS xe tải lạnh được đồng bộ trực tiếp từ thiết bị tài xế HoNa Express
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLiveTrackingContract(null)}
                className="p-1.5 rounded-full hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ContractLiveTrackingMap contract={liveTrackingContract} height={380} />
          </div>
        </div>
      )}

      {/* ================= MODAL: ĐIỀU CHỈNH SẢN LƯỢNG CÒN LẠI ================= */}
      {editingRemainingLot && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveRemainingWeight}
            className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-[#EAECE8] space-y-4"
          >
            <div className="flex items-start justify-between gap-3 border-b border-gray-100 pb-3">
              <div>
                <h3 className="font-heading font-black text-base text-[#10542C]">
                  Điều Chỉnh Sản Lượng Còn Lại
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Lô <strong className="font-mono text-gray-800">{editingRemainingLot.lotCode}</strong> · {editingRemainingLot.productName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingRemainingLot(null)}
                className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500 cursor-pointer"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-[#F9F9F5] rounded-2xl p-3.5 border border-[#EAECE8] text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-gray-600">Sản lượng dự kiến thu hoạch:</span>
                <strong className="text-gray-900">
                  {(editingRemainingLot.totalQuantity ?? editingRemainingLot.totalWeightKg ?? 0).toLocaleString()} {editingRemainingLot.unit || 'kg'}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Sản lượng còn lại hiện tại:</span>
                <strong className="text-[#10542C]">
                  {(editingRemainingLot.remainingQuantity ?? editingRemainingLot.availableWeightKg ?? 0).toLocaleString()} {editingRemainingLot.unit || 'kg'}
                </strong>
              </div>
            </div>

            <div className="space-y-1.5 text-xs">
              <label className="block font-bold text-gray-700">
                Sản lượng còn lại thực tế trên sàn ({editingRemainingLot.unit || 'kg'}) *
              </label>
              <input
                type="number"
                min={0}
                max={Number(editingRemainingLot.totalQuantity ?? editingRemainingLot.totalWeightKg ?? 999999)}
                step="any"
                required
                value={remainingWeightInput}
                onChange={(e) => setRemainingWeightInput(e.target.value)}
                className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm font-bold text-[#10542C] focus:outline-none focus:border-[#10542C]"
              />
              <p className="text-[11px] text-gray-500">
                Cập nhật khi nhà vườn đã bán bớt sản lượng bên ngoài sàn HoNa. Nhập 0 để đánh dấu lô đã hết hàng (`SOLD_OUT`).
              </p>
            </div>

            {remainingError && (
              <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                {remainingError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setEditingRemainingLot(null)}
                className="px-4 py-2 rounded-xl border border-gray-300 text-gray-700 text-xs font-bold hover:bg-gray-50 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={savingRemaining}
                className="px-5 py-2 rounded-xl bg-[#10542C] hover:bg-[#0B3D1F] disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
              >
                {savingRemaining ? 'Đang lưu...' : 'Lưu Sản Lượng Còn Lại'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================= MODAL: CHAT REALTIME B2B (REDIS CACHE & DATABASE) ================= */}
      {cancelModalContract && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-rose-100 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-heading font-black text-base text-rose-800 flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-rose-600" />
                <span>Yêu Cầu Hủy Hợp Đồng {cancelModalContract.contractCode}</span>
              </h3>
              <button type="button" onClick={() => setCancelModalContract(null)} className="text-gray-400 hover:text-gray-700 cursor-pointer">✕</button>
            </div>
            <p className="text-xs text-gray-600 leading-relaxed">
              Yêu cầu hủy hợp đồng từ phía Nhà vườn sẽ được gửi qua <strong>Khiếu nại sự cố</strong> để Admin / Quản lý kho tiếp nhận xử lý và <strong>hoàn 100% tiền cọc</strong> lại cho Thương lái.
            </p>
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1.5">Lý do yêu cầu hủy hợp đồng *</label>
              <textarea
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Nhập rõ lý do / sự cố tại vườn..."
                className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-xs focus:outline-none focus:border-rose-500"
              />
            </div>
            <div className="flex gap-2 justify-end pt-1">
              <button
                type="button"
                onClick={() => setCancelModalContract(null)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-600 hover:bg-gray-50 cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={submittingCancel || !cancelReason.trim()}
                onClick={async () => {
                  setSubmittingCancel(true);
                  try {
                    await requestFarmerContractCancelApi(Number(cancelModalContract.id), cancelReason.trim());
                    setSyncNotice(`Đã gửi yêu cầu hủy hợp đồng ${cancelModalContract.contractCode} tới Ban Quản Trị.`);
                    setTimeout(() => setSyncNotice(''), 5000);
                    setCancelModalContract(null);
                    debouncedLoadPortalData();
                  } catch (err: any) {
                    alert(err?.message || 'Không thể gửi yêu cầu hủy hợp đồng.');
                  } finally {
                    setSubmittingCancel(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
              >
                {submittingCancel ? 'Đang gửi...' : 'Gửi Yêu Cầu Hủy'}
              </button>
            </div>
          </div>
        </div>
      )}

      <B2BChatModal
        isOpen={Boolean(activeChatRfq)}
        onClose={() => {
          if (activeChatRfq?.rfqCode) {
            markChatAsRead(activeChatRfq.rfqCode);
          }
          setActiveChatRfq(null);
        }}
        rfq={activeChatRfq}
        currentUser={{
          id: profile?.id || 1,
          name: profile?.farmName || profile?.fullName || 'Nhà Vườn VietGAP',
          role: 'FARMER',
        }}
      />
    </div>
  );
}


function FarmerPortalSkeleton() {
  return (
    <div className="min-h-screen bg-[#F9F9F5] flex items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <div className="w-9 h-9 border-3 border-[#10542C] border-t-transparent rounded-full animate-spin" />
        <span className="text-xs font-bold text-[#10542C]">Đang tải Cổng Nông Dân HoNa Fresh...</span>
      </div>
    </div>
  );
}

export default function FarmerPortalPage() {
  return (
    <React.Suspense fallback={<FarmerPortalSkeleton />}>
      <FarmerPortalContent />
    </React.Suspense>
  );
}
