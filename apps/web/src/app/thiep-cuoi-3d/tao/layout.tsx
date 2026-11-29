import type { Metadata } from 'next';
import { SiteFooter, SiteHeader } from '@/components/layout/SiteChrome';
import { canonicalUrl } from '@/lib/seo';

const PAGE_TITLE = 'Tạo bản nháp thiệp cưới 3D — DamCuoiOnline.vn';
const PAGE_DESCRIPTION = 'Chọn một trong 100 mẫu để thiết kế và xem trước thiệp cưới 3D. Cần gói thiệp 3D hoặc gói sảnh cưới có kèm thiệp để phát hành cho khách.';

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  alternates: { canonical: canonicalUrl('/thiep-cuoi-3d/tao') },
  openGraph: {
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    url: canonicalUrl('/thiep-cuoi-3d/tao'),
    images: [{ url: '/opengraph-image', width: 1200, height: 630 }],
  },
};

export default function Create3DInvitationLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteHeader />
      {children}
      <SiteFooter />
    </>
  );
}
