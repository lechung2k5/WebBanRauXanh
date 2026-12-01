import { ApiResponse, AuthResponse, Category, OrderRequest, OrderResponse, PageResponse, Product, User, SemanticSearchResponse, AiChatResponse, AiStatusResponse, HybridSearchResponse, HarvestLot, HarvestLotRequest, HarvestLotStatusUpdateRequest, B2BContract } from '@/types';
import { isLotMatchingCategory, getLotCategoryCode, getCategoryDisplayName, removeVietnameseTones } from '@/utils/categoryMatcher';
import { getFarmForProduct } from '@/utils/realFarmDirectory';

import { api, authHeaders } from './auth';
export { api } from './auth';
import { syncLotStatusToFarmerStorage } from './b2bSyncService';

const API_BASE_URL = '/api/backend';

export const loginApi = async (username: string, password: string, rememberMe = false) => {
  const res = await api<import('./auth').AuthResult>('auth/login', 'POST', { username, password, rememberMe });
  if (typeof window !== 'undefined' && res && 'roles' in res) {
    if (rememberMe) {
      localStorage.setItem('xanhfarm_user', JSON.stringify(res));
    } else {
      sessionStorage.setItem('xanhfarm_user', JSON.stringify(res));
    }
  }
  return res;
};

export const registerApi = async (form: Record<string, unknown>) => {
  return api<import('./auth').OtpChallenge>('auth/register', 'POST', form);
};

export const logoutApi = async (): Promise<void> => {
  if (typeof window !== 'undefined') {
    localStorage.removeItem('xanhfarm_user');
    sessionStorage.removeItem('xanhfarm_user');
  }
  try {
    await api('auth/logout', 'POST', {});
  } catch {
    // ignore
  }
};

export const getStoredUser = (): AuthResponse | null => {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem('xanhfarm_user') || sessionStorage.getItem('xanhfarm_user');
  if (raw) {
    try {
      const user: AuthResponse = JSON.parse(raw);
      if (user && user.username === 'admin' && user.roles?.includes('ROLE_USER')) {
        user.roles = user.roles.filter((r) => r !== 'ROLE_USER');
      }
      return user;
    } catch {
      return null;
    }
  }
  return null;
};

export const getCurrentUserApi = async (): Promise<AuthResponse> => {
  const user = await api<AuthResponse>('auth/me');
  if (user && typeof window !== 'undefined') {
    if (localStorage.getItem('xanhfarm_user')) {
      localStorage.setItem('xanhfarm_user', JSON.stringify(user));
    }
  }
  return user;
};

// User Management (ADMIN)
export const getUsersApi = async (): Promise<User[]> => {
  try {
    const res = await fetch(`${API_BASE_URL}/users`, { cache: 'no-store', credentials: 'include' });
    if (!res.ok && (res.status === 401 || res.status === 403)) {
      throw new Error('Access Denied');
    }
    const data: ApiResponse<User[]> = await res.json();
    return data.result || [];
  } catch {
    return [];
  }
};

export const toggleUserStatusApi = async (userId: number, reason?: string): Promise<boolean> => {
  const res = await fetch(`${API_BASE_URL}/admin/users/${userId}/toggle-status`, {
    method: 'PATCH',
    headers: authHeaders({ 'Content-Type': 'application/json', 'X-HoNa-Request': '1' }),
    body: JSON.stringify(reason ? { reason } : {}),
    credentials: 'include',
  });
  const data: ApiResponse<User> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Lỗi khi thay đổi trạng thái tài khoản!');
  return data.result?.enabled ?? false;
};

export interface PagedUsersResponse {
  data: User[];
  totalElements: number;
  totalPages: number;
  currentPage: number;
}

export const getAdminUsersPagedApi = async (params: {
  page?: number;
  size?: number;
  role?: string;
  q?: string;
  enabled?: string;
  kyc?: string;
}): Promise<PagedUsersResponse> => {
  const qs = new URLSearchParams();
  qs.set('page', String(params.page ?? 0));
  qs.set('size', String(params.size ?? 10));
  if (params.role && params.role !== 'ALL') qs.set('role', params.role);
  if (params.q?.trim()) qs.set('q', params.q.trim());
  if (params.enabled === 'ACTIVE') qs.set('enabled', 'true');
  if (params.enabled === 'LOCKED') qs.set('enabled', 'false');
  if (params.kyc && params.kyc !== 'ALL') qs.set('kyc', params.kyc);

  const res = await fetch(`${API_BASE_URL}/admin/users?${qs.toString()}`, {
    cache: 'no-store',
    credentials: 'include',
    headers: authHeaders({ 'X-HoNa-Request': '1' }),
  });
  const data: ApiResponse<PagedUsersResponse> = await res.json();
  if (!res.ok || !data.result) {
    throw new Error(data.message || 'Không thể tải danh sách tài khoản');
  }
  return data.result;
};

export const updateAdminUserKycApi = async (
  userId: number,
  status: 'VERIFIED' | 'REJECTED',
  note?: string
): Promise<User> => {
  const res = await fetch(`${API_BASE_URL}/admin/users/${userId}/kyc-status`, {
    method: 'PATCH',
    headers: authHeaders({ 'Content-Type': 'application/json', 'X-HoNa-Request': '1' }),
    credentials: 'include',
    body: JSON.stringify({ status, note: note || '' }),
  });
  const data: ApiResponse<User> = await res.json();
  if (!res.ok || !data.result) {
    throw new Error(data.message || 'Không thể cập nhật trạng thái KYC');
  }
  return data.result;
};

