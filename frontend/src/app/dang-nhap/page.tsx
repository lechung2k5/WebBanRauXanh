'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import AuthForm from '@/components/AuthForm';
import { useApp } from '@/context/AppContext';
import { portalFor } from '@/services/auth';

export default function LoginPage() {
  const [isNativeMobile, setIsNativeMobile] = useState(false);
  const [lockedReason, setLockedReason] = useState<string | null>(null);
  const { currentUser, authLoading } = useApp();
  const router = useRouter();

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
      const isCap = Boolean(cap && (typeof cap.isNativePlatform !== 'function' || cap.isNativePlatform()));
      setIsNativeMobile(isCap);
      const savedReason = sessionStorage.getItem('hona_account_locked_reason');
      if (savedReason) {
        setLockedReason(savedReason);
        sessionStorage.removeItem('hona_account_locked_reason');
      }
    }
  }, []);

  useEffect(() => {
    if (!authLoading && currentUser?.roles && currentUser.roles.length > 0) {
      router.replace(portalFor(currentUser.roles));
    }
  }, [authLoading, currentUser, router]);

  return (
    <main className="min-h-screen bg-gradient-to-br from-[#F0F7F2] via-[#F9F9F5] to-[#EDF5EE] flex flex-col justify-center px-4 py-10">
      {/* Back link (Ẩn khi chạy trong app mobile Capacitor) */}
      {!isNativeMobile && (
        <div className="max-w-[520px] w-full mx-auto mb-5">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#10542C] hover:text-[#0d4524] transition-colors group"
          >
            <svg
              className="h-4 w-4 transition-transform group-hover:-translate-x-0.5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2.5}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
            Trang chủ
          </Link>
        </div>
      )}

      {/* Form card */}
      <div className="max-w-[520px] w-full mx-auto space-y-4">
        {lockedReason && (
          <div className="rounded-2xl border border-red-300 bg-red-50 px-5 py-4 text-sm text-red-900 shadow-xs">
            <p className="font-bold text-red-800">Tài khoản của bạn đã bị khóa và tự động đăng xuất</p>
            <p className="mt-1 text-xs leading-relaxed">
              <span className="font-semibold">Lý do:</span> {lockedReason}
            </p>
          </div>
        )}
        <section className="bg-white rounded-2xl border border-gray-200/80 px-7 py-8 shadow-[0_8px_32px_rgba(16,84,44,0.08)]">
          <AuthForm initialMode="login" />
        </section>
      </div>
    </main>
  );
}
