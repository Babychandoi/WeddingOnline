'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Building2,
  Calendar,
  Check,
  Copy,
  Crown,
  ExternalLink,
  Grid,
  Heart,
  Image as ImageIcon,
  Loader2,
  LogOut,
  Mail,
  Plus,
  QrCode,
  Search,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import type { ManageableMemberRole, PublicWeddingDTO } from '@dco/database';
import {
  INVITATION_2D_TEMPLATES,
  INVITATION_TEMPLATES,
  TIER_CATALOG,
  type InvitationConfig,
  invitationAccess,
  isWalkthrough3DTemplate,
  resolveInvitationConfig,
} from '@dco/shared';
import { CardFace } from '@/components/invitation/CardFace';
import { invalidateAuthSummaryCache } from '@/components/home/AdminStudioSlot';
import { OAuthModal } from '@/components/hall/OAuthModal';

type CategoryFilter = 'all' | 'hall3d' | 'invite2d' | 'invite3d';

interface ManageableWeddingRow extends PublicWeddingDTO {
  myRole?: ManageableMemberRole;
  invitationConfig?: InvitationConfig;
}

interface AuthUser {
  id: string;
  displayName: string;
  email?: string | null;
  provider?: string;
  isPlatformAdmin?: boolean;
}

const ROLE_LABELS: Record<ManageableMemberRole, string> = {
  OWNER: 'Chủ tiệc',
  BRIDE: 'Cô dâu',
  GROOM: 'Chú rể',
  MC: 'MC dẫn tiệc',
};

const HALL_STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Chờ kích hoạt',
  TRIAL_ACTIVE: 'Đang dùng thử',
  EXPIRED_TRIAL: 'Hết hạn dùng thử',
  PUBLISHED_3D: 'Đang mở 3D',
  GRACE_PERIOD_7D: 'Gia hạn 7 ngày',
  ARCHIVED_2D_FOREVER: 'Lưu trữ 2D vĩnh viễn',
};