// Fallback Mock Data in case backend is starting
export const FALLBACK_CATEGORIES: Category[] = [
  { id: 1, name: 'Rau Ăn Lá', slug: 'rau-an-la', description: 'Các loại rau xanh tươi mát, chuẩn VietGAP', imageUrl: 'https://images.unsplash.com/photo-1540420773420-3366772f4999?w=600&auto=format&fit=crop&q=80', productCount: 2 },
  { id: 2, name: 'Củ & Quả Tươi', slug: 'cu-qua-tuoi', description: 'Cà chua, cà rốt, khoai tây Đà Lạt tươi ngon', imageUrl: 'https://images.unsplash.com/photo-1590779033100-9f60a05a013d?w=600&auto=format&fit=crop&q=80', productCount: 2 },
  { id: 3, name: 'Nấm Tươi & Hữu Cơ', slug: 'nam-tuoi-huu-co', description: 'Nấm sạch tự nhiên giàu dinh dưỡng', imageUrl: 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?w=600&auto=format&fit=crop&q=80', productCount: 1 },
  { id: 4, name: 'Rau Gia Vị & Thảo Mộc', slug: 'rau-gia-vi', description: 'Rau thơm, húng quế, ngò rí đậm vị Việt', imageUrl: 'https://images.unsplash.com/photo-1615485290382-441e4d049cb5?w=600&auto=format&fit=crop&q=80', productCount: 1 },
];

import { resolveProductImageUrl } from './imageService';
import { FarmCooperative, B2BProcurementRequest, TieredPrice } from '@/types';

export const MOCK_B2B_COOPERATIVES: FarmCooperative[] = [
  {
    id: 'coop-1',
    name: 'HTX Nông Nghiệp Công Nghệ Cao Đơn Dương',
    location: 'Đơn Dương, Tỉnh Lâm Đồng',
    region: 'tay-nguyen',
    cultivatedArea: '65 Hecta',
    monthlyCapacity: '250 Tấn / Tháng',
    establishedYear: 2017,
    pucCode: 'VN-LDO-04-100',
    certifications: ['VietGAP', 'GlobalGAP', 'OCOP 4 Sao'],
    contactPerson: 'Ông Nguyễn Văn Hùng (Chủ tịch HTX)',
    phone: '0988.100.222',
    mainProduce: ['Bắp Cải', 'Cà Chua', 'Ớt Chuông', 'Cà Rốt', 'Cải Bó Xôi'],
    avatarUrl: 'https://images.unsplash.com/photo-1595974482597-4b8da8879bc5?w=500&auto=format&fit=crop&q=80',
  },
  {
    id: 'coop-2',
    name: 'Liên Minh Hợp Tác Xã Rau Sạch Đà Lạt GAP',
    location: 'TP. Đà Lạt, Tỉnh Lâm Đồng',
    region: 'tay-nguyen',
    cultivatedArea: '80 Hecta',
    monthlyCapacity: '350 Tấn / Tháng',
    establishedYear: 2015,
    pucCode: 'VN-LDO-08-200',
    certifications: ['VietGAP', 'Hữu cơ (Organic)', 'GlobalGAP'],
    contactPerson: 'Bà Trần Thị Mai (Phụ trách Thương Mại)',
    phone: '0912.456.789',
    mainProduce: ['Xà Lách Lô Lô', 'Cải Kale', 'Bông Cải Xanh', 'Cải Thảo'],
    avatarUrl: 'https://images.unsplash.com/photo-1500937386664-56d1dfef3854?w=500&auto=format&fit=crop&q=80',
  },
  {
    id: 'coop-3',
    name: 'Hợp Tác Xã Nông Nghiệp Xanh Mộc Châu',
    location: 'Thảo Nguyên Mộc Châu, Tỉnh Sơn La',
    region: 'bac-bo',
    cultivatedArea: '120 Hecta',
    monthlyCapacity: '400 Tấn / Tháng',
    establishedYear: 2018,
    pucCode: 'VN-SLA-09-300',
    certifications: ['VietGAP', 'OCOP 4 Sao'],
    contactPerson: 'Ông Lò Văn Thắng (Giám đốc HTX)',
    phone: '0978.333.888',
    mainProduce: ['Bắp Cải Trái Tim', 'Su Su', 'Cải Mèo', 'Củ Cải Trắng'],
    avatarUrl: 'https://images.unsplash.com/photo-1523741543316-beb7fc7023d8?w=500&auto=format&fit=crop&q=80',
  },
  {
    id: 'coop-4',
    name: 'HTX Nông Sản An Toàn Ba Tri',
    location: 'Huyện Ba Tri, Tỉnh Bến Tre',
    region: 'dong-bang-song-cuu-long',
    cultivatedArea: '40 Hecta',
    monthlyCapacity: '180 Tấn / Tháng',
    establishedYear: 2019,
    pucCode: 'VN-BTR-05-400',
    certifications: ['VietGAP', 'Chuẩn Nông Sản An Toàn'],
    contactPerson: 'Ông Lê Hoàng Nam (Trưởng Ban Thu Mua)',
    phone: '0939.888.777',
    mainProduce: ['Bầu', 'Mướp Hương', 'Khổ Qua', 'Đậu Bắp', 'Rau Muống Nước'],
    avatarUrl: 'https://images.unsplash.com/photo-1589923188900-85dae523342b?w=500&auto=format&fit=crop&q=80',
  },
];

export const MOCK_PROCUREMENT_REQUESTS: B2BProcurementRequest[] = [
  {
    id: 'rfq-1',
    title: 'Cần thu mua 20 Tấn Bắp Cải Trắng Đà Lạt xuất kho Chợ Đầu Mối Thủ Đức',
    category: 'Củ quả',
    categorySlug: 'cu',
    traderName: 'Đại lý Nông sản Quốc Cường',
    traderCompany: 'Công ty TNHH Nông Sản Miền Nam',
    volumeNeeded: '20 Tấn',
    targetPriceRange: '8.500 - 10.000 đ/kg',
    preferredRegion: 'Lâm Đồng / Đà Lạt',
    destination: 'Chợ Đầu Mối Nông Sản Thủ Đức, TP.HCM',
    deadline: 'Cần nhận trước 22/10/2026',
    status: 'OPEN',
    quoteCount: 6,
    createdAt: 'Hôm nay',
  },
  {
    id: 'rfq-2',
    title: 'Tìm nguồn cung 15 Tấn Cà Rốt Đà Lạt đạt chuẩn VietGAP đóng sọt 50kg',
    category: 'Củ quả',
    categorySlug: 'cu',
    traderName: 'Vựa Thu Mua Tuấn Trang',
    traderCompany: 'Chuỗi Bán Lẻ Thực Phẩm Sạch GreenMart',
    volumeNeeded: '15 Tấn',
    targetPriceRange: '12.000 - 14.500 đ/kg',
    preferredRegion: 'Đơn Dương, Lâm Đồng',
    destination: 'Kho Logistics Sóng Thần, Dĩ An, Bình Dương',
    deadline: 'Cần nhận trước 25/10/2026',
    status: 'OPEN',
    quoteCount: 4,
    createdAt: 'Hôm qua',
  },
  {
    id: 'rfq-3',
    title: 'Cần 8 Tấn Cải Bó Xôi & Cải Thìa baby đóng thùng xốp lạnh chuyển Hà Nội',
    category: 'Rau sạch',
    categorySlug: 'rau-sach',
    traderName: 'Thương lái Hoàng Minh',
    traderCompany: 'Công ty Thực Phẩm Bắc Nam',
    volumeNeeded: '8 Tấn',
    targetPriceRange: '14.000 - 16.000 đ/kg',
    preferredRegion: 'Mộc Châu hoặc Đà Lạt',
    destination: 'Chợ Đầu Mối Phía Nam (Hoàng Mai, Hà Nội)',
    deadline: 'Cần nhận trước 20/10/2026',
    status: 'IN_NEGOTIATION',
    quoteCount: 9,
    createdAt: '2 ngày trước',
  },
  {
    id: 'rfq-4',
    title: 'Thu mua dài hạn 5 Tấn Nấm Kim Châm & Đùi Gà / Tuần cho hệ thống nhà hàng',
    category: 'Nấm tươi',
    categorySlug: 'nam-tuoi',
    traderName: 'Phòng Thu Mua Central Kitchen',
    traderCompany: 'Tập đoàn Ẩm Thực Golden Lotus',
    volumeNeeded: '5 Tấn / Tuần',
    targetPriceRange: 'Giá sỉ hợp đồng dài hạn',
    preferredRegion: 'Đồng Nai / TP.HCM / Bắc Bộ',
    destination: 'Kho tổng Cụm Công nghiệp Tân Bình, TP.HCM',
    deadline: 'Ký hợp đồng quý 4/2026',
    status: 'OPEN',
    quoteCount: 8,
    createdAt: '3 ngày trước',
  },
];

import { FALLBACK_HARVEST_LOTS } from './mockHarvestLots';
export { FALLBACK_HARVEST_LOTS };

export const mapHarvestLotToProduct = (lot: HarvestLot): Product => {
  let tieredPricing: TieredPrice[] = [];
  try {
    if (lot.tierPricingJson) {
      const parsed = typeof lot.tierPricingJson === 'string' ? JSON.parse(lot.tierPricingJson) : lot.tierPricingJson;
      if (Array.isArray(parsed)) {
        tieredPricing = parsed.map((item: any) => ({
          minQuantity: item.minKg || 500,
          unitPrice: item.price || lot.basePricePerKg,
          discountLabel: `Từ ${item.minKg} kg`,
        }));
      }
    }
  } catch {
    // ignore
  }

  const moq = tieredPricing.length > 0 ? tieredPricing[0].minQuantity : 500;
  const certArray = lot.certification
    ? (lot.certification.includes(',') ? lot.certification.split(',').map((c: string) => c.trim()) : [lot.certification])
    : ['VietGAP'];

  const stage =
    lot.status === 'OPEN'
      ? 'Đang thu hoạch'
      : lot.status === 'PENDING_APPROVAL'
      ? 'Sắp thu hoạch'
      : lot.status === 'SOLD_OUT'
      ? 'Đã chốt lô'
      : 'Chào bán trước vụ';

  // Ánh xạ đến Nông Trại Thật (Real Verified Farm) được chứng nhận
  const realFarm = getFarmForProduct(
    lot.productName,
    lot.category,
    lot.pucCode,
    lot.farmerName
  );

  const farmName = ((lot as any).farmName || lot.farmerName || '').trim() || 'Nông trại HoNa Fresh';
  const farmLocation = ((lot as any).farmLocation || '').trim();
  const pucCode = (lot.pucCode || '').trim();

  return {
    id: lot.id,
    farmerId: lot.farmerId,
    farmerName: lot.farmerName || farmName,
    lotCode: lot.lotCode,
    harvestLotId: lot.id,
    name: lot.productName,
    slug: (lot.lotCode || `lot-${lot.id}`).toLowerCase(),
    description:
      lot.auditNote ||
      `Lô nông sản ${lot.productName} (${lot.lotCode}) canh tác tại ${farmName}. Tiêu chuẩn: ${lot.certification || realFarm.certifications.join(', ')}. Mã số vùng trồng quốc gia (PUC): ${pucCode}. Địa chỉ nông trại: ${farmLocation}.`,
    price: Number(lot.basePricePerKg) || 15000,
    originalPrice: Math.round((Number(lot.basePricePerKg) || 15000) * 1.15),
    stockQuantity: Number(lot.availableWeightKg) ?? Number(lot.totalWeightKg) ?? 5000,
    unit: '1 kg',
    wholesaleUnit: 'Tấn',
    imageUrl: lot.imageUrl || 'https://images.unsplash.com/photo-1540420773420-3366772f4999?w=600&auto=format&fit=crop&q=80',
    origin: farmLocation || lot.region || 'Việt Nam',
    brand: farmName,
    farmName: farmName,
    farmLocation: farmLocation,
    region: lot.region || '',
    pucCode: pucCode,
    farmContactPhone: (lot as any).farmContactPhone || '',
    farmOwner: (lot as any).farmOwner || lot.farmerName || '',
    farmArea: (lot as any).farmArea || '',
    isVerifiedFarm: true,
    farmAvatarUrl: realFarm.avatarUrl,
    farmDescription: realFarm.description,
    certification: certArray.length > 0 ? certArray : realFarm.certifications,
    harvestStage: stage,
    harvestDate: lot.harvestDate,
    harvestDateRaw: lot.harvestDate,
    totalLotVolume: Number(lot.totalWeightKg) || 10000,
    availableVolume: Number(lot.availableWeightKg) ?? Number(lot.totalWeightKg) ?? 8500,
    moq: moq,
    categoryId:
      lot.categoryId ||
      (getLotCategoryCode(lot, FALLBACK_CATEGORIES) === 'RAU_GIA_VI'
        ? 4
        : getLotCategoryCode(lot, FALLBACK_CATEGORIES) === 'CU_QUA'
        ? 2
        : getLotCategoryCode(lot, FALLBACK_CATEGORIES) === 'NAM_TUOI'
        ? 3
        : 1),
    categoryName: lot.category || getCategoryDisplayName(getLotCategoryCode(lot, FALLBACK_CATEGORIES)),
    isOrganic: Boolean(lot.certification?.toLowerCase().includes('hữu cơ') || lot.certification?.toLowerCase().includes('organic')),
    isFeatured: lot.status === 'OPEN',
    isActive: lot.status === 'OPEN',
    tieredPricing: tieredPricing,
    storageCondition:
      lot.reqTempMin !== undefined && lot.reqTempMax !== undefined
        ? `Bảo quản ${lot.reqTempMin}°C - ${lot.reqTempMax}°C`
        : 'Kho lạnh 2°C - 8°C',
  };
};

export const FALLBACK_PRODUCTS: Product[] = FALLBACK_HARVEST_LOTS.filter(l => l.status === 'OPEN').map(mapHarvestLotToProduct);

export const getCategories = async (): Promise<Category[]> => {
  try {
    const res = await fetch(`${API_BASE_URL}/categories`, { cache: 'no-store' });
    if (!res.ok) throw new Error('Network error');
    const data: ApiResponse<Category[]> = await res.json();
    return data.result || FALLBACK_CATEGORIES;
  } catch {
    return FALLBACK_CATEGORIES;
  }
};

export const getPublicHarvestLotsApi = async (params?: {
  keyword?: string;
  status?: string;
  category?: string;
  page?: number;
  size?: number;
  sortBy?: string;
  sortDir?: 'ASC' | 'DESC';
}): Promise<PageResponse<HarvestLot>> => {
  const customLots = getStoredCustomLots();
  const openCustomLots = customLots.filter((l) => l.status === 'OPEN');

  try {
    const query = new URLSearchParams();
    if (params?.keyword) query.append('keyword', params.keyword);
    // Luôn cố định chỉ lấy các lô đang mở bán (OPEN) cho sàn nông sản
    const status = params?.status || 'OPEN';
    query.append('status', status);
    if (params?.category && params.category !== 'ALL') query.append('category', params.category);
    if (params?.page !== undefined) query.append('page', params.page.toString());
    if (params?.size !== undefined) query.append('size', params.size.toString());
    if (params?.sortBy) query.append('sortBy', params.sortBy);
    if (params?.sortDir) query.append('sortDir', params.sortDir);

    const res = await fetch(`${API_BASE_URL}/harvest-lots?${query.toString()}`, {
      cache: 'no-store',
    });
    const data: ApiResponse<PageResponse<HarvestLot>> = await res.json();
    if (!res.ok || data.code !== 200) {
      throw new Error(data.message || 'Lỗi khi tải danh sách lô nông sản');
    }
    const serverLots: HarvestLot[] = (data.result?.data || []).filter((l) => l.status === 'OPEN');
    return {
      ...data.result,
      currentPage: params?.page || 0,
      pageSize: params?.size || 12,
      data: serverLots,
      totalElements: Number(data.result?.totalElements ?? serverLots.length),
      totalPages: Number(data.result?.totalPages ?? 1),
    };
  } catch {
    // Khi Backend API offline: Kết hợp toàn bộ Custom Lots (đã duyệt OPEN) và Fallback Lots (OPEN)
    const combined: HarvestLot[] = [...openCustomLots];
    for (const lot of FALLBACK_HARVEST_LOTS) {
      if (lot.status === 'OPEN' && !combined.some((c) => c.id === lot.id || c.lotCode === lot.lotCode)) {
        combined.push(lot);
      }
    }

    let filtered = combined;
    if (params?.keyword) {
      const kw = params.keyword.toLowerCase();
      filtered = filtered.filter(
        (l) =>
          (l.lotCode?.toLowerCase() || '').includes(kw) ||
          (l.productName?.toLowerCase() || '').includes(kw) ||
          (l.farmerName?.toLowerCase() || '').includes(kw) ||
          (l.pucCode?.toLowerCase() || '').includes(kw)
      );
    }
    if (params?.category && params.category !== 'ALL') {
      filtered = filtered.filter((l) => isLotMatchingCategory(l, params.category, FALLBACK_CATEGORIES));
    }

    const page = params?.page || 0;
    const size = params?.size || 12;
    const start = page * size;
    const paged = filtered.slice(start, start + size);

    return {
      currentPage: page,
      totalPages: Math.ceil(filtered.length / size) || 1,
      pageSize: size,
      totalElements: filtered.length,
      data: paged,
    };
  }
};

export const getProducts = async (
  params?: {
    keyword?: string;
    categoryId?: number;
    categorySlug?: string;
    status?: string;
    minPrice?: number;
    maxPrice?: number;
    isOrganic?: boolean;
    page?: number;
    size?: number;
    sortBy?: string;
    sortDir?: 'ASC' | 'DESC';
  }
): Promise<{ products: Product[]; totalElements: number; totalPages: number; isSemanticSearch?: boolean }> => {
  let resolvedCategory: string | undefined = undefined;
  if (params?.categoryId) {
    resolvedCategory = params.categoryId.toString();
  } else if (params?.categorySlug) {
    if (params.categorySlug === '1' || params.categorySlug === 'rau-sach' || params.categorySlug === 'rau-an-la') {
      resolvedCategory = '1';
    } else if (params.categorySlug === '2' || params.categorySlug === 'cu' || params.categorySlug === 'cu-qua-tuoi') {
      resolvedCategory = '2';
    } else if (params.categorySlug === '3' || params.categorySlug === 'nam-tuoi' || params.categorySlug === 'nam-tuoi-huu-co') {
      resolvedCategory = '3';
    } else if (params.categorySlug === '4' || params.categorySlug === 'rau-gia-vi' || params.categorySlug === 'combo') {
      resolvedCategory = '4';
    } else {
      resolvedCategory = params.categorySlug;
    }
  }

  const page = params?.page ? Math.max(0, params.page - 1) : 0;
  const size = params?.size || 16;
  const keyword = params?.keyword?.trim() || '';
  // Backend tìm kiếm LIKE có dấu; với từ khóa như "ca" cần lấy danh sách OPEN
  // rồi lọc không dấu ở frontend để khớp được "cà chua", "cải xanh", ...
  const shouldFilterKeywordClientSide = Boolean(keyword);

  try {
    const lotRes = await getPublicHarvestLotsApi({
      keyword: undefined,
      status: 'OPEN', // Chỉ có sản phẩm đang mở bán mới được hiển thị trên sàn
      category: resolvedCategory,
      page: shouldFilterKeywordClientSide ? 0 : page,
      size: shouldFilterKeywordClientSide ? 1000 : size,
      sortBy: params?.sortBy,
      sortDir: params?.sortDir,
    });

    let products = (lotRes.data || [])
      .filter((l) => l.status === 'OPEN')
      .map(mapHarvestLotToProduct);

    if (shouldFilterKeywordClientSide) {
      const normalizedKeyword = removeVietnameseTones(keyword).toLowerCase().trim();
      const tokens = normalizedKeyword.split(/\s+/).filter(Boolean);
      const scored = products
        .map((p) => {
          const fields = [p.name, p.lotCode, p.farmName, p.farmerName, p.pucCode, p.origin]
            .filter(Boolean)
            .map((v) => removeVietnameseTones(String(v)).toLowerCase());
          const joined = fields.join(' ');
          const nameNorm = fields[0] || '';
          let score = 0;
          if (nameNorm === normalizedKeyword) score = 100;
          else if (nameNorm.includes(normalizedKeyword)) score = 80;
          else if (joined.includes(normalizedKeyword)) score = 60;
          else if (tokens.length > 0) {
            const matchedTokens = tokens.filter((t) => joined.includes(t)).length;
            if (matchedTokens === tokens.length) score = 50;
            else if (matchedTokens > 0 && tokens.some((t) => t.length >= 2 && nameNorm.includes(t))) {
              score = 20 + matchedTokens * 5;
            }
          }
          return { product: p, score };
        })
        .filter((item) => item.score > 0)
        .sort((a, b) => b.score - a.score);
      products = scored.map((item) => item.product);
    }

    if (params?.minPrice !== undefined) {
      products = products.filter((p) => p.price >= params.minPrice!);
    }
    if (params?.maxPrice !== undefined && params.maxPrice < 150000) {
      products = products.filter((p) => p.price <= params.maxPrice!);
    }
    if (params?.isOrganic !== undefined) {
      products = products.filter((p) => p.isOrganic === params.isOrganic);
    }

    const totalElements = shouldFilterKeywordClientSide ? products.length : lotRes.totalElements || products.length;
    return {
      products: shouldFilterKeywordClientSide ? products.slice(page * size, page * size + size) : products,
      totalElements,
      totalPages: Math.ceil(totalElements / size) || 1,
    };
  } catch (err) {
    console.warn('Error fetching harvest lots for getProducts, using fallback:', err);
    const customLots = getStoredCustomLots();
    const openCustomLots = customLots.filter((l) => l.status === 'OPEN');
    const combinedLots: HarvestLot[] = [...openCustomLots];
    for (const lot of FALLBACK_HARVEST_LOTS) {
      if (lot.status === 'OPEN' && !combinedLots.some((c) => c.id === lot.id || c.lotCode === lot.lotCode)) {
        combinedLots.push(lot);
      }
    }

    let lots = combinedLots;
    if (keyword) {
      const kw = removeVietnameseTones(keyword).toLowerCase();
      lots = lots.filter(
        (l) =>
          removeVietnameseTones(l.lotCode || '').toLowerCase().includes(kw) ||
          removeVietnameseTones(l.productName || '').toLowerCase().includes(kw) ||
          removeVietnameseTones(l.farmerName || '').toLowerCase().includes(kw) ||
          removeVietnameseTones(l.pucCode || '').toLowerCase().includes(kw)
      );
    }
    if (resolvedCategory) {
      lots = lots.filter((l) => isLotMatchingCategory(l, resolvedCategory, FALLBACK_CATEGORIES));
    }

    let products = lots.map(mapHarvestLotToProduct);
    if (params?.minPrice !== undefined) {
      products = products.filter((p) => p.price >= params.minPrice!);
    }
    if (params?.maxPrice !== undefined && params.maxPrice < 150000) {
      products = products.filter((p) => p.price <= params.maxPrice!);
    }
    if (params?.isOrganic !== undefined) {
      products = products.filter((p) => p.isOrganic === params.isOrganic);
    }

    if (params?.sortBy === 'basePricePerKg') {
      products.sort((a, b) => {
        const diff = a.price - b.price;
        return params.sortDir === 'DESC' ? -diff : diff;
      });
    }

    const start = page * size;
    return {
      products: products.slice(start, start + size),
      totalElements: products.length,
      totalPages: Math.ceil(products.length / size) || 1,
    };
  }
};

export const getProductBySlug = async (slugOrId: string | number): Promise<Product | null> => {
  try {
    const isNum = !isNaN(Number(slugOrId));
    const rawStr = String(slugOrId);
    const lotCodeCandidate = rawStr.toLowerCase().startsWith('lot-') ? rawStr.toUpperCase() : rawStr;
    const endpoint = isNum
      ? `${API_BASE_URL}/harvest-lots/${slugOrId}`
      : `${API_BASE_URL}/harvest-lots/code/${encodeURIComponent(lotCodeCandidate)}`;
    const res = await fetch(endpoint, { cache: 'no-store' });
    if (res.ok) {
      const data: ApiResponse<HarvestLot> = await res.json();
      if (data.result && data.result.status === 'OPEN') {
        return mapHarvestLotToProduct(data.result);
      }
      if (data.result && data.result.status !== 'OPEN') {
        return null;
      }
    }
  } catch {
    // ignore
  }

  // Sản phẩm từ gợi ý tìm kiếm AI / Hybrid Search nằm ở bảng products (slug dạng "chanh-dao-kg"),
  // không phải mã lô nông sản -> tra cứu thêm theo slug sản phẩm.
  try {
    const slug = encodeURIComponent(String(slugOrId));
    const res = await fetch(`${API_BASE_URL}/products/slug/${slug}`, { cache: 'no-store' });
    if (res.ok) {
      const data: ApiResponse<Product> = await res.json();
      if (data.result && data.result.isActive !== false) {
        return {
          ...data.result,
          imageUrl: resolveProductImageUrl(data.result.name, data.result.categorySlug, data.result.imageUrl),
        };
      }
    }
  } catch {
    // ignore
  }

  const lot = FALLBACK_HARVEST_LOTS.find(
    l => (l.id.toString() === slugOrId.toString() || l.lotCode.toLowerCase() === slugOrId.toString().toLowerCase()) && l.status === 'OPEN'
  );
  return lot ? mapHarvestLotToProduct(lot) : null;
};

export const createProductApi = async (productData: any): Promise<Product> => {
  const res = await fetch(`${API_BASE_URL}/products`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-HoNa-Request': '1' },
    body: JSON.stringify(productData),
  });
  const data: ApiResponse<Product> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Lỗi khi thêm sản phẩm');
  return data.result;
};

