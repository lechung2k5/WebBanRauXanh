'use client';

import React, { useState, useEffect } from 'react';
import { Lock, AlertTriangle, X, Loader2 } from 'lucide-react';

interface LockAccountModalProps {
  isOpen: boolean;
  accountName: string;
  username?: string;
  submitting?: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}

const PRESET_REASONS = [
  'Vi phạm quy chế giao dịch hoặc điều khoản sử dụng hệ thống',
  'Cung cấp thông tin hồ sơ, chứng từ hoặc nguồn gốc nông sản sai lệch',
  'Nhân sự tạm ngưng công tác hoặc đã nghỉ việc tại kho',
  'Phát hiện dấu hiệu truy cập bất thường cần tạm khóa để xác minh',
];

export default function LockAccountModal({
  isOpen,
  accountName,
  username,
  submitting = false,
  onClose,
  onConfirm,
}: LockAccountModalProps) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setReason('');
      setError('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = reason.trim();
    if (trimmed.length < 5) {
      setError('Vui lòng nhập rõ lý do khóa tài khoản (tối thiểu 5 ký tự).');
      return;
    }
    setError('');
    onConfirm(trimmed);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-red-200 overflow-hidden animate-in zoom-in-95 duration-150">
        <div className="px-6 py-4 bg-red-50 border-b border-red-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5 text-red-800">
            <div className="w-9 h-9 rounded-xl bg-red-100 flex items-center justify-center">
              <Lock className="w-5 h-5 text-red-700" />
            </div>
            <div>
              <h3 className="text-base font-bold">Xác nhận khóa tài khoản</h3>
              <p className="text-xs text-red-700">
                {accountName} {username ? `(@${username})` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="p-1.5 rounded-lg text-red-700 hover:bg-red-100 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="flex items-start gap-2.5 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <p>
              Sau khi xác nhận, hệ thống sẽ <strong>thu hồi toàn bộ phiên đăng nhập</strong> và gửi thông báo qua{' '}
              <strong>WebSocket</strong> để <strong>đăng xuất ngay lập tức</strong> tài khoản này trên mọi thiết bị đang mở.
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1.5">
              Chọn nhanh lý do phổ biến
            </label>
            <div className="flex flex-wrap gap-1.5">
              {PRESET_REASONS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setReason(preset);
                    setError('');
                  }}
                  className={`text-left text-[11px] px-2.5 py-1.5 rounded-lg border transition cursor-pointer ${
                    reason === preset
                      ? 'bg-red-600 text-white border-red-600 font-semibold'
                      : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1.5">
              Lý do khóa tài khoản <span className="text-red-600">*</span>
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (error) setError('');
              }}
              placeholder="Nhập lý do cụ thể (sẽ hiển thị cho người dùng khi bị đăng xuất)..."
              className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm text-gray-900 focus:outline-none focus:border-red-500"
            />
            {error && <p className="mt-1 text-xs font-semibold text-red-600">{error}</p>}
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 rounded-xl border border-gray-300 text-xs font-bold text-gray-700 hover:bg-gray-50 cursor-pointer"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
              <span>{submitting ? 'Đang khóa...' : 'Xác nhận khóa tài khoản'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