function formatDateVi(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return 'Chưa đặt ngày';
  return new Date(t).toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function classifyWedding(w: ManageableWeddingRow): 'hall3d' | 'invite2d' | 'invite3d' {
  if (!w.invitationOnly) return 'hall3d';
  const cfg = resolveInvitationConfig(w.invitationConfig, w);
  return isWalkthrough3DTemplate(cfg.templateId) ? 'invite3d' : 'invite2d';
}

export function MyWeddingsClient({ devAuthEnabled }: { devAuthEnabled: boolean }) {
  const [authChecked, setAuthChecked] = useState(false);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [showLoginModal, setShowLoginModal] = useState(false);

  const [weddings, setWeddings] = useState<ManageableWeddingRow[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState('');

  const [filter, setFilter] = useState<CategoryFilter>('all');
  const [query, setQuery] = useState('');
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

  const loadMine = useCallback(async () => {
    setListLoading(true);
    setListError('');
    try {
      const res = await fetch('/api/weddings?mine=1');
      if (res.status === 401) {
        setAuthUser(null);
        setWeddings([]);
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.error || 'Không tải được danh sách của bạn.');
      setWeddings(Array.isArray(data.weddings) ? data.weddings : []);
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Lỗi tải dữ liệu.');
    } finally {
      setListLoading(false);
    }
  }, []);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : { authenticated: false }))
      .then((d) => {
        if (d?.authenticated && d?.user) {
          setAuthUser(d.user);
        }
      })
      .catch(() => {})
      .finally(() => setAuthChecked(true));
  }, []);

  useEffect(() => {
    if (authUser) {
      loadMine();
    }
  }, [authUser, loadMine]);

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    invalidateAuthSummaryCache();
    setAuthUser(null);
    setWeddings([]);
  };

  const handleCopy = async (slug: string, path: string) => {
    if (typeof window === 'undefined') return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${path}`);
      setCopiedSlug(slug);
      setTimeout(() => setCopiedSlug((cur) => (cur === slug ? null : cur)), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const counts = useMemo(() => {
    const c = { all: weddings.length, hall3d: 0, invite2d: 0, invite3d: 0 };
    for (const w of weddings) {
      c[classifyWedding(w)] += 1;
    }
    return c;
  }, [weddings]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return weddings.filter((w) => {
      const cat = classifyWedding(w);
      if (filter !== 'all' && cat !== filter) return false;
      if (!q) return true;
      return (
        w.title.toLowerCase().includes(q) ||
        w.brideName.toLowerCase().includes(q) ||
        w.groomName.toLowerCase().includes(q) ||
        w.slug.toLowerCase().includes(q)
      );
    });
  }, [weddings, filter, query]);

  if (!authChecked) {
    return (
      <div className="mx-auto flex max-w-6xl items-center justify-center px-5 py-24">
        <div className="flex items-center gap-2.5 rounded-2xl border border-amber-200 bg-white px-5 py-3.5 text-sm font-semibold text-slate-700 shadow-sm">
          <Loader2 className="h-4 w-4 animate-spin text-rose-600" />
          Đang kiểm tra tài khoản &amp; không gian cưới của bạn...
        </div>
      </div>
    );
  }

  if (!authUser) {
    return (
      <div className="mx-auto max-w-5xl space-y-8 px-5 py-10 sm:px-6 sm:py-14">
        <section className="rounded-3xl border border-amber-200 bg-white p-6 shadow-sm sm:p-10">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-xl space-y-3">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-bold text-rose-700">
                <Sparkles className="h-3.5 w-3.5" /> Trung Tâm Quản Lý Cá Nhân
              </span>
              <h1 className="font-serif text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
                Quản Lý Không Gian &amp; Thiệp Cưới Của Tôi
              </h1>
              <p className="text-sm leading-relaxed text-slate-600">
                Đăng nhập để xem và chỉnh sửa toàn bộ <strong>Không gian cưới 3D</strong> (thay áo cưới Cô dâu &amp; Chú rể 3D, ghép mặt ảnh chân dung, sắp xếp sảnh Grid-Snap, xem sổ mừng VietQR), <strong>Thiệp cưới 2D</strong> và <strong>Thiệp cưới 3D</strong> bạn đã tạo hoặc được mời đồng quản trị.
              </p>
            </div>

            <div className="flex shrink-0 flex-col gap-2.5 sm:min-w-[280px]">
              <a
                href="/api/auth/oauth/google?next=%2Fdashboard"
                className="flex items-center justify-center gap-2.5 rounded-2xl border border-slate-300 bg-white px-5 py-3.5 text-sm font-bold text-slate-900 shadow-sm transition hover:border-rose-300 hover:bg-rose-50/40"
              >
                <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden="true">
                  <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.8 9.1-9.2 0-.6-.1-1.1-.2-1.6H12z" />
                  <path fill="#34A853" d="M3.6 7.4l3.2 2.4C7.7 7.8 9.7 6 12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.4 14.6 2.5 12 2.5 8.3 2.5 5.1 4.6 3.6 7.4z" />
                  <path fill="#FBBC05" d="M12 21.5c2.5 0 4.7-.8 6.3-2.3l-2.9-2.4c-.8.6-1.9 1-3.4 1-2.6 0-4.8-1.7-5.6-4.1l-3.2 2.5c1.5 3.1 4.8 5.3 8.8 5.3z" />
                  <path fill="#4285F4" d="M21.1 12.3c0-.6-.1-1.1-.2-1.6H12v3.9h5.5c-.3 1.3-1.1 2.4-2.1 3.1l2.9 2.4c1.7-1.6 2.8-4 2.8-7.8z" />
                </svg>
                Tiếp tục bằng Google
              </a>
              {devAuthEnabled && (
                <button
                  type="button"
                  onClick={() => setShowLoginModal(true)}
                  className="flex items-center justify-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-5 py-3 text-xs font-bold text-amber-900 transition hover:bg-amber-100"
                >
                  <Crown className="h-4 w-4 text-amber-600" />
                  Tùy chọn đăng nhập khác / Demo
                </button>
              )}
            </div>
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Link
            href="/create"
            className="group rounded-2xl border border-amber-200 bg-white p-5 shadow-sm transition hover:border-rose-300 hover:shadow-md"
          >
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-rose-100 text-rose-700">
              <Building2 className="h-5 w-5" />
            </div>
            <h2 className="font-serif text-lg font-bold text-slate-900">Tạo Không Gian 3D</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Dựng sảnh cưới trực tuyến, tùy biến Cô dâu &amp; Chú rể 3D, Voice Chat &amp; VietQR.
            </p>
            <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-rose-700 group-hover:underline">
              Bắt đầu ngay <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </Link>

          <Link
            href="/thiep-cuoi"
            className="group rounded-2xl border border-amber-200 bg-white p-5 shadow-sm transition hover:border-rose-300 hover:shadow-md"
          >
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <Mail className="h-5 w-5" />
            </div>
            <h2 className="font-serif text-lg font-bold text-slate-900">
              {INVITATION_2D_TEMPLATES.length} Mẫu Thiệp 2D
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Thiết kế thiệp cưới điện tử kèm bản đồ, đếm ngược, RSVP &amp; mừng cưới QR.
            </p>
            <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-rose-700 group-hover:underline">
              Chọn mẫu 2D <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </Link>

          <Link
            href="/thiep-cuoi-3d"
            className="group rounded-2xl border border-amber-200 bg-white p-5 shadow-sm transition hover:border-rose-300 hover:shadow-md"
          >
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-purple-100 text-purple-700">
              <Sparkles className="h-5 w-5" />
            </div>
            <h2 className="font-serif text-lg font-bold text-slate-900">100 Mẫu Thiệp 3D</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Thiệp 3D tương tác chiều sâu điện ảnh, lướt khung ảnh cưới giữa lễ đường ảo.
            </p>
            <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-rose-700 group-hover:underline">
              Chọn mẫu 3D <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </Link>

          <Link
            href="/dashboard/minh-va-linh?tab=setup"
            className="group rounded-2xl border border-rose-200 bg-gradient-to-br from-rose-50/80 to-amber-50/70 p-5 shadow-sm transition hover:shadow-md"
          >
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-rose-600 text-white">
              <Heart className="h-5 w-5" />
            </div>
            <h2 className="font-serif text-lg font-bold text-rose-950">Demo Cô Dâu 3D</h2>
            <p className="mt-1 text-xs leading-relaxed text-rose-900/80">
              Xem thử phòng quản trị Minh &amp; Linh — chọn áo dài, váy cưới &amp; ghép mặt 3D.
            </p>
            <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-rose-700 group-hover:underline">
              Mở demo ngay <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </Link>
        </section>

        {showLoginModal && (
          <OAuthModal
            title="Đăng Nhập Quản Lý Của Tôi"
            subtitle="Chọn tài khoản để mở danh sách Không gian cưới 3D & Thiệp cưới 2D/3D của bạn."
            onClose={() => setShowLoginModal(false)}
            onAuthenticated={(u) => {
              invalidateAuthSummaryCache();
              setAuthUser(u);
              setShowLoginModal(false);
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-5 py-8 sm:px-6 sm:py-10">
      {/* Top User & Quick Create Banner */}
      <section className="rounded-3xl border border-amber-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 px-3 py-1 text-xs font-bold text-rose-700">
                <UserCheck className="h-3.5 w-3.5" /> {authUser.displayName}
              </span>
              {authUser.email && (
                <span className="text-xs text-slate-500">{authUser.email}</span>
              )}
              {authUser.isPlatformAdmin && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                  <ShieldCheck className="h-3 w-3" /> Quản trị nền tảng
                </span>
              )}
            </div>
            <h1 className="mt-2 font-serif text-2xl font-bold text-slate-900 sm:text-3xl">
              Không Gian &amp; Thiệp Cưới Của Tôi
            </h1>
            <p className="mt-1 text-xs text-slate-600">
              Chọn đám cưới bên dưới để chỉnh <strong>Cô dâu &amp; Chú rể 3D</strong>, ghép mặt ảnh chân dung, sửa <strong>Thiệp 2D / 3D</strong> hoặc sắp xếp sảnh tiệc.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/create"
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-rose-500"
            >
              <Plus className="h-4 w-4" /> Không Gian 3D
            </Link>
            <Link
              href="/thiep-cuoi/tao"
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-bold text-amber-950 transition hover:bg-amber-100"
            >
              <Plus className="h-4 w-4" /> Thiệp 2D
            </Link>
            <Link
              href="/thiep-cuoi-3d/tao"
              className="inline-flex items-center gap-1.5 rounded-xl border border-purple-200 bg-purple-50 px-3.5 py-2.5 text-xs font-bold text-purple-900 transition hover:bg-purple-100"
            >
              <Plus className="h-4 w-4" /> Thiệp 3D
            </Link>
            {authUser.isPlatformAdmin && (
              <>
                <Link
                  href="/admin"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
                >
                  Admin
                </Link>
                <Link
                  href="/partner"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
                >
                  Studio
                </Link>
              </>
            )}
            <button
              type="button"
              onClick={handleLogout}
              title="Đăng xuất"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Đăng xuất</span>
            </button>
          </div>
        </div>
      </section>

      {/* Filter Tabs + Search */}
      <section className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'all', label: 'Tất cả', count: counts.all },
              { id: 'hall3d', label: 'Không gian cưới 3D', count: counts.hall3d },
              { id: 'invite2d', label: 'Thiệp cưới 2D', count: counts.invite2d },
              { id: 'invite3d', label: 'Thiệp cưới 3D', count: counts.invite3d },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-bold transition ${
                filter === item.id
                  ? 'border-rose-600 bg-rose-600 text-white shadow-sm'
                  : 'border-amber-200 bg-white text-slate-700 hover:bg-rose-50 hover:text-rose-700'
              }`}
            >
              <span>{item.label}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] ${
                  filter === item.id ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-900'
                }`}
              >
                {item.count}
              </span>
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm cô dâu, chú rể, slug..."
            className="w-full rounded-full border border-amber-200 bg-white py-2 pl-10 pr-4 text-xs text-slate-900 outline-none transition focus:border-rose-400"
          />
        </div>
      </section>

      {/* Error */}
      {listError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          {listError}
        </div>
      )}

      {/* Content */}
      {listLoading ? (
        <div className="flex items-center justify-center rounded-3xl border border-amber-200 bg-white py-16">
          <Loader2 className="h-5 w-5 animate-spin text-rose-600" />
          <span className="ml-2.5 text-sm font-medium text-slate-600">Đang tải danh sách của bạn...</span>
        </div>
      ) : filtered.length === 0 ? (
        <section className="rounded-3xl border border-amber-200 bg-white p-8 text-center shadow-sm sm:p-12">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
            <Sparkles className="h-6 w-6" />
          </div>
          <h2 className="font-serif text-xl font-bold text-slate-900">
            {weddings.length === 0
              ? 'Bạn chưa có Không gian cưới hay Thiệp cưới nào'
              : 'Không có mục nào khớp với bộ lọc hiện tại'}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-slate-600">
            {weddings.length === 0
              ? 'Hãy tạo ngay Không gian cưới 3D (có sẵn chỉnh Cô dâu & Chú rể 3D, ghép mặt) hoặc chọn từ 132 mẫu Thiệp cưới 2D & 100 mẫu Thiệp cưới 3D.'
              : 'Thử chuyển sang tab "Tất cả" hoặc xóa từ khóa tìm kiếm để xem lại các đám cưới của bạn.'}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            <Link
              href="/create"
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-rose-500"
            >
              <Plus className="h-4 w-4" /> Tạo Không Gian 3D
            </Link>
            <Link
              href="/thiep-cuoi/tao"
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-950 transition hover:bg-amber-100"
            >
              <Mail className="h-4 w-4" /> Tạo Thiệp 2D
            </Link>
            <Link
              href="/thiep-cuoi-3d/tao"
              className="inline-flex items-center gap-1.5 rounded-xl border border-purple-200 bg-purple-50 px-4 py-2.5 text-xs font-bold text-purple-900 transition hover:bg-purple-100"
            >
              <Sparkles className="h-4 w-4" /> Tạo Thiệp 3D
            </Link>
            <Link
              href="/dashboard/minh-va-linh?tab=setup"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
            >
              Xem Demo Cô Dâu 3D (Minh &amp; Linh)
            </Link>
          </div>
        </section>
      ) : (
        <section className="grid gap-5 md:grid-cols-2">
          {filtered.map((w) => {
            const kind = classifyWedding(w);
            const inv = resolveInvitationConfig(w.invitationConfig, w);
            const tplMeta = INVITATION_TEMPLATES.find((t) => t.id === inv.templateId);
            const is3dInvite = isWalkthrough3DTemplate(inv.templateId);
            const access = invitationAccess(
              { ...w, invitationConfig: inv },
              { templateId: inv.templateId },
            );
            const myRole = w.myRole ?? 'OWNER';
            const isMcOnly = myRole === 'MC';

            const publicPath = w.invitationOnly ? `/thiep/${w.slug}` : `/w/${w.slug}`;
            const invitePath = w.invitationOnly ? `/thiep/${w.slug}` : `/w/${w.slug}/invite`;

            const kindBadge =
              kind === 'hall3d'
                ? { label: 'Không gian cưới 3D', cls: 'bg-rose-100 text-rose-800 border-rose-200' }
                : kind === 'invite3d'
                  ? { label: 'Thiệp cưới 3D', cls: 'bg-purple-100 text-purple-800 border-purple-200' }
                  : { label: 'Thiệp cưới 2D', cls: 'bg-amber-100 text-amber-900 border-amber-200' };

            const statusBadge =
              kind === 'hall3d'
                ? `${TIER_CATALOG[w.tier].nameVi} • ${HALL_STATUS_LABELS[w.status] ?? w.status}`
                : access.published
                  ? access.lifetime
                    ? 'Đã phát hành vĩnh viễn'
                    : access.source === 'hall'
                      ? 'Đi kèm gói Sảnh 3D'
                      : 'Đang phát hành'
                  : access.expired
                    ? 'Hết hạn phát hành'
                    : 'Bản nháp (Chưa phát hành)';

            return (
              <article
                key={w.id}
                className="flex flex-col overflow-hidden rounded-3xl border border-amber-200 bg-white shadow-sm transition hover:border-rose-300 hover:shadow-md"
              >
                <div className="flex flex-col gap-4 p-5 sm:flex-row">
                  {/* Card Visual Preview */}
                  <div className="w-full shrink-0 overflow-hidden rounded-2xl border border-amber-100 bg-amber-50/40 sm:w-36">
                    <CardFace
                      templateId={inv.templateId}
                      groom={inv.groomFullName}
                      bride={inv.brideFullName}
                      date={w.weddingDate}
                      cover={inv.coverPhotoUrl || undefined}
                      className="rounded-2xl"
                    />
                  </div>

                  {/* Metadata */}
                  <div className="flex min-w-0 flex-1 flex-col justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${kindBadge.cls}`}>
                          {kindBadge.label}
                        </span>
                        <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                          {ROLE_LABELS[myRole]}
                        </span>
                      </div>

                      <h2 className="mt-2 truncate font-serif text-xl font-bold text-slate-900">
                        {w.title}
                      </h2>
                      <p className="mt-0.5 text-xs font-medium text-rose-800">
                        {w.groomName} &amp; {w.brideName}
                      </p>

                      <div className="mt-2.5 space-y-1 text-xs text-slate-600">
                        <p className="flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                          <span>Ngày cưới: {formatDateVi(w.weddingDate)}</span>
                        </p>
                        <p className="truncate text-[11px] text-slate-500">
                          Mẫu thiệp: <strong className="text-slate-700">{tplMeta?.nameVi ?? inv.templateId}</strong> ·{' '}
                          <span className={access.published || w.status === 'PUBLISHED_3D' ? 'text-emerald-700 font-semibold' : ''}>
                            {statusBadge}
                          </span>
                        </p>
                        <p className="truncate font-mono text-[11px] text-slate-400">
                          {publicPath}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Actions Footer */}
                <div className="flex flex-wrap items-center gap-2 border-t border-amber-100 bg-amber-50/35 px-5 py-3.5">
                  {isMcOnly ? (
                    <>
                      <Link
                        href={publicPath}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-rose-500"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> Vào Sảnh Dẫn Tiệc
                      </Link>
                      <Link
                        href={invitePath}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
                      >
                        <Mail className="h-3.5 w-3.5" /> Xem Thiệp
                      </Link>
                    </>
                  ) : kind === 'hall3d' ? (
                    <>
                      <Link
                        href={`/dashboard/${w.slug}?tab=setup`}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-rose-500"
                      >
                        <Sparkles className="h-3.5 w-3.5" /> Cô Dâu 3D &amp; Ghép Mặt
                      </Link>
                      <Link
                        href={`/dashboard/${w.slug}?tab=builder`}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs font-bold text-amber-950 transition hover:bg-amber-50"
                      >
                        <Grid className="h-3.5 w-3.5" /> Thiết Kế Sảnh
                      </Link>
                      <Link
                        href={`/dashboard/${w.slug}?tab=thiep`}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
                      >
                        <Mail className="h-3.5 w-3.5" /> Sửa Thiệp ({is3dInvite ? '3D' : '2D'})
                      </Link>
                      <Link
                        href={`/dashboard/${w.slug}?tab=photos`}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
                      >
                        <ImageIcon className="h-3.5 w-3.5" /> Ảnh &amp; VietQR
                      </Link>
                      <Link
                        href={publicPath}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-50"
                      >
                        Mở Sảnh 3D <ExternalLink className="h-3 w-3" />
                      </Link>
                    </>
                  ) : (
                    <>
                      <Link
                        href={`/dashboard/${w.slug}?tab=thiep`}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-rose-500"
                      >
                        <Mail className="h-3.5 w-3.5" /> Chỉnh Sửa Thiệp
                      </Link>
                      <Link
                        href={publicPath}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-50"
                      >
                        Xem Thiệp <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                      <Link
                        href={`/dashboard/${w.slug}?tab=printqr`}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
                      >
                        <QrCode className="h-3.5 w-3.5" /> In Mã QR
                      </Link>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => handleCopy(w.slug, invitePath)}
                    className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    {copiedSlug === w.slug ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" /> Đã chép
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" /> Chép Link
                      </>
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
