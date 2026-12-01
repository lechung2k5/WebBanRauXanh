'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { Product, CartItem, AuthResponse, Category } from '@/types';
import { getCurrentUserApi, logoutApi, getCategories, getStoredUser } from '@/services/api';
import { b2bWebSocket } from '@/services/websocketService';

interface AppContextType {
  cartItems: CartItem[];
  addToCart: (product: Product, quantity?: number) => void;
  updateQuantity: (productId: number | string, quantity: number) => void;
  removeFromCart: (productId: number | string) => void;
  clearCart: () => void;
  cartCount: number;
  cartTotal: number;
  currentUser: AuthResponse | null;
  authLoading: boolean;
  refreshUser: () => Promise<void>;
  setCurrentUser: (user: AuthResponse | null) => void;
  logout: () => Promise<void>;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  isAuthOpen: boolean;
  setIsAuthOpen: (open: boolean) => void;
  isLocationOpen: boolean;
  setIsLocationOpen: (open: boolean) => void;
  currentLocation: string;
  setCurrentLocation: (loc: string) => void;
  categories: Category[];
  isAiOpen: boolean;
  setIsAiOpen: (open: boolean) => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [currentUser, setCurrentUser] = useState<AuthResponse | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const refreshUser = async () => {
    const stored = getStoredUser();
    if (typeof window !== 'undefined' && !currentUser && !stored) {
      setCurrentUser(null);
      setAuthLoading(false);
      return;
    }
    try {
      const u = await getCurrentUserApi();
      setCurrentUser(u);
      if (typeof window !== 'undefined' && u) {
        localStorage.setItem('xanhfarm_user', JSON.stringify(u));
        sessionStorage.setItem('xanhfarm_user', JSON.stringify(u));
      }
    } catch {
      setCurrentUser(null);
      if (typeof window !== 'undefined') {
        localStorage.removeItem('xanhfarm_user');
        sessionStorage.removeItem('xanhfarm_user');
      }
    } finally {
      setAuthLoading(false);
    }
  };
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isLocationOpen, setIsLocationOpen] = useState(false);
  const [currentLocation, setCurrentLocation] = useState('Phường Bến Nghé, Quận 1, TP.HCM');
  const [categories, setCategories] = useState<Category[]>([]);
  const [isAiOpen, setIsAiOpen] = useState(false);

  // Load cart and stored user from localStorage on client mount (prevents SSR hydration mismatch)
  useEffect(() => {
    try {
      const savedCart = localStorage.getItem('xanhfarm_cart');
      if (savedCart) {
        setCartItems(JSON.parse(savedCart));
      }
    } catch {
      // ignore
    }

    try {
      const stored = getStoredUser();
      if (stored) {
        setCurrentUser(stored);
      }
    } catch {
      // ignore
    }

    void refreshUser();
    const sync = () => void refreshUser();
    const channel = new BroadcastChannel('hona-auth');
    channel.onmessage = sync;

    // Load categories
    getCategories().then(setCategories).catch(() => {});
    return () => { channel.close(); };
  }, []);

  // Lắng nghe sự kiện khóa tài khoản thời gian thực từ WebSocket STOMP
  useEffect(() => {
    if (!currentUser?.id) return;
    const unsub = b2bWebSocket.subscribeUserAuth(currentUser.id, (payload) => {
      if (payload?.action === 'ACCOUNT_LOCKED') {
        const reason = String(payload?.reason || 'Tài khoản của bạn đã bị khóa bởi quản trị viên.');
        if (typeof window !== 'undefined') {
          try {
            sessionStorage.setItem('hona_account_locked_reason', reason);
            localStorage.removeItem('xanhfarm_user');
            sessionStorage.removeItem('xanhfarm_user');
            localStorage.removeItem('user');
            localStorage.removeItem('token');
            const channel = new BroadcastChannel('hona-auth');
            channel.postMessage('logout');
            channel.close();
          } catch {}
        }
        setCurrentUser(null);
        void logoutApi().catch(() => {});
        if (typeof window !== 'undefined') {
          window.location.href = '/dang-nhap?locked=1';
        }
      }
    });
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void fetch('/api/backend/auth/refresh-token', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-HoNa-Request': '1' },
      }).catch(() => {});
    }, 20 * 60 * 1000);
    return () => {
      clearInterval(timer);
      unsub();
    };
  }, [currentUser?.id]);

  // Save cart to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('xanhfarm_cart', JSON.stringify(cartItems));
    } catch {
      // ignore
    }
  }, [cartItems]);

  const addToCart = (product: Product, quantity = 1) => {
    // Khách vãng lai: yêu cầu đăng nhập trước khi thêm vào giỏ
    if (!currentUser) {
      setIsAuthOpen(true);
      return;
    }
    window.location.assign('/lo-hang');
  };

  const updateQuantity = (productId: number | string, quantity: number) => {
    if (quantity <= 0) {
      removeFromCart(productId);
      return;
    }
    setCartItems((prev) =>
      prev.map((item) =>
        item.product.id === productId ? { ...item, quantity } : item
      )
    );
  };

  const removeFromCart = (productId: number | string) => {
    setCartItems((prev) => prev.filter((item) => item.product.id !== productId));
  };

  const clearCart = () => {
    setCartItems([]);
  };

  const logout = async () => {
    const isAdmin =
      currentUser?.roles?.includes('ROLE_ADMIN') ||
      (typeof window !== 'undefined' && window.location.pathname.startsWith('/admin'));

    if (typeof window !== 'undefined') {
      localStorage.removeItem('xanhfarm_user');
      sessionStorage.removeItem('xanhfarm_user');
    }
    setCurrentUser(null);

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

    if (typeof window !== 'undefined') {
      if (!window.location.pathname.startsWith('/portal/farmer')) {
        window.location.href = '/dang-nhap';
      }
    }
  };

  const cartCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  const cartTotal = cartItems.reduce(
    (sum, item) => sum + item.product.price * item.quantity,
    0
  );

  return (
    <AppContext.Provider
      value={{
        cartItems,
        addToCart,
        updateQuantity,
        removeFromCart,
        clearCart,
        cartCount,
        cartTotal,
        currentUser,
        authLoading,
        refreshUser,
        setCurrentUser,
        logout,
        isCartOpen,
        setIsCartOpen,
        isAuthOpen,
        setIsAuthOpen,
        isLocationOpen,
        setIsLocationOpen,
        currentLocation,
        setCurrentLocation,
        categories,
        isAiOpen,
        setIsAiOpen,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