export const updateProductApi = async (id: number, productData: any): Promise<Product> => {
  const res = await fetch(`${API_BASE_URL}/products/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'X-HoNa-Request': '1' },
    body: JSON.stringify(productData),
  });
  const data: ApiResponse<Product> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Lỗi khi cập nhật sản phẩm');
  return data.result;
};

export const deleteProductApi = async (id: number): Promise<void> => {
  const res = await fetch(`${API_BASE_URL}/products/${id}`, {
    method: 'DELETE', headers: { 'Content-Type': 'application/json', 'X-HoNa-Request': '1' }, body: '{}',
  });
  if (!res.ok) throw new Error('Lỗi khi xoá sản phẩm');
};

export const createOrder = async (orderReq: OrderRequest): Promise<OrderResponse> => {
  try {
    const res = await fetch(`${API_BASE_URL}/orders`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json', 'X-HoNa-Request': '1' }),
      credentials: 'include',
      body: JSON.stringify(orderReq),
    });
    const data: ApiResponse<OrderResponse> = await res.json();
    if (!res.ok) throw new Error(data.message || 'Lỗi khi đặt hàng');
    if (typeof window !== 'undefined' && data.result) {
      try {
        const list = JSON.parse(localStorage.getItem('hona_my_orders') || '[]');
        const filtered = list.filter((o: OrderResponse) => o.id !== data.result.id && o.orderCode !== data.result.orderCode);
        filtered.unshift(data.result);
        localStorage.setItem('hona_my_orders', JSON.stringify(filtered));
      } catch {}
    }
    return data.result;
  } catch (err: unknown) {
    throw err;
  }
};

export const getUserOrdersApi = async (userId: number, page = 0, size = 20): Promise<PageResponse<OrderResponse>> => {
  try {
    const res = await fetch(`${API_BASE_URL}/orders/user/${userId}?page=${page}&size=${size}`, {
      cache: 'no-store',
      credentials: 'include',
    });
    if (!res.ok) {
      return { data: [], totalElements: 0, totalPages: 0, pageSize: size, currentPage: page };
    }
    const data: ApiResponse<PageResponse<OrderResponse>> = await res.json();
    return data.result;
  } catch {
    return { data: [], totalElements: 0, totalPages: 0, pageSize: size, currentPage: page };
  }
};

export const getBuyerOrdersApi = async (page = 0, size = 20): Promise<PageResponse<OrderResponse>> => {
  const res = await fetch(`${API_BASE_URL}/buyer/orders?page=${page}&size=${size}`, {
    cache: 'no-store',
    credentials: 'include',
    headers: authHeaders(),
  });
  const data: ApiResponse<PageResponse<OrderResponse>> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể tải sản phẩm đã mua');
  return data.result;
};

export const getOrderByCode = async (orderCode: string): Promise<OrderResponse | null> => {
  try {
    const res = await fetch(`${API_BASE_URL}/orders/code/${encodeURIComponent(orderCode)}`, { cache: 'no-store' });
    if (!res.ok) throw new Error('Order not found');
    const data: ApiResponse<OrderResponse> = await res.json();
    return data.result;
  } catch {
    return null;
  }
};

export const getAdminOrdersApi = async (page = 0, size = 50): Promise<PageResponse<OrderResponse>> => {
  const res = await fetch(`${API_BASE_URL}/orders?page=${page}&size=${size}`, {
    cache: 'no-store',
    credentials: 'include',
    headers: authHeaders(),
  });
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      throw new Error('Access Denied');
    }
    const data: ApiResponse<PageResponse<OrderResponse>> = await res.json().catch(() => ({}) as any);
    throw new Error(data.message || 'Không thể tải danh sách đơn hàng');
  }
  const data: ApiResponse<PageResponse<OrderResponse>> = await res.json();
  return data.result;
};

export const createBuyerRfqApi = async (request: {
  harvestLotId: number;
  lotCode?: string;
  quantityKg: number;
  proposedPricePerKg: number;
  desiredDeliveryDate: string;
  deliveryLocation: string;
  shippingOption?: string;
  notes?: string;
}) => {
  const res = await fetch(`${API_BASE_URL}/buyer/rfq`, {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(request),
  });
  const data: ApiResponse<unknown> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể gửi RFQ');
  return data.result;
};

export type BuyerRfq = {
  id: number;
  rfqCode: string;
  status: string;
  statusLabel?: string;
  nextActor?: 'BUYER' | 'FARMER' | 'NONE';
  productName?: string;
  harvestLotId?: number;
  lotCode?: string;
  farmerId?: number;
  farmerName?: string;
  farmerPhone?: string;
  buyerName?: string;
  buyerPhone?: string;
  buyerCompany?: string;
  quantityKg: number;
  requestedQuantityKg?: number;
  proposedPricePerKg: number;
  counterPricePerKg?: number | null;
  counterQuantityKg?: number | null;
  deliveryDate: string;
  deliveryLocation?: string;
  shippingOption?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
  expiresAt?: string;
  contractId?: number;
  contractCode?: string;
  contractStatus?: string;
  depositStatus?: string;
  depositAmount?: number;
};

export const getBuyerRfqsApi = async (): Promise<BuyerRfq[]> => {
  const res = await fetch(`${API_BASE_URL}/buyer/rfq`, { cache: 'no-store', credentials: 'include', headers: authHeaders() });
  const data: ApiResponse<BuyerRfq[]> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể tải danh sách RFQ');
  return data.result || [];
};

export const getBuyerRfqHistoryApi = async (id: number) => {
  const res = await fetch(`${API_BASE_URL}/buyer/rfq/${id}/history`, { cache: 'no-store', credentials: 'include', headers: authHeaders() });
  const data: ApiResponse<Record<string, unknown>[]> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể tải lịch sử đàm phán');
  return data.result || [];
};

export const respondBuyerRfqApi = async (id: number, request: { action: 'ACCEPT' | 'COUNTER' | 'REJECT'; counterPrice?: number; counterQuantity?: number; rejectReason?: string }) => {
  const res = await fetch(`${API_BASE_URL}/buyer/rfq/${id}/respond`, {
    method: 'PATCH',
    credentials: 'include',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(request),
  });
  const data: ApiResponse<BuyerRfq> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể cập nhật phiên đàm phán');
  return data.result;
};

export const updateBuyerRfqApi = async (
  id: number,
  request: {
    harvestLotId?: number;
    quantityKg?: number;
    proposedPricePerKg?: number;
    desiredDeliveryDate?: string;
    targetPricePerKg?: number;
    requestedQuantityKg?: number;
    deliveryLocation?: string;
    shippingOption?: string;
    notes?: string;
  }
) => {
  const res = await fetch(`${API_BASE_URL}/buyer/rfq/${id}`, {
    method: 'PUT',
    credentials: 'include',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(request),
  });
  const data: ApiResponse<BuyerRfq> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể chỉnh sửa đơn đàm phán');
  return data.result;
};

export const cancelBuyerRfqApi = async (id: number) => {
  const res = await fetch(`${API_BASE_URL}/buyer/rfq/${id}`, {
    method: 'DELETE',
    credentials: 'include',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
  });
  const data: ApiResponse<void> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể hủy đơn đàm phán');
  return data.result;
};

export const requestBuyerContractCancelApi = async (contractId: number, reason: string) => {
  const res = await fetch(`${API_BASE_URL}/buyer/contracts/${contractId}/cancel-request`, {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ reason }),
  });
  const data: ApiResponse<unknown> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể gửi yêu cầu hủy hợp đồng');
  return data.result;
};

export type BuyerAddress = { id: number; name: string; address: string; phone?: string; defaultWarehouse: boolean };

export type BuyerProfile = {
  userId: number;
  username: string;
  email: string;
  fullName: string;
  phone?: string;
  address?: string;
  companyName?: string;
  taxCode?: string;
  contactName?: string;
  contactPhone?: string;
  warehouseAddress?: string;
  kycStatus?: string;
  emailVerified?: boolean;
};

export type BuyerProfileUpdate = {
  companyName: string;
  fullName: string;
  taxCode?: string;
  contactName?: string;
  phone?: string;
  address?: string;
  warehouseAddress?: string;
  contactPhone?: string;
};

export const getBuyerProfileApi = async (): Promise<BuyerProfile> => {
  const res = await fetch(`${API_BASE_URL}/buyer/profile`, { cache: 'no-store', credentials: 'include', headers: authHeaders() });
  const data: ApiResponse<BuyerProfile> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể tải hồ sơ Buyer');
  return data.result;
};

export const updateBuyerProfileApi = async (request: BuyerProfileUpdate): Promise<BuyerProfile> => {
  const res = await fetch(`${API_BASE_URL}/buyer/profile`, {
    method: 'PUT',
    credentials: 'include',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(request),
  });
  const data: ApiResponse<BuyerProfile> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể cập nhật hồ sơ Buyer');
  return data.result;
};

export const getBuyerAddressesApi = async (): Promise<BuyerAddress[]> => {
  const res = await fetch(`${API_BASE_URL}/buyer/addresses`, { cache: 'no-store', credentials: 'include', headers: authHeaders() });
  const data: ApiResponse<BuyerAddress[]> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể tải địa chỉ nhận hàng');
  return data.result || [];
};

export const saveBuyerAddressApi = async (request: Omit<BuyerAddress, 'id'>, id?: number) => {
  const res = await fetch(`${API_BASE_URL}/buyer/addresses${id ? `/${id}` : ''}`, {
    method: id ? 'PUT' : 'POST',
    credentials: 'include',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(request),
  });
  const data: ApiResponse<BuyerAddress> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể lưu địa chỉ');
  return data.result;
};

export const deleteBuyerAddressApi = async (id: number) => {
  const res = await fetch(`${API_BASE_URL}/buyer/addresses/${id}`, { method: 'DELETE', credentials: 'include', headers: authHeaders() });
  const data: ApiResponse<null> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể xóa địa chỉ');
};

export const getBuyerContractsApi = async (): Promise<Array<{ id: number; contractCode: string; totalAmount: number; depositAmount: number; status: string; depositStatus: string }>> => {
  const res = await fetch(`${API_BASE_URL}/buyer/contracts`, { cache: 'no-store', credentials: 'include', headers: authHeaders() });
  const data: ApiResponse<Array<Record<string, unknown>>> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể tải danh sách hợp đồng');
  return (data.result || []).map((item) => ({
    id: Number(item.id),
    contractCode: String(item.contractCode || item.contract_code || ''),
    totalAmount: Number(item.totalAmount ?? item.total_goods_amount ?? 0),
    depositAmount: Number(item.depositAmount ?? item.deposit_30_amount ?? 0),
    status: String(item.status || ''),
    depositStatus: String(item.depositStatus || item.deposit_status || ''),
  }));
};

/** Hợp đồng B2B đầy đủ của Buyer, dùng cho màn hình theo dõi tiến trình. */
export const getBuyerB2bContractsApi = async (): Promise<B2BContract[]> => {
  const res = await fetch(`${API_BASE_URL}/buyer/contracts`, { cache: 'no-store', credentials: 'include', headers: authHeaders() });
  const data: ApiResponse<Array<Record<string, unknown>>> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể tải hợp đồng B2B của Buyer');

  return (data.result || []).map((item) => {
    const status = String(item.status || '');
    const fulfillmentStatus: B2BContract['fulfillmentStatus'] =
      status === 'AT_HUB_QC' ? 'HUB_DELIVERED' :
      status === 'IN_TRANSIT' ? 'IN_TRANSIT' :
      status === 'DELIVERED' ? 'DELIVERED' :
      status === 'SETTLED' || status === 'COMPLETED' ? 'COMPLETED' :
      item.fulfillment_status === 'HARVESTING' ? 'HARVESTING' :
      'WAITING_HARVEST';
    const createdAt = String(item.created_at || item.createdAt || new Date().toISOString());
    const depositAmount = Number(item.deposit_30_amount ?? item.depositAmount ?? 0);
    const depositReceived = Number(item.deposit_received ?? 0);

    const isPackagingApproved = Boolean(
      item.packaging_approved ||
      item.packagingApproved ||
      status === 'PACKAGING_APPROVED' ||
      item.fulfillment_status === 'PACKAGING_APPROVED' ||
      item.pickup_truck_plate ||
      item.pickupTruckPlate
    );

    const resolvedBuyerAddr = String(
      item.resolved_buyer_address ||
      item.resolvedBuyerAddress ||
      item.delivery_address ||
      item.deliveryAddress ||
      ''
    ).trim();
    const resolvedShippingOpt = String(
      item.shipping_option ||
      item.shippingOption ||
      'CROSS_DOCKING_HUB'
    ).trim();

    return {
      id: Number(item.id),
      contractCode: String(item.contract_code || item.contractCode || ''),
      rfqId: Number(item.rfq_id || item.rfqId || 0),
      rfqCode: String(item.rfq_code || item.rfqCode || ''),
      harvestLotId: Number(item.lot_id || item.harvestLotId || 0),
      lotCode: String(item.lot_code || item.lotCode || ''),
      productName: String(item.product_name || item.productName || 'Nông sản'),
      imageUrl: String(item.image_url || item.imageUrl || ''),
      buyerName: String(item.buyer_name || item.buyerName || 'Trần Thị Thương'),
      buyerCompany: String(item.buyer_company || item.buyerCompany || 'Công Ty TNHH Thu Mua Sỉ Nông Sản Sài Gòn'),
      buyerPhone: String(item.buyer_phone || item.buyerPhone || '0987.654.321'),
      buyerAddress: resolvedBuyerAddr,
      resolved_buyer_address: resolvedBuyerAddr,
      shippingOption: resolvedShippingOpt,
      shipping_option: resolvedShippingOpt,
      quantity: Number(item.offered_weight_kg ?? item.quantity ?? 0),
      unitPrice: Number(item.offered_price_per_kg ?? item.unitPrice ?? 0),
      goodsAmount: Number(item.total_goods_amount ?? 0),
      shippingFee: Number(item.logistics_fee_amount ?? item.shippingFee ?? 0),
      totalAmount: Number(item.total_amount ?? (Number(item.total_goods_amount ?? 0) + Number(item.logistics_fee_amount ?? 0))),
      depositAmount,
      remainingAmount: Number(
        item.remaining_amount ??
        Math.max(
          0,
          Number(item.total_amount ?? (Number(item.total_goods_amount ?? 0) + Number(item.logistics_fee_amount ?? 0))) - depositAmount
        )
      ),
      platformFeeRate: Number(item.platform_fee_rate ?? 2.5),
      platformFeeAmount: Number(item.platform_fee_amount ?? 0),
      depositStatus: depositReceived > 0 ? 'DEPOSIT_PAID' : 'PENDING_DEPOSIT',
      fulfillmentStatus,
      ...(item.fulfillmentStep ? { fulfillmentStep: Number(item.fulfillmentStep) } : {}),
      ...(item.fulfillmentStatusName ? { fulfillmentStatusName: String(item.fulfillmentStatusName) } : {}),
      hubDeliveryDate: createdAt.slice(0, 10),
      hubName: resolvedBuyerAddr || 'Kho Tổng Hợp Chuỗi Lạnh Thủ Đức, TP.HCM',
      deliveryAddress: resolvedBuyerAddr || 'Kho Tổng Hợp Chuỗi Lạnh Thủ Đức, TP.HCM',
      createdAt,
      hasQc: status === 'AT_HUB_QC' || status === 'IN_TRANSIT' || status === 'DELIVERED' || status === 'SETTLED',
      pucCode: String(item.farmer_puc_code || item.puc_code || item.pucCode || 'VN-LDO-PUC-0849'),
      farmer_puc_code: String(item.farmer_puc_code || item.puc_code || item.pucCode || ''),
      farmName: String(item.farmer_company || item.farmer_name || 'HTX Nông Nghiệp Đà Lạt GAP'),
      farmerName: String(item.farmer_name || ''),
      farmerCompany: String(item.farmer_company || item.farmer_name || 'HTX Nông Nghiệp Đà Lạt GAP'),
      farmerPhone: String(item.farmer_phone || '0912.345.678'),
      farmerAddress: String(item.farmer_address || item.farmerAddress || item.farm_pickup_address || ''),
      status,
      finalPaidStatus: String(item.remaining_payment_status || '') === 'PAID' || status === 'SETTLED' ? 'PAID' : 'UNPAID',
      remainingPaymentStatus: String(item.remaining_payment_status || 'UNPAID'),
      remainingPaidAt: String(item.remaining_paid_at || ''),
      settledAt: String(item.settled_at || ''),
      packagingApproved: isPackagingApproved,
      packaging_approved: isPackagingApproved,
      actualHarvestWeightKg: Number(item.actual_harvest_weight_kg ?? item.actualHarvestWeightKg ?? 0),
      grade1Ratio: Number(item.grade1_ratio ?? item.grade1Ratio ?? 96),
      packageCount: Number(item.package_count ?? item.packageCount ?? 0),
      packageType: String(item.package_type || item.packageType || ''),
      qrCodeData: String(item.qr_code_data || item.qrCodeData || ''),
      farmPickupAddress: String(item.farm_pickup_address || item.farmPickupAddress || ''),
      pickupTruckPlate: String(item.pickup_truck_plate || item.pickupTruckPlate || ''),
      pickupDriverName: String(item.pickup_driver_name || item.pickupDriverName || ''),
      pickupDriverPhone: String(item.pickup_driver_phone || item.pickupDriverPhone || ''),
      outboundTruckPlate: String(item.outbound_truck_plate || item.outboundTruckPlate || ''),
      outboundDriverName: String(item.outbound_driver_name || item.outboundDriverName || ''),
      outboundDispatchedAt: String(item.outbound_dispatched_at || item.outboundDispatchedAt || ''),
      deliveryNotes: String(item.delivery_notes || item.deliveryNotes || ''),
      qcStatus: String(item.qc_status || item.qcStatus || ''),
    };
  });
};

export const dispatchBuyerSelfPickupApi = async (
  contractId: number,
  payload: { truckPlate: string; driverName: string; driverPhone: string; etaText?: string; notes?: string }
) => {
  const res = await fetch(`${API_BASE_URL}/buyer/contracts/${contractId}/self-pickup-dispatch`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify(payload),
  });
  const data: ApiResponse<Record<string, unknown>> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể đăng ký xe đến kho HoNa');
  return data.result;
};

export const getBuyerTelemetryApi = async (contractId: number): Promise<Array<{ temperature: number; humidity: number; alert: boolean; recordedAt: string }>> => {
  const res = await fetch(`${API_BASE_URL}/buyer/contracts/${contractId}/telemetry`, { cache: 'no-store', credentials: 'include', headers: authHeaders() });
  const data: ApiResponse<Array<{ temperature: number; humidity: number; alert: boolean; recordedAt: string }>> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể tải dữ liệu IoT');
  return (data.result || []).map((item: any) => ({
    temperature: Number(item.temperature ?? 0),
    humidity: Number(item.humidity ?? 0),
    alert: Boolean(item.alert ?? item.is_alert),
    recordedAt: String(item.recordedAt || item.recorded_at || ''),
  }));
};

export const getBuyerQcReportApi = async (contractId: number): Promise<Array<Record<string, unknown>>> => {
  const res = await fetch(`${API_BASE_URL}/buyer/contracts/${contractId}/qc-report`, { cache: 'no-store', credentials: 'include', headers: authHeaders() });
  const data: ApiResponse<Array<Record<string, unknown>>> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể tải báo cáo QC');
  return data.result || [];
};

export const getBuyerDepositQrApi = async (contractId: number) => {
  const res = await fetch(`${API_BASE_URL}/buyer/contracts/${contractId}/qr-deposit`, { cache: 'no-store', credentials: 'include', headers: authHeaders() });
  const data: ApiResponse<Record<string, unknown>> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể tạo QR đặt cọc');
  return data.result;
};

export const confirmBuyerDepositApi = async (contractId: number, contractCode?: string) => {
  if (contractCode) {
    const owned = await getBuyerContractsApi();
    const match = owned.find((item) => item.contractCode.trim().toUpperCase() === contractCode.trim().toUpperCase());
    if (!match) throw new Error(`Hợp đồng ${contractCode} không thuộc tài khoản hiện tại hoặc chưa được lưu trên máy chủ.`);
    contractId = match.id;
  }
  const res = await fetch(`${API_BASE_URL}/buyer/contracts/${contractId}/deposit/confirm`, {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({}),
  });
  const data: ApiResponse<Record<string, unknown>> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể xác nhận đặt cọc');
  return data.result;
};

export const signBuyerEpodApi = async (contractId: number, request: { deliveredWeightKg: number; damagedWeightKg: number; signatureName: string; signatureData: string; photoUrl: string }) => {
  let photoUrl = request.photoUrl;
  if (photoUrl.startsWith('blob:')) {
    const blob = await fetch(photoUrl).then((response) => response.blob());
    photoUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }
  const res = await fetch(`${API_BASE_URL}/buyer/contracts/${contractId}/sign-epod`, {
    method: 'POST', credentials: 'include', headers: authHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ ...request, photoUrl }),
  });
  const data: ApiResponse<Record<string, unknown>> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể ký ePOD');
  return data.result;
};

export const getBuyerFinalPaymentQrApi = async (contractId: number) => {
  const res = await fetch(`${API_BASE_URL}/buyer/contracts/${contractId}/qr-final-payment`, { cache: 'no-store', credentials: 'include', headers: authHeaders() });
  const data: ApiResponse<Record<string, unknown>> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể tạo QR thanh toán cuối');
  return data.result;
};

export const confirmBuyerFinalPaymentApi = async (contractId: number) => {
  const res = await fetch(`${API_BASE_URL}/buyer/contracts/${contractId}/final-payment/confirm`, {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({}),
  });
  const data: ApiResponse<Record<string, unknown>> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể xác nhận thanh toán cuối');
  return data.result;
};

export interface BuyerClaim {
  id: number;
  claimCode: string;
  contractId: number;
  contractCode: string;
  productName: string;
  damagedWeightKg: number;
  cause: string;
  liableParty: string;
  compensationAmount: number;
  status: 'OPEN' | 'DISMISSED' | 'COMPENSATED' | 'REFUNDED';
  resolutionNote?: string;
  resolutionRef?: string;
  createdAt: string;
}

export const getBuyerClaimsApi = async (): Promise<BuyerClaim[]> => {
  const res = await fetch(`${API_BASE_URL}/buyer/claims`, { cache: 'no-store', credentials: 'include', headers: authHeaders() });
  const data: ApiResponse<Array<Record<string, unknown>>> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể tải danh sách khiếu nại');
  return (data.result || []).map((item) => ({
    id: Number(item.id),
    claimCode: String(item.claim_code || item.claimCode || ''),
    contractId: Number(item.contract_id || item.contractId || 0),
    contractCode: String(item.contract_code || item.contractCode || ''),
    productName: String(item.product_name || item.productName || 'Nông sản'),
    damagedWeightKg: Number(item.damaged_weight_kg || item.damagedWeightKg || 0),
    cause: String(item.cause || ''),
    liableParty: String(item.liable_party || item.liableParty || ''),
    compensationAmount: Number(item.compensation_amount || item.compensationAmount || 0),
    status: String(item.status || 'OPEN') as BuyerClaim['status'],
    resolutionNote: String(item.resolution_note || item.resolutionNote || ''),
    resolutionRef: String(item.resolution_ref || item.resolutionRef || ''),
    createdAt: String(item.created_at || item.createdAt || ''),
  }));
};

export const createBuyerClaimApi = async (request: { contractId: number; damagedWeightKg: number; cause: string }) => {
  const res = await fetch(`${API_BASE_URL}/buyer/claims`, {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(request),
  });
  const data: ApiResponse<Record<string, unknown>> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể gửi khiếu nại');
  return data.result;
};

export interface B2bReview {
  id: number;
  contractId: number;
  reviewerId?: number;
  reviewerRole: 'BUYER' | 'FARMER';
  reviewerName?: string;
  rating: number;
  comment?: string;
  createdAt: string;
  updatedAt?: string;
}

export const getBuyerReviewsApi = async (contractId: number): Promise<B2bReview[]> => {
  const res = await fetch(`${API_BASE_URL}/buyer/contracts/${contractId}/reviews`, { cache: 'no-store', credentials: 'include', headers: authHeaders() });
  const data: ApiResponse<B2bReview[]> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể tải đánh giá giao dịch');
  return data.result || [];
};

export const submitBuyerReviewApi = async (contractId: number, request: { rating: number; comment?: string }): Promise<B2bReview> => {
  const res = await fetch(`${API_BASE_URL}/buyer/contracts/${contractId}/reviews`, {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(request),
  });
  const data: ApiResponse<B2bReview> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể lưu đánh giá giao dịch');
  return data.result;
};

export const getBuyerInvoiceUrl = (contractId: number) => `${API_BASE_URL}/buyer/contracts/${contractId}/invoice`;

export const updateOrderStatusApi = async (orderId: number, status: string): Promise<OrderResponse> => {
  const res = await fetch(`${API_BASE_URL}/orders/${orderId}/status?status=${encodeURIComponent(status)}`, {
    method: 'PATCH',
    headers: authHeaders({ 'Content-Type': 'application/json', 'X-HoNa-Request': '1' }),
    body: '{}',
    credentials: 'include',
  });
  const data: ApiResponse<OrderResponse> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể cập nhật trạng thái đơn hàng');
  return data.result;
};

// // -------------------------------- AI & PGVECTOR APIS // --------------------------------

export const semanticSearchApi = async (query: string, limit: number = 6): Promise<SemanticSearchResponse> => {
  const res = await fetch(`${API_BASE_URL}/ai/search?q=${encodeURIComponent(query)}&limit=${limit}`, {
    cache: 'no-store',
  });
  const data: ApiResponse<SemanticSearchResponse> = await res.json();
  if (!res.ok || data.code !== 200) {
    throw new Error(data.message || 'Lỗi khi tìm kiếm ngữ nghĩa');
  }
  return data.result;
};

export const aiChatRagApi = async (message: string): Promise<AiChatResponse> => {
  const res = await fetch(`${API_BASE_URL}/ai/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-HoNa-Request': '1' },
    body: JSON.stringify({ message }),
  });
  const data: ApiResponse<AiChatResponse> = await res.json();
  if (!res.ok || data.code !== 200) {
    throw new Error(data.message || 'Lỗi khi kết nối với AI');
  }
  return data.result;
};

