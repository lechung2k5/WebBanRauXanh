'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { User } from '@/types';
import {
  getAdminUsersPagedApi,
  toggleUserStatusApi,
  updateAdminUserKycApi,
} from '@/services/api';
import LockAccountModal from '@/components/admin/LockAccountModal';
import {
  Users,
  Loader2,
  Search,
  X,
  Lock,
  Unlock,
  CheckCircle2,
  XCircle,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
} from 'lucide-react';

const ROLE_OPTIONS = [
  { value: 'ALL', label: 'Tất cả vai trò' },
  { value: 'ROLE_ADMIN', label: 'Quản trị viên' },
  { value: 'ROLE_WAREHOUSE_MANAGER', label: 'Quản lý kho' },
  { value: 'ROLE_ACCOUNTANT', label: 'Kế toán' },
  { value: 'ROLE_WAREHOUSE_QC', label: 'Nhân viên kiểm định QC' },
  { value: 'ROLE_DRIVER', label: 'Tài xế xe lạnh' },
  { value: 'ROLE_FARMER', label: 'Nhà vườn / Hợp tác xã' },
  { value: 'ROLE_BUYER', label: 'Thương lái' },
  { value: 'ROLE_USER', label: 'Khách hàng' },
];

const ROLE_LABELS_VI: Record<string, { label: string; badgeClass: string }> = {
  ROLE_ADMIN: { label: 'Quản trị viên', badgeClass: 'bg-red-50 text-red-700 border-red-200' },
  ROLE_WAREHOUSE_MANAGER: { label: 'Quản lý kho', badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  ROLE_ACCOUNTANT: { label: 'Kế toán', badgeClass: 'bg-rose-50 text-rose-700 border-rose-200' },
  ROLE_WAREHOUSE_QC: { label: 'Nhân viên kiểm định QC', badgeClass: 'bg-teal-50 text-teal-700 border-teal-200' },
  ROLE_DRIVER: { label: 'Tài xế xe lạnh', badgeClass: 'bg-purple-50 text-purple-700 border-purple-200' },
  ROLE_FARMER: { label: 'Nhà vườn / Hợp tác xã', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  ROLE_BUYER: { label: 'Thương lái', badgeClass: 'bg-blue-50 text-blue-700 border-blue-200' },
  ROLE_USER: { label: 'Khách hàng', badgeClass: 'bg-gray-100 text-gray-700 border-gray-200' },
};

const KYC_BADGE: Record<string, { label: string; cls: string }> = {
  VERIFIED: { label: 'Đã xác minh KYC', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  PENDING: { label: 'Chờ duyệt KYC', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  REJECTED: { label: 'Từ chối KYC', cls: 'bg-red-50 text-red-700 border-red-200' },
};

export default function AdminUsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchKw, setSearchKw] = useState('');
  const [debouncedKw, setDebouncedKw] = useState('');
  const [selectedRole, setSelectedRole] = useState('ALL');
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [selectedKyc, setSelectedKyc] = useState('ALL');
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [totalElements, setTotalElements] = useState(0);
  const pageSize = 10;

  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [lockTarget, setLockTarget] = useState<User | null>(null);
  const [kycProcessingId, setKycProcessingId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedKw(searchKw);
      setPage(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchKw]);

  const fetchUsers = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
    }
    try {
      const res = await getAdminUsersPagedApi({
        page,
        size: pageSize,
        role: selectedRole,
        q: debouncedKw,
        enabled: selectedStatus,
        kyc: selectedKyc,
      });
      setUsers(res.data || []);
      setTotalPages(Math.max(1, res.totalPages || 1));
      setTotalElements(res.totalElements || 0);
    } catch (err) {
      if (!silent) {
        setFeedback({
          type: 'error',
          text: err instanceof Error ? err.message : 'Không thể tải danh sách tài khoản.',
        });
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, [page, pageSize, selectedRole, debouncedKw, selectedStatus, selectedKyc]);

  useEffect(() => {
    void fetchUsers();
  }, [fetchUsers]);

  const handleUnlockUser = async (user: User) => {
    setTogglingId(user.id);
    setFeedback(null);
    try {
      await toggleUserStatusApi(user.id);
      setUsers((prev) =>
        prev.map((u) => (u.id === user.id ? { ...u, enabled: true, lockReason: undefined } : u))
      );
      setFeedback({ type: 'success', text: `Đã mở khóa tài khoản ${user.fullName || user.username}.` });
      void fetchUsers(true);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Không thể mở khóa tài khoản.',
      });
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmLock = async (reason: string) => {
    if (!lockTarget) return;
    const target = lockTarget;
    setTogglingId(target.id);
    setFeedback(null);
    try {
      await toggleUserStatusApi(target.id, reason);
      setUsers((prev) =>
        prev.map((u) => (u.id === target.id ? { ...u, enabled: false, lockReason: reason } : u))
      );
      setFeedback({
        type: 'success',
        text: `Đã khóa tài khoản ${target.fullName || target.username} và gửi lệnh đăng xuất tức thì qua WebSocket.`,
      });
      setLockTarget(null);
      void fetchUsers(true);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Không thể khóa tài khoản.',
      });
    } finally {
      setTogglingId(null);
    }
  };

  const handleKycAction = async (user: User, status: 'VERIFIED' | 'REJECTED') => {
    let note = '';
    if (status === 'REJECTED') {
      const input = window.prompt(`Nhập lý do từ chối hồ sơ KYC của ${user.fullName || user.username}:`, '');
      if (input === null) return;
      if (!input.trim()) {
        alert('Vui lòng nhập lý do từ chối KYC.');
        return;
      }
      note = input.trim();
    }
    setKycProcessingId(user.id);
    setFeedback(null);
    try {
      const updated = await updateAdminUserKycApi(user.id, status, note);
      setUsers((prev) =>
        prev.map((u) =>
          u.id === user.id
            ? { ...u, kycStatus: updated.kycStatus || status, kycNote: updated.kycNote ?? note }
            : u
        )
      );
      setFeedback({
        type: 'success',
        text:
          status === 'VERIFIED'
            ? `Đã phê duyệt hồ sơ KYC cho ${user.fullName || user.username}.`
            : `Đã từ chối hồ sơ KYC của ${user.fullName || user.username}.`,
      });
      void fetchUsers(true);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Không thể cập nhật trạng thái KYC.',
      });
    } finally {
      setKycProcessingId(null);
    }
  };

  const renderRoleBadge = (role: string) => {
    const meta = ROLE_LABELS_VI[role] || {
      label: role.replace('ROLE_', ''),
      badgeClass: 'bg-gray-100 text-gray-700 border-gray-200',
    };
    return (
      <span
        key={role}
        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${meta.badgeClass}`}
      >
        {meta.label}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#10542C] flex items-center gap-2">
            <Users className="w-6 h-6" />
            <span>Quản lý Tài khoản, Phân quyền &amp; Xác minh KYC</span>
          </h1>
          <p className="text-xs text-gray-500 mt-1">
            Quản trị toàn bộ tài khoản trên sàn B2B, phê duyệt hồ sơ KYC đối tác và kiểm soát khóa tài khoản thời gian thực.
          </p>
        </div>
        <div className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl">
          Tổng số tài khoản: <span className="font-bold">{totalElements}</span>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-center justify-between ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-current opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Bộ lọc tìm kiếm & phân quyền */}
      <div className="bg-white rounded-2xl border border-[#EAECE8] p-4 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchKw}
            onChange={(e) => setSearchKw(e.target.value)}
            placeholder="Tìm tên, username, email, công ty..."
            className="w-full pl-9 pr-8 py-2 rounded-xl border border-gray-200 text-xs focus:outline-none focus:border-[#10542C]"
          />
          {searchKw && (
            <button
              type="button"
              onClick={() => setSearchKw('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <select
          value={selectedRole}
          onChange={(e) => {
            setSelectedRole(e.target.value);
            setPage(0);
          }}
          className="px-3 py-2 rounded-xl border border-gray-200 text-xs font-medium bg-white focus:outline-none focus:border-[#10542C]"
        >
          {ROLE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <select
          value={selectedStatus}
          onChange={(e) => {
            setSelectedStatus(e.target.value);
            setPage(0);
          }}
          className="px-3 py-2 rounded-xl border border-gray-200 text-xs font-medium bg-white focus:outline-none focus:border-[#10542C]"
        >
          <option value="ALL">Tất cả trạng thái</option>
          <option value="ACTIVE">Đang hoạt động</option>
          <option value="LOCKED">Đang bị khóa</option>
        </select>

        <select
          value={selectedKyc}
          onChange={(e) => {
            setSelectedKyc(e.target.value);
            setPage(0);
          }}
          className="px-3 py-2 rounded-xl border border-gray-200 text-xs font-medium bg-white focus:outline-none focus:border-[#10542C]"
        >
          <option value="ALL">Tất cả hồ sơ KYC</option>
          <option value="PENDING">Chờ duyệt KYC</option>
          <option value="VERIFIED">Đã xác minh KYC</option>
          <option value="REJECTED">Đã từ chối KYC</option>
        </select>
      </div>

      {/* Bảng danh sách tài khoản */}
      <div className="bg-white rounded-2xl border border-[#EAECE8] shadow-xs overflow-hidden">
        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center text-gray-500 gap-2">
            <Loader2 className="w-6 h-6 animate-spin text-[#10542C]" />
            <span className="text-xs">Đang tải danh sách tài khoản...</span>
          </div>
        ) : users.length === 0 ? (
          <div className="py-16 text-center text-xs text-gray-500">
            Không tìm thấy tài khoản nào phù hợp với bộ lọc hiện tại.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F6FAF7] border-b border-[#EAECE8] text-gray-600 uppercase text-[11px]">
                  <th className="py-3 px-4 font-bold">Tài khoản</th>
                  <th className="py-3 px-4 font-bold">Liên hệ &amp; Đơn vị</th>
                  <th className="py-3 px-4 font-bold">Vai trò phân quyền</th>
                  <th className="py-3 px-4 font-bold">Trạng thái KYC</th>
                  <th className="py-3 px-4 font-bold">Hoạt động</th>
                  <th className="py-3 px-4 font-bold text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {users.map((u) => {
                  const roles = u.roles && u.roles.length > 0 ? u.roles : ['ROLE_USER'];
                  const isPartner = roles.includes('ROLE_FARMER') || roles.includes('ROLE_BUYER');
                  const isAdmin = roles.includes('ROLE_ADMIN');
                  const kycMeta = KYC_BADGE[u.kycStatus || 'PENDING'] || KYC_BADGE.PENDING;

                  return (
                    <tr key={u.id} className="hover:bg-[#F9FBF9] transition-colors align-top">
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-gray-900">{u.fullName || '—'}</div>
                        <div className="text-[11px] text-gray-500 font-mono">@{u.username}</div>
                      </td>
                      <td className="py-3.5 px-4 space-y-0.5">
                        <div className="text-gray-800">{u.email || '—'}</div>
                        <div className="text-[11px] text-gray-500">{u.phone || 'Chưa cập nhật SĐT'}</div>
                        {u.companyName && (
                          <div className="text-[11px] font-medium text-[#10542C]">{u.companyName}</div>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap gap-1">{roles.map(renderRoleBadge)}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${kycMeta.cls}`}
                        >
                          <ShieldCheck className="w-3 h-3" />
                          {kycMeta.label}
                        </span>
                        {u.kycNote && (
                          <p className="text-[11px] text-gray-500 mt-1 max-w-[200px]">{u.kycNote}</p>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        {u.enabled ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            Đang hoạt động
                          </span>
                        ) : (
                          <div>
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-red-50 text-red-700 border border-red-200">
                              Đã bị khóa
                            </span>
                            {u.lockReason && (
                              <p className="text-[11px] text-red-600 mt-1 max-w-[210px]">
                                Lý do: {u.lockReason}
                              </p>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          {isPartner && u.kycStatus !== 'VERIFIED' && (
                            <button
                              type="button"
                              disabled={kycProcessingId === u.id}
                              onClick={() => void handleKycAction(u, 'VERIFIED')}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Duyệt KYC
                            </button>
                          )}
                          {isPartner && u.kycStatus === 'PENDING' && (
                            <button
                              type="button"
                              disabled={kycProcessingId === u.id}
                              onClick={() => void handleKycAction(u, 'REJECTED')}
                              className="px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Từ chối
                            </button>
                          )}
                          {!isAdmin &&
                            (u.enabled ? (
                              <button
                                type="button"
                                disabled={togglingId === u.id}
                                onClick={() => setLockTarget(u)}
                                className="px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <Lock className="w-3.5 h-3.5" />
                                Khóa tài khoản
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={togglingId === u.id}
                                onClick={() => void handleUnlockUser(u)}
                                className="px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <Unlock className="w-3.5 h-3.5" />
                                Mở khóa
                              </button>
                            ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Thanh phân trang */}
        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-gray-100 flex items-center justify-between text-xs text-gray-600 bg-[#FDFDFB]">
            <span>
              Trang <strong className="text-gray-900">{page + 1}</strong> / {totalPages} ({totalElements} tài khoản)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="px-2.5 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 disabled:opacity-40 cursor-pointer flex items-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Trước
              </button>
              <button
                type="button"
                disabled={page + 1 >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-2.5 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 disabled:opacity-40 cursor-pointer flex items-center gap-1"
              >
                Sau
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      <LockAccountModal
        isOpen={Boolean(lockTarget)}
        accountName={lockTarget?.fullName || lockTarget?.username || ''}
        username={lockTarget?.username}
        submitting={Boolean(lockTarget && togglingId === lockTarget.id)}
        onClose={() => setLockTarget(null)}
        onConfirm={(reason) => void handleConfirmLock(reason)}
      />
    </div>
  );
}
