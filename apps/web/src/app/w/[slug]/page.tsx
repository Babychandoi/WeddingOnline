import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { dbRepo, toPublicWedding } from '@dco/database';
import { isHallAwaitingActivation, STARTER_TEMPLATES } from '@dco/shared';
import { HallExperience } from '@/components/hall/HallExperience';
import { MemorialArchiveView } from '@/components/memorial/MemorialArchiveView';
import { canonicalUrl, isPublicDemoSlug } from '@/lib/seo';
import { getSessionFromRequest } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const wedding = await dbRepo.getWeddingBySlug(params.slug);
  if (!wedding) {
    return { title: 'Không tìm thấy phòng cưới — DamCuoiOnline.vn', robots: { index: false, follow: false } };
  }
  if (isHallAwaitingActivation(wedding)) {
    return { title: 'Sảnh cưới chờ kích hoạt — DamCuoiOnline.vn', robots: { index: false, follow: false } };
  }
  const dateStr = new Date(wedding.weddingDate).toLocaleDateString('vi-VN');
  const fullTitle = `${wedding.title} — DamCuoiOnline.vn`;
  const title = fullTitle.length <= 60 ? fullTitle : `${wedding.groomName} & ${wedding.brideName} — DamCuoiOnline.vn`;
  const description = `Trân trọng kính mời bạn vào Sảnh Cưới 3D trực tuyến ngày ${dateStr}: ngắm ảnh cưới, ký Sổ Lưu Bút, cụng ly 1-2-3 Dzô và chung vui cùng cô dâu chú rể.`;
  const url = canonicalUrl(`/w/${wedding.slug}`);
  return {
    title,
    description,
    alternates: { canonical: url },
    robots: isPublicDemoSlug(wedding.slug) ? { index: true, follow: true } : { index: false, follow: false },
    openGraph: {
      title,
      description,
      url,
      images: [{ url: `/w/${wedding.slug}/opengraph-image`, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [`/w/${wedding.slug}/opengraph-image`],
    },
  };
}

export default async function WeddingRoomPage({ params }: { params: { slug: string } }) {
  const wedding = await dbRepo.getWeddingBySlug(params.slug);
  if (!wedding) notFound();
  // An invitation-only wedding has no 3D hall: its link opens the invitation
  if (wedding.invitationOnly) redirect(`/w/${wedding.slug}/invite`);

  const awaitingActivation = isHallAwaitingActivation(wedding);
  if (awaitingActivation) {
    const auth = await getSessionFromRequest();
    if (auth?.user.id !== wedding.ownerId) {
      const signInUrl = `/api/auth/oauth/google?next=${encodeURIComponent(`/w/${wedding.slug}`)}`;
      return (
        <main className="flex min-h-screen items-center justify-center bg-[#FFFDF8] p-4">
          <div className="w-full max-w-md space-y-4 rounded-3xl border border-amber-200 bg-white p-8 text-center shadow-xl">
            <h1 className="text-2xl font-bold text-slate-900">Sảnh cưới chưa được kích hoạt</h1>
            <p className="text-sm text-slate-600">Bạn có thể vào sảnh sau khi chủ phòng hoàn tất thanh toán. Vui lòng mở lại link này sau.</p>
            <Link href="/khong-gian" className="inline-flex rounded-xl bg-rose-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-800">Xem mẫu Không Gian 3D</Link>
            {!auth && <a href={signInUrl} className="block text-sm font-semibold text-rose-700 underline underline-offset-4">Đăng nhập Google dành cho chủ phòng</a>}
          </div>
        </main>
      );
    }
  }

  const [photos, guestbook, bouquetCatches] = await Promise.all([
    dbRepo.listPhotos(wedding.id),
    dbRepo.listGuestbook(wedding.id),
    dbRepo.listBouquetCatches(wedding.id),
  ]);
  const publicWedding = toPublicWedding(wedding);

  if (wedding.status === 'ARCHIVED_2D_FOREVER') {
    return (
      <MemorialArchiveView
        wedding={publicWedding}
        photos={photos}
        guestbook={guestbook}
        bouquetCatches={bouquetCatches}
      />
    );
  }

  if (wedding.status === 'EXPIRED_TRIAL' && !awaitingActivation) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FFFDF8] p-4">
        <div className="w-full max-w-md rounded-3xl border border-amber-200 bg-white p-8 text-center shadow-xl">
          <h1 className="text-2xl font-bold text-slate-900">Phòng Dùng Thử 24h Đã Kết Thúc</h1>
          <p className="mt-2 text-sm text-slate-600">
            Thời hạn dùng thử miễn phí của <strong>{wedding.title}</strong> đã hết. Chủ tiệc có thể
            nâng cấp lên Gói Hạnh Phúc hoặc Viên Mãn VIP để mở lại sảnh cưới vĩnh viễn.
          </p>
          <div className="mt-6 flex flex-col gap-2">
            <Link
              href={`/dashboard/${wedding.slug}`}
              className="rounded-xl bg-rose-600 py-3 text-sm font-bold text-white"
            >
              Vào Trang Quản Trị Nâng Cấp
            </Link>
            <Link href="/" className="text-xs font-semibold text-slate-500 hover:underline">
              Về Trang Chủ
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const scene = await dbRepo.getSceneByWeddingId(wedding.id);
  const layout = scene?.layoutData ?? STARTER_TEMPLATES.luxury_ballroom.layout;

  return (
    <HallExperience
      wedding={awaitingActivation ? { ...publicWedding, hasPin: false } : publicWedding}
      layout={layout}
      initialPhotos={photos}
      initialGuestbook={guestbook}
      ownerPreview={awaitingActivation}
    />
  );
}