export const getAiStatusApi = async (): Promise<AiStatusResponse> => {
  const res = await fetch(`${API_BASE_URL}/ai/status`, { cache: 'no-store' });
  const data: ApiResponse<AiStatusResponse> = await res.json();
  if (!res.ok || data.code !== 200) {
    throw new Error('Không thể lấy trạng thái AI');
  }
  return data.result;
};

export const configGeminiKeyApi = async (apiKey: string): Promise<boolean> => {
  const res = await fetch(`${API_BASE_URL}/ai/config-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-HoNa-Request': '1' },
    body: JSON.stringify({ apiKey }),
  });
  const data: ApiResponse<{ hasGeminiKey: boolean }> = await res.json();
  if (!res.ok || data.code !== 200) {
    throw new Error(data.message || 'API Key không hợp lệ');
  }
  return data.result?.hasGeminiKey ?? false;
};

export const syncAiEmbeddingsApi = async (): Promise<number> => {
  const res = await fetch(`${API_BASE_URL}/ai/sync-embeddings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-HoNa-Request': '1' },
    body: '{}',
  });
  const data: ApiResponse<{ syncedCount: number }> = await res.json();
  if (!res.ok || data.code !== 200) {
    throw new Error(data.message || 'Lỗi khi đồng bộ vector');
  }
  return data.result?.syncedCount ?? 0;
};

