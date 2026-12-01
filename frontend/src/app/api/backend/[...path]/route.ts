import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'node:crypto';

const BACKEND = process.env.BACKEND_API_URL || 'http://localhost:8080/api/v1';
const ACCESS = 'hona_access';
const REFRESH = 'hona_refresh';
type Session = { accessToken: string; refreshToken: string; expiresInSeconds: number; refreshExpiresInSeconds: number };
const refreshing = new Map<string, Promise<Session | null>>();

async function rotate(raw: string): Promise<Session | null> {
  const key = createHash('sha256').update(raw).digest('hex');
  const pending = refreshing.get(key);
  if (pending) return pending;
  const task = (async () => {
    const response = await fetch(`${BACKEND}/auth/refresh-token`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: raw }), cache: 'no-store', signal: AbortSignal.timeout(15000) });
    if (!response.ok) return null;
    return (await response.json()).result as Session;
  })();
  refreshing.set(key, task);
  try { return await task; } finally { setTimeout(() => refreshing.delete(key), 3000); }
}

function sessionCookies(response: NextResponse, session: Session) {
  const options = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/' };
  response.cookies.set(ACCESS, session.accessToken, { ...options, maxAge: session.expiresInSeconds });
  response.cookies.set(REFRESH, session.refreshToken, { ...options, maxAge: session.refreshExpiresInSeconds });
}
function clear(response: NextResponse) { response.cookies.delete(ACCESS); response.cookies.delete(REFRESH); }

async function handle(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  if (path.some(p => !p || p === '.' || p === '..' || /[\\/]/.test(p))) return NextResponse.json({ message: 'Đường dẫn không hợp lệ' }, { status: 400 });
  const route = path.join('/');
  const mutating = !['GET', 'HEAD'].includes(request.method);
  const origin = process.env.APP_ORIGIN || request.nextUrl.origin;
  const reqOrigin = request.headers.get('origin');
  const validOrigin = !reqOrigin || reqOrigin === origin || reqOrigin === request.nextUrl.origin;
  const contentType = request.headers.get('content-type') || '';
  const isMultipart = contentType.startsWith('multipart/form-data');
  const isJson = contentType.startsWith('application/json');
  const hasNoBodyType = !contentType;
  if (mutating && (!validOrigin || request.headers.get('x-hona-request') !== '1' || (!isJson && !isMultipart && !hasNoBodyType))) {
    return NextResponse.json({ code: 403, message: 'Yêu cầu không cùng nguồn hoặc thiếu CSRF header' }, { status: 403 });
  }
  let access = request.cookies.get(ACCESS)?.value;
  const refresh = request.cookies.get(REFRESH)?.value;
  if (!access) {
    const authHeader = request.headers.get('authorization');
    if (authHeader?.startsWith('Bearer ')) {
      access = authHeader.substring(7).trim();
    }
  }
  let session: Session | null = null;
  try {
    const maxBytes = isMultipart ? 7_000_000 : 4_000_000;
    if (Number(request.headers.get('content-length') || 0) > maxBytes) return NextResponse.json({ message: 'Dữ liệu quá lớn' }, { status: 413 });
    let body: any = mutating ? (isMultipart ? await request.arrayBuffer() : await request.text()) : undefined;
    if (typeof body === 'string' && body.length === 0) body = undefined;
    if (body && (typeof body === 'string' ? body.length : body.byteLength) > maxBytes) return NextResponse.json({ message: 'Dữ liệu quá lớn' }, { status: 413 });
    if (route === 'auth/refresh-token' || route === 'auth/logout') {
      if (!refresh) {
        const response = NextResponse.json({ code: route.endsWith('logout') ? 200 : 401, message: 'Không có phiên' }, { status: route.endsWith('logout') ? 200 : 401 }); clear(response); return response;
      }
      if (route === 'auth/refresh-token') {
        session = await rotate(refresh);
        const response = NextResponse.json({ code: session ? 200 : 401, message: session ? 'Đã làm mới phiên' : 'Phiên đã hết hạn' }, { status: session ? 200 : 401 });
        if (session) sessionCookies(response, session); else clear(response);
        return response;
      }
      body = JSON.stringify({ refreshToken: refresh }); access = undefined;
    }
    const publicAuth = (route.startsWith('auth/') && !['auth/me', 'auth/profile', 'auth/logout-all', 'auth/google-link'].includes(route)) || route === 'uploads/images';
    if (!access && refresh && !publicAuth) { session = await rotate(refresh); access = session?.accessToken; }
    const url = `${BACKEND}/${path.map(encodeURIComponent).join('/')}${request.nextUrl.search}`;
    const baseHeaders: Record<string, string> = {
      'Content-Type': isMultipart ? contentType : 'application/json',
    };
    const upstream = (token?: string) =>
      fetch(url, {
        method: request.method,
        headers: {
          ...baseHeaders,
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body,
        cache: 'no-store',
        signal: AbortSignal.timeout(route.endsWith('iot/events') ? 65000 : 30000),
      });
    let result = await upstream(access);
    if (result.status === 401 && refresh && !publicAuth && !session) {
      session = await rotate(refresh);
      if (session) {
        access = session.accessToken;
        result = await upstream(access);
      }
    }
    if (result.ok && result.headers.get('content-type')?.includes('text/event-stream')) {
      const response = new NextResponse(result.body, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' } });
      if (session) sessionCookies(response, session); return response;
    }
    const text = await result.text();
    const data = text ? JSON.parse(text) : { code: result.status, message: result.ok ? 'OK' : 'Yêu cầu thất bại' };
    if (result.ok && data.result?.accessToken && data.result?.refreshToken) {
      session = { ...data.result } as Session;
      delete data.result.accessToken; delete data.result.refreshToken;
    }
    const response = NextResponse.json(data, { status: result.status, headers: { 'Cache-Control': 'no-store' } });
    // Capture token values before stripping the payload (session may reference data.result).
    if (session?.accessToken) sessionCookies(response, session);
    if (route === 'auth/logout' || route === 'auth/logout-all' || (result.status === 401 && !publicAuth && !session)) clear(response);
    return response;
  } catch {
    return NextResponse.json({ code: 503, message: 'Không kết nối được máy chủ. Vui lòng thử lại.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
