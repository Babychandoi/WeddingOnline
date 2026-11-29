import type { Metadata } from 'next';
import { TIER_CATALOG } from '@dco/shared';
import { SiteFooter, SiteHeader } from '@/components/layout/SiteChrome';
import { canonicalUrl } from '@/lib/seo';

const { nameVi, priceVnd } = TIER_CATALOG.TRIAL_24H;
const planLabel = `${nameVi} giá ${priceVnd.toLocaleString('vi-VN')}đ`;

export const metadata: Metadata = {
  title: 'Tạo Sảnh Cưới 3D Trực Tuyến — DamCuoiOnline.vn',
  description:
    `Chọn trong 101 không gian cưới 3D ở Việt Nam và thế giới, tùy chỉnh bố cục và kích hoạt gói ${planLabel} qua VietQR.`,
  alternates: { canonical: canonicalUrl('/create') },
  openGraph: {
    title: 'Tạo Sảnh Cưới 3D Trực Tuyến — DamCuoiOnline.vn',
    description:
      `Chọn không gian cưới 3D, đặt đường dẫn riêng và mở gói ${planLabel} ngay trên trình duyệt.`,
    url: canonicalUrl('/create'),
    images: [{ url: '/opengraph-image', width: 1200, height: 630 }],
  },
};

export default function CreateWeddingLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteHeader />
      {children}
      <SiteFooter />
    </>
  );
}