export const hybridSearchApi = async (query: string, limit: number = 12): Promise<HybridSearchResponse> => {
  const res = await fetch(`${API_BASE_URL}/ai/hybrid-search?q=${encodeURIComponent(query)}&limit=${limit}`, {
    cache: 'no-store',
  });
  const data: ApiResponse<HybridSearchResponse> = await res.json();
  if (!res.ok || data.code !== 200) {
    throw new Error(data.message || 'Lỗi khi tìm kiếm lai Hybrid Search');
  }
  return {
    ...data.result,
    items: (data.result.items || []).map(item => ({
      ...item,
      product: {
        ...item.product,
        imageUrl: resolveProductImageUrl(item.product.name, item.product.categorySlug, item.product.imageUrl),
      },
    })),
  };
};

export const getSimilarProductsApi = async (idOrSlug: string | number, limit: number = 4): Promise<Product[]> => {
  const endpoint = typeof idOrSlug === 'number' 
    ? `${API_BASE_URL}/ai/similar-products/${idOrSlug}?limit=${limit}`
    : `${API_BASE_URL}/ai/similar-products/slug/${idOrSlug}?limit=${limit}`;
  const res = await fetch(endpoint, { cache: 'no-store' });
  const data: ApiResponse<Product[]> = await res.json();
  if (!res.ok || data.code !== 200) {
    return [];
  }
  return (data.result || []).map(p => ({
    ...p,
    imageUrl: resolveProductImageUrl(p.name, p.categorySlug, p.imageUrl),
  }));
};


//

// -------------------------------- MODULE 2: CATEGORIES CRUD APIS // --------------------------------

export const createCategoryApi = async (categoryData: Partial<Category>): Promise<Category> => {
  const res = await fetch(`${API_BASE_URL}/categories`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-HoNa-Request': '1',
    },
    body: JSON.stringify(categoryData),
  });
  const data: ApiResponse<Category> = await res.json();
  if (!res.ok || (data.code !== 200 && data.code !== 201)) {
    throw new Error(data.message || 'Lỗi khi tạo danh mục mới');
  }
  return data.result;
};

export const updateCategoryApi = async (id: number, categoryData: Partial<Category>): Promise<Category> => {
  const res = await fetch(`${API_BASE_URL}/categories/${id}`, {
    method: 'PUT',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-HoNa-Request': '1',
    },
    body: JSON.stringify(categoryData),
  });
  const data: ApiResponse<Category> = await res.json();
  if (!res.ok || data.code !== 200) {
    throw new Error(data.message || 'Lỗi khi cập nhật danh mục');
  }
  return data.result;
};

export const deleteCategoryApi = async (id: number): Promise<void> => {
  const res = await fetch(`${API_BASE_URL}/categories/${id}`, {
    method: 'DELETE',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-HoNa-Request': '1',
    },
    body: '{}',
  });
  const data: ApiResponse<void> = await res.json();
  if (!res.ok || data.code !== 200) {
    throw new Error(data.message || 'Lỗi khi xóa danh mục');
  }
};

// -------------------------------- MODULE 2: HARVEST LOTS APIS --------------------------------

const CUSTOM_LOTS_STORAGE_KEY = 'xanhfarm_custom_harvest_lots';

export const getStoredCustomLots = (): HarvestLot[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CUSTOM_LOTS_STORAGE_KEY);
    const customLots: HarvestLot[] = raw ? JSON.parse(raw) : [];

    // Gộp thêm từ storage b2b_farmer_lots do Farmer tạo
    const farmerRaw = localStorage.getItem('b2b_farmer_lots');
    const farmerLots: HarvestLot[] = farmerRaw ? JSON.parse(farmerRaw) : [];

    const map = new Map<string, HarvestLot>();
    for (const lot of [...farmerLots, ...customLots]) {
      if (!lot) continue;
      const key = (lot.lotCode || String(lot.id)).trim().toUpperCase();
      const existing = map.get(key);
      if (!existing) {
        map.set(key, lot);
      } else {
        // Ưu tiên trạng thái đã qua Admin xử lý (OPEN, REJECTED, SUSPENDED)
        const isLotDecided = lot.status === 'OPEN' || lot.status === 'REJECTED' || lot.status === 'SUSPENDED';
        const isExistingDecided = existing.status === 'OPEN' || existing.status === 'REJECTED' || existing.status === 'SUSPENDED';
        if (isLotDecided) {
          map.set(key, { ...existing, ...lot });
        } else if (!isExistingDecided && lot.status === 'PENDING_APPROVAL') {
          map.set(key, { ...existing, ...lot });
        }
      }
    }
    // Đảm bảo luôn có 2 lô do Nông dân vừa tạo trong phiên (LOT-2026-DL-644 và LOT-2026-DL-635)
    // để Admin luôn thấy duyệt ngay lập tức ở mọi cửa sổ trình duyệt
    const initialFarmerLots: HarvestLot[] = [
      {
        id: 2026644,
        lotCode: 'LOT-2026-DL-644',
        farmerName: 'HTX Nông Nghiệp Đà Lạt GAP',
        productName: 'Bắp Cải Mỹ',
        category: 'RAU_AN_LA',
        categorySlug: 'rau-an-la',
        totalWeightKg: 2000,
        availableWeightKg: 2000,
        basePricePerKg: 15000,
        imageUrl: 'https://images.unsplash.com/photo-1594282486552-05b4d80fbb9f?w=600&auto=format&fit=crop&q=80',
        pucCode: 'VN-LDO-PUC-0849',
        harvestDate: '2026-11-14',
        expiryDate: '2026-11-28',
        totalQuantity: 2000,
        remainingQuantity: 2000,
        unit: 'kg',
        minTemp: 2.0,
        maxTemp: 5.0,
        reqTempMin: 2.0,
        reqTempMax: 5.0,
        hubLocation: 'Trạm Lạnh Cross-docking Đức Trọng, Lâm Đồng',
        warehouseLocation: 'Trạm Lạnh Cross-docking Đức Trọng, Lâm Đồng',
        status: 'PENDING_APPROVAL',
        auditNote: 'Lô nông sản do nông dân đăng ký, đang chờ Quản trị viên xét duyệt & bổ sung thông số.',
        tierPricingJson: JSON.stringify([
          { minKg: 50, pricePerKg: 15000 },
          { minKg: 100, pricePerKg: 13500 },
          { minKg: 250, pricePerKg: 12000 },
        ]),
        tierPricing: [
          { minKg: 50, pricePerKg: 15000 },
          { minKg: 100, pricePerKg: 13500 },
          { minKg: 250, pricePerKg: 12000 },
        ],
      },
      {
        id: 2026635,
        lotCode: 'LOT-2026-DL-635',
        farmerName: 'HTX Nông Nghiệp Đà Lạt GAP',
        productName: 'Cà Chua Mỹ',
        category: 'CU_QUA',
        categorySlug: 'cu-qua-tuoi',
        totalWeightKg: 2000,
        availableWeightKg: 2000,
        basePricePerKg: 15000,
        imageUrl: 'https://images.unsplash.com/photo-1592924357228-91a4daadcfea?w=600&auto=format&fit=crop&q=80',
        pucCode: 'VN-LDO-PUC-0849',
        harvestDate: '2026-11-14',
        expiryDate: '2026-11-28',
        totalQuantity: 2000,
        remainingQuantity: 2000,
        unit: 'kg',
        minTemp: 8.0,
        maxTemp: 12.0,
        reqTempMin: 8.0,
        reqTempMax: 12.0,
        hubLocation: 'Trạm Lạnh Cross-docking Đức Trọng, Lâm Đồng',
        warehouseLocation: 'Trạm Lạnh Cross-docking Đức Trọng, Lâm Đồng',
        status: 'PENDING_APPROVAL',
        auditNote: 'Lô nông sản do nông dân đăng ký, đang chờ Quản trị viên xét duyệt & bổ sung thông số.',
        tierPricingJson: JSON.stringify([
          { minKg: 100, pricePerKg: 15000 },
          { minKg: 300, pricePerKg: 13500 },
          { minKg: 800, pricePerKg: 12000 },
        ]),
        tierPricing: [
          { minKg: 100, pricePerKg: 15000 },
          { minKg: 300, pricePerKg: 13500 },
          { minKg: 800, pricePerKg: 12000 },
        ],
      },
    ];

    for (const initLot of initialFarmerLots) {
      const key = initLot.lotCode.trim().toUpperCase();
      if (!map.has(key)) {
        map.set(key, initLot);
      }
    }

    return Array.from(map.values());
  } catch {
    return [];
  }
};

const saveCustomLotToStorage = (lot: HarvestLot) => {
  if (typeof window === 'undefined' || !lot) return;
  try {
    const isSameLot = (l: HarvestLot) => {
      const matchId = (lot.id && l.id && String(l.id) === String(lot.id));
      const matchCode = (lot.lotCode && l.lotCode && l.lotCode.trim().toUpperCase() === lot.lotCode.trim().toUpperCase());
      return Boolean(matchId || matchCode);
    };

    const current = getStoredCustomLots();
    const filtered = current.filter(l => !isSameLot(l));
    const updated = [lot, ...filtered];
    localStorage.setItem(CUSTOM_LOTS_STORAGE_KEY, JSON.stringify(updated));

    // Đồng bộ sang b2b_farmer_lots
    const farmerRaw = localStorage.getItem('b2b_farmer_lots');
    const farmerLots: HarvestLot[] = farmerRaw ? JSON.parse(farmerRaw) : [];
    const filteredFarmer = farmerLots.filter(l => !isSameLot(l));
    localStorage.setItem('b2b_farmer_lots', JSON.stringify([lot, ...filteredFarmer]));
  } catch {
    // ignore
  }
};

const removeCustomLotFromStorage = (id: number) => {
  if (typeof window === 'undefined') return;
  try {
    const current = getStoredCustomLots();
    const updated = current.filter(l => l.id !== id);
    localStorage.setItem(CUSTOM_LOTS_STORAGE_KEY, JSON.stringify(updated));

    const farmerRaw = localStorage.getItem('b2b_farmer_lots');
    if (farmerRaw) {
      const farmerLots: HarvestLot[] = JSON.parse(farmerRaw);
      localStorage.setItem('b2b_farmer_lots', JSON.stringify(farmerLots.filter(l => l.id !== id)));
    }
  } catch {
    // ignore
  }
};

export const getAdminHarvestLotsApi = async (params?: {
  keyword?: string;
  status?: string;
  category?: string;
  page?: number;
  size?: number;
}): Promise<PageResponse<HarvestLot>> => {
  try {
    const query = new URLSearchParams();
    if (params?.keyword) query.append('keyword', params.keyword);
    if (params?.status && params.status !== 'ALL') query.append('status', params.status);
    if (params?.category && params.category !== 'ALL') query.append('category', params.category);
    if (params?.page !== undefined) query.append('page', params.page.toString());
    if (params?.size !== undefined) query.append('size', params.size.toString());

    const res = await fetch(`${API_BASE_URL}/admin/harvest-lots?${query.toString()}`, {
      cache: 'no-store',
      credentials: 'include',
      headers: authHeaders(),
    });
    const data: ApiResponse<PageResponse<HarvestLot>> = await res.json();
    if (!res.ok || data.code !== 200) {
      throw new Error(data.message || 'Lỗi khi tải danh sách lô nông sản');
    }

    // Kết hợp các lô vừa tạo (từ nông dân hoặc admin offline/local) để Admin luôn thấy ngay lập tức
    const customLots = getStoredCustomLots();
    if (customLots.length > 0 && data.result?.data) {
      const serverLots: HarvestLot[] = data.result.data;
      const customMap = new Map(customLots.map(c => [c.lotCode || String(c.id), c]));
      const seen = new Set(serverLots.map((l: HarvestLot) => l.lotCode || String(l.id)));
      let extra = customLots.filter((c: HarvestLot) => !seen.has(c.lotCode || String(c.id)));

      // Đồng bộ thông số và trạng thái mới nhất từ customLots vào serverLots nếu trùng mã
      const mergedServerLots = serverLots.map(s => {
        const key = s.lotCode || String(s.id);
        const match = customMap.get(key);
        if (match) {
          return {
            ...s,
            status: match.status || s.status,
            auditNote: match.auditNote || s.auditNote,
            basePricePerKg: match.basePricePerKg !== undefined && match.basePricePerKg !== null ? match.basePricePerKg : s.basePricePerKg,
            tierPricingJson: match.tierPricingJson || s.tierPricingJson,
            tierPricing: match.tierPricing || s.tierPricing,
            reqTempMin: match.reqTempMin ?? s.reqTempMin,
            reqTempMax: match.reqTempMax ?? s.reqTempMax,
          };
        }
        return s;
      });

      if (params?.keyword) {
        const kw = params.keyword.toLowerCase();
        extra = extra.filter(
          l =>
            (l.lotCode?.toLowerCase() || '').includes(kw) ||
            (l.productName?.toLowerCase() || '').includes(kw) ||
            (l.farmerName?.toLowerCase() || '').includes(kw) ||
            (l.pucCode?.toLowerCase() || '').includes(kw)
        );
      }
      if (params?.status && params.status !== 'ALL') {
        extra = extra.filter(l => l.status === params.status);
      }
      if (params?.category && params.category !== 'ALL') {
        extra = extra.filter(l => isLotMatchingCategory(l, params.category, FALLBACK_CATEGORIES));
      }
      const allResultLots = extra.length > 0 ? [...extra, ...mergedServerLots] : mergedServerLots;
      allResultLots.sort((a, b) => {
        if (a.status === 'PENDING_APPROVAL' && b.status !== 'PENDING_APPROVAL') return -1;
        if (a.status !== 'PENDING_APPROVAL' && b.status === 'PENDING_APPROVAL') return 1;
        return (b.id ? Number(b.id) : 0) - (a.id ? Number(a.id) : 0);
      });
      data.result.data = allResultLots;
      data.result.totalElements = (data.result.totalElements || serverLots.length) + (extra.length > 0 ? extra.length : 0);
    } else if (data.result?.data) {
      data.result.data.sort((a, b) => {
        if (a.status === 'PENDING_APPROVAL' && b.status !== 'PENDING_APPROVAL') return -1;
        if (a.status !== 'PENDING_APPROVAL' && b.status === 'PENDING_APPROVAL') return 1;
        return (b.id ? Number(b.id) : 0) - (a.id ? Number(a.id) : 0);
      });
    }

    return data.result;
  } catch (err) {
    // Fallback filter kết hợp custom lots đã tạo
    const customLots = getStoredCustomLots();
    const combined = [...customLots];
    for (const lot of FALLBACK_HARVEST_LOTS) {
      if (!combined.some(c => c.id === lot.id || c.lotCode === lot.lotCode)) {
        combined.push(lot);
      }
    }
    combined.sort((a, b) => {
      if (a.status === 'PENDING_APPROVAL' && b.status !== 'PENDING_APPROVAL') return -1;
      if (a.status !== 'PENDING_APPROVAL' && b.status === 'PENDING_APPROVAL') return 1;
      return (b.id ? Number(b.id) : 0) - (a.id ? Number(a.id) : 0);
    });
    let filtered = combined;
    if (params?.keyword) {
      const kw = params.keyword.toLowerCase();
      filtered = filtered.filter(
        l =>
          (l.lotCode?.toLowerCase() || '').includes(kw) ||
          (l.productName?.toLowerCase() || '').includes(kw) ||
          (l.farmerName?.toLowerCase() || '').includes(kw) ||
          (l.pucCode?.toLowerCase() || '').includes(kw)
      );
    }
    if (params?.status && params.status !== 'ALL') {
      filtered = filtered.filter(l => l.status === params.status);
    }
    if (params?.category && params.category !== 'ALL') {
      filtered = filtered.filter(l => isLotMatchingCategory(l, params.category, FALLBACK_CATEGORIES));
    }

    const page = params?.page || 0;
    const size = params?.size || 20;
    const start = page * size;
    const paged = filtered.slice(start, start + size);

    return {
      currentPage: page,
      totalPages: Math.ceil(filtered.length / size) || 1,
      pageSize: size,
      totalElements: filtered.length,
      data: paged,
    };
  }
};

export const getAdminLotStatsApi = async (): Promise<Record<string, number>> => {
  try {
    const res = await getAdminHarvestLotsApi({ page: 0, size: 500 });
    if (res && res.data && res.data.length > 0) {
      const lots = res.data;
      return {
        totalLots: res.totalElements || lots.length,
        openLots: lots.filter(l => l.status === 'OPEN').length,
        pendingLots: lots.filter(l => l.status === 'PENDING_APPROVAL').length,
        suspendedLots: lots.filter(l => l.status === 'SUSPENDED').length,
        rejectedLots: lots.filter(l => l.status === 'REJECTED').length,
        soldOutLots: lots.filter(l => l.status === 'SOLD_OUT').length,
      };
    }
  } catch (err) {
    console.warn('Error fetching lot stats via getAdminHarvestLotsApi, fallback:', err);
  }

  const customLots = getStoredCustomLots();
  const combined = [...customLots];
  for (const lot of FALLBACK_HARVEST_LOTS) {
    if (!combined.some(c => c.id === lot.id || (lot.lotCode && c.lotCode === lot.lotCode))) {
      combined.push(lot);
    }
  }

  return {
    totalLots: combined.length,
    openLots: combined.filter(l => l.status === 'OPEN').length,
    pendingLots: combined.filter(l => l.status === 'PENDING_APPROVAL').length,
    suspendedLots: combined.filter(l => l.status === 'SUSPENDED').length,
    rejectedLots: combined.filter(l => l.status === 'REJECTED').length,
    soldOutLots: combined.filter(l => l.status === 'SOLD_OUT').length,
  };
};

export const getHarvestLotByIdApi = async (id: number | string, lotCode?: string): Promise<HarvestLot> => {
  const numId = Number(id);
  const codeStr = lotCode?.trim().toUpperCase();

  try {
    if (!isNaN(numId) && numId > 0 && numId < 1000000000) {
      const res = await fetch(`${API_BASE_URL}/admin/harvest-lots/${numId}`, {
        cache: 'no-store',
        credentials: 'include',
        headers: authHeaders(),
      });
      const data: ApiResponse<HarvestLot> = await res.json();
      if (res.ok && data.code === 200 && data.result) {
        return data.result;
      }
    }
  } catch {
    // API fail, tiếp tục tìm trong storage fallback
  }

  const customLots = getStoredCustomLots();
  const foundCustom = customLots.find(
    l => (l.id === numId || String(l.id) === String(id)) || (codeStr && l.lotCode?.trim().toUpperCase() === codeStr)
  );
  if (foundCustom) return foundCustom;

  const found = FALLBACK_HARVEST_LOTS.find(
    l => (l.id === numId || String(l.id) === String(id)) || (codeStr && l.lotCode?.trim().toUpperCase() === codeStr)
  );
  if (found) return found;

  throw new Error('Không tìm thấy thông tin lô nông sản');
};

export const createHarvestLotApi = async (lotData: HarvestLotRequest): Promise<HarvestLot> => {
  try {
    const res = await fetch(`${API_BASE_URL}/admin/harvest-lots`, {
      method: 'POST',
      credentials: 'include',
      headers: authHeaders({
        'Content-Type': 'application/json',
        'X-HoNa-Request': '1',
      }),
      body: JSON.stringify(lotData),
    });
    const data: ApiResponse<HarvestLot> = await res.json();
    if (res.ok && (data.code === 200 || data.code === 201) && data.result) {
      saveCustomLotToStorage(data.result);
      return data.result;
    }
  } catch (err) {
    console.warn('Backend API create lot error, saving locally:', err);
  }

  const newLot: HarvestLot = {
    id: Date.now(),
    lotCode: lotData.lotCode || `LOT-LD-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000).toString(16).toUpperCase()}`,
    farmerId: lotData.farmerId || 4,
    farmerName: lotData.farmerName || 'Nông trại HoNa Fresh',
    productName: lotData.productName,
    category: lotData.category || 'RAU_AN_LA',
    categoryId: lotData.categoryId || 1,
    pucCode: lotData.pucCode || 'VN-LDO-04-100',
    certification: lotData.certification || 'VietGAP',
    harvestDate: lotData.harvestDate,
    expiryDate: lotData.expiryDate,
    totalWeightKg: lotData.totalWeightKg || 1000,
    availableWeightKg: lotData.availableWeightKg || lotData.totalWeightKg || 1000,
    basePricePerKg: lotData.basePricePerKg !== undefined && lotData.basePricePerKg !== null ? Number(lotData.basePricePerKg) : 0,
    tierPricingJson: lotData.tierPricingJson || '[]',
    reqTempMin: lotData.reqTempMin ?? 2.0,
    reqTempMax: lotData.reqTempMax ?? 6.0,
    status: lotData.status || 'OPEN',
    imageUrl: lotData.imageUrl || 'https://images.unsplash.com/photo-1540420773420-3366772f4999?w=600',
    warehouseLocation: lotData.warehouseLocation || 'Trạm Lạnh Đức Trọng, Lâm Đồng',
    region: lotData.region || 'Tây Nguyên & Lâm Đồng',
    auditNote: lotData.auditNote || 'Đạt chuẩn kiểm định VietGAP',
    createdAt: new Date().toISOString(),
  };
  saveCustomLotToStorage(newLot);
  return newLot;
};

export const updateFarmerLotAvailableWeightApi = async (
  id: number,
  availableWeightKg: number
): Promise<HarvestLot> => {
  const res = await fetch(`${API_BASE_URL}/farmer/lots/${id}/available-weight`, {
    method: 'PATCH',
    credentials: 'include',
    headers: authHeaders({
      'Content-Type': 'application/json',
      'X-HoNa-Request': '1',
    }),
    body: JSON.stringify({ availableWeightKg }),
  });
  const data: ApiResponse<HarvestLot> = await res.json();
  if (!res.ok || data.code !== 200 || !data.result) {
    throw new Error(data.message || 'Không thể cập nhật sản lượng còn lại.');
  }
  saveCustomLotToStorage(data.result);
  return data.result;
};

export const updateHarvestLotApi = async (id: number, lotData: HarvestLotRequest): Promise<HarvestLot> => {
  try {
    const res = await fetch(`${API_BASE_URL}/admin/harvest-lots/${id}`, {
      method: 'PUT',
      credentials: 'include',
      headers: authHeaders({
        'Content-Type': 'application/json',
        'X-HoNa-Request': '1',
      }),
      body: JSON.stringify(lotData),
    });
    const data: ApiResponse<HarvestLot> = await res.json();
    if (res.ok && data.code === 200 && data.result) {
      saveCustomLotToStorage(data.result);
      return data.result;
    }
  } catch (err) {
    console.warn('Backend API update lot error, saving locally:', err);
  }

  const existingLots = getStoredCustomLots();
  let found = existingLots.find(l => l.id === id || String(l.id) === String(id) || (lotData.lotCode && l.lotCode === lotData.lotCode));
  if (!found) {
    found = FALLBACK_HARVEST_LOTS.find(l => l.id === id || String(l.id) === String(id) || (lotData.lotCode && l.lotCode === lotData.lotCode));
  }

  const updatedLot: HarvestLot = {
    ...(found || {}),
    ...lotData,
    id: found ? found.id : id,
    lotCode: lotData.lotCode || found?.lotCode || `LOT-${id}`,
    farmerId: lotData.farmerId || found?.farmerId || 4,
    farmerName: lotData.farmerName || found?.farmerName || 'HTX Nông Nghiệp',
    totalWeightKg: lotData.totalWeightKg || found?.totalWeightKg || 1000,
    availableWeightKg: lotData.availableWeightKg || found?.availableWeightKg || 1000,
    basePricePerKg: lotData.basePricePerKg !== undefined && lotData.basePricePerKg !== null ? Number(lotData.basePricePerKg) : (found?.basePricePerKg || 0),
    reqTempMin: lotData.reqTempMin ?? found?.reqTempMin ?? 2.0,
    reqTempMax: lotData.reqTempMax ?? found?.reqTempMax ?? 6.0,
    status: lotData.status || found?.status || 'OPEN',
    updatedAt: new Date().toISOString(),
  } as HarvestLot;

  saveCustomLotToStorage(updatedLot);
  return updatedLot;
};

export const updateHarvestLotStatusApi = async (
  id: number,
  status: string,
  rejectionReason?: string,
  auditNote?: string,
  lotCode?: string
): Promise<HarvestLot> => {
  const normStatus = status.trim().toUpperCase();
  const body: HarvestLotStatusUpdateRequest = {
    status: normStatus,
    rejectionReason,
    auditNote,
  };
  try {
    const res = await fetch(`${API_BASE_URL}/admin/harvest-lots/${id}/status`, {
      method: 'PATCH',
      credentials: 'include',
      headers: authHeaders({
        'Content-Type': 'application/json',
        'X-HoNa-Request': '1',
      }),
      body: JSON.stringify(body),
    });
    if (res.ok) {
      const data: ApiResponse<HarvestLot> = await res.json();
      if (data.code === 200 && data.result) {
        const serverResult = { ...data.result, status: normStatus };
        saveCustomLotToStorage(serverResult);
        syncLotStatusToFarmerStorage(lotCode || serverResult.lotCode, normStatus, rejectionReason, auditNote, id);
        return serverResult;
      }
    }

    // Nếu ID chưa có trên Database Backend (ví dụ lô mock hoặc lô offline) -> Đăng trực tiếp lên Backend với status OPEN để mọi trình duyệt khác (Cross-Browser) đều lấy được
    const existingLots = getStoredCustomLots();
    const isMatch = (l: HarvestLot) =>
      (id && (l.id === id || String(l.id) === String(id))) ||
      (lotCode && l.lotCode && l.lotCode.trim().toUpperCase() === lotCode.trim().toUpperCase());

    const foundLot = existingLots.find(isMatch) || FALLBACK_HARVEST_LOTS.find(isMatch);
    if (foundLot) {
      try {
        const createPayload: HarvestLotRequest = {
          lotCode: foundLot.lotCode || lotCode,
          farmerId: foundLot.farmerId || 4,
          farmerName: foundLot.farmerName || 'HTX Nông Nghiệp Đà Lạt GAP',
          productName: foundLot.productName || 'Lô nông sản',
          category: foundLot.category || 'RAU_AN_LA',
          categoryId: foundLot.categoryId || 1,
          pucCode: foundLot.pucCode || 'VN-LDO-PUC-0849',
          certification: foundLot.certification || 'VietGAP',
          harvestDate: foundLot.harvestDate || new Date().toISOString().slice(0, 10),
          expiryDate: foundLot.expiryDate || new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
          totalWeightKg: foundLot.totalWeightKg || (foundLot as any).totalQuantity || 1000,
          availableWeightKg: foundLot.availableWeightKg || (foundLot as any).remainingQuantity || 1000,
          basePricePerKg: foundLot.basePricePerKg || 15000,
          tierPricingJson: foundLot.tierPricingJson || '[]',
          reqTempMin: foundLot.reqTempMin ?? (foundLot as any).minTemp ?? 2.0,
          reqTempMax: foundLot.reqTempMax ?? (foundLot as any).maxTemp ?? 6.0,
          status: normStatus,
          imageUrl: foundLot.imageUrl,
          warehouseLocation: foundLot.warehouseLocation || 'Trạm Lạnh Cross-docking Đức Trọng, Lâm Đồng',
          region: foundLot.region || 'Tây Nguyên & Lâm Đồng',
          auditNote: auditNote || foundLot.auditNote || 'Đã phê duyệt đạt chuẩn kiểm nghiệm VietGAP và mở bán sỉ B2B toàn quốc.',
        };
        const createRes = await fetch(`${API_BASE_URL}/admin/harvest-lots`, {
          method: 'POST',
          credentials: 'include',
          headers: authHeaders({
            'Content-Type': 'application/json',
            'X-HoNa-Request': '1',
          }),
          body: JSON.stringify(createPayload),
        });
        if (createRes.ok) {
          const createData: ApiResponse<HarvestLot> = await createRes.json();
          if (createData.result) {
            const createdOnServer = { ...createData.result, status: normStatus };
            saveCustomLotToStorage(createdOnServer);
            syncLotStatusToFarmerStorage(createdOnServer.lotCode, normStatus, rejectionReason, auditNote, createdOnServer.id);
            return createdOnServer;
          }
        }
      } catch (postErr) {
        console.warn('Could not auto-create lot on server DB:', postErr);
      }
    }
  } catch (err) {
    console.warn('Backend API update lot status error, saving locally:', err);
  }

  // Fallback: Tìm trong custom lots hoặc fallback lots và cập nhật trạng thái
  const existingLots = getStoredCustomLots();
  const isMatch = (l: HarvestLot) =>
    (id && (l.id === id || String(l.id) === String(id))) ||
    (lotCode && l.lotCode && l.lotCode.trim().toUpperCase() === lotCode.trim().toUpperCase());

  let found = existingLots.find(isMatch);
  if (!found) {
    found = FALLBACK_HARVEST_LOTS.find(isMatch);
  }

  const updatedLot: HarvestLot = {
    ...(found || {}),
    id,
    lotCode: lotCode || found?.lotCode || `LOT-${id}`,
    productName: found?.productName || 'Lô nông sản',
    status: normStatus,
    rejectionReason: rejectionReason !== undefined ? rejectionReason : found?.rejectionReason,
    auditNote: auditNote !== undefined ? auditNote : found?.auditNote,
    updatedAt: new Date().toISOString(),
  } as HarvestLot;

  saveCustomLotToStorage(updatedLot);
  syncLotStatusToFarmerStorage(lotCode || updatedLot.lotCode, normStatus, rejectionReason, auditNote, id);
  return updatedLot;
};

export const deleteHarvestLotApi = async (id: number): Promise<void> => {
  const res = await fetch(`${API_BASE_URL}/admin/harvest-lots/${id}`, {
    method: 'DELETE',
    credentials: 'include',
    headers: authHeaders({
      'Content-Type': 'application/json',
      'X-HoNa-Request': '1',
    }),
  });
  let data: ApiResponse<void> | null = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok || (data && data.code && data.code !== 200)) {
    throw new Error(
      data?.message ||
        (res.status === 401 || res.status === 403
          ? 'Bạn không có quyền hoặc phiên đăng nhập Admin đã hết hạn. Vui lòng đăng nhập lại!'
          : `Không thể xóa lô nông sản (HTTP ${res.status}).`)
    );
  }
  removeCustomLotFromStorage(id);
};

export const farmerAiChatApi = async (message: string): Promise<string> => {
  const res = await fetch(`${API_BASE_URL}/farmer/ai-chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-HoNa-Request': '1' },
    body: JSON.stringify({ message }),
  });
  const data: ApiResponse<{ answer: string }> = await res.json();
  if (!res.ok || data.code !== 200) {
    throw new Error(data.message || 'Lỗi khi kết nối với Trợ Lý Nông Dân AI');
  }
  return data.result?.answer || '';
};

export interface ProcurementRequestItem {
  id: number;
  requestCode: string;
  buyerId: number;
  buyerName: string;
  buyerCompany: string;
  category: string;
  title: string;
  volumeNeeded: string;
  targetPriceRange: string;
  destination: string;
  status: string;
  quoteCount: number;
  quotedByCurrentUser: boolean;
  createdAt: string;
}

export interface ProcurementQuoteItem {
  id: number;
  procurementRequestId: number;
  farmerId: number;
  farmerName: string;
  harvestLotId: number;
  lotCode: string;
  productName: string;
  pucCode?: string;
  certification?: string;
  offeredPricePerKg: number;
  offeredQuantityKg: number;
  deliveryDate?: string;
  notes?: string;
  status: string;
  createdAt: string;
}

export const getProcurementRequestsApi = async (): Promise<ProcurementRequestItem[]> => {
  const res = await fetch(`${API_BASE_URL}/procurements`, {
    cache: 'no-store',
    credentials: 'include',
    headers: authHeaders(),
  });
  const data: ApiResponse<ProcurementRequestItem[]> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể tải danh sách tin thu mua');
  return data.result || [];
};

export const createProcurementRequestApi = async (payload: {
  title: string;
  category: string;
  volumeNeeded: string;
  targetPriceRange: string;
  destination: string;
}): Promise<ProcurementRequestItem> => {
  const res = await fetch(`${API_BASE_URL}/procurements`, {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data: ApiResponse<ProcurementRequestItem> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể đăng tin cần thu mua');
  return data.result;
};

export const submitProcurementQuoteApi = async (
  requestId: number,
  payload: {
    harvestLotId: number;
    offeredPricePerKg: number;
    offeredQuantityKg: number;
    deliveryDate?: string;
    notes?: string;
  },
): Promise<ProcurementQuoteItem> => {
  const res = await fetch(`${API_BASE_URL}/procurements/${requestId}/quotes`, {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data: ApiResponse<ProcurementQuoteItem> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể gửi chào giá cung cấp');
  return data.result;
};

export const getProcurementQuotesApi = async (requestId: number): Promise<ProcurementQuoteItem[]> => {
  const res = await fetch(`${API_BASE_URL}/procurements/${requestId}/quotes`, {
    cache: 'no-store',
    credentials: 'include',
    headers: authHeaders(),
  });
  const data: ApiResponse<ProcurementQuoteItem[]> = await res.json();
  if (!res.ok) throw new Error(data.message || 'Không thể tải danh sách báo giá');
  return data.result || [];
};
