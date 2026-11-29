import type { Metadata } from 'next';
import { isHardenedProduction } from '@dco/shared/server';
import { SiteFooter, SiteHeader } from '@/components/layout/SiteChrome';
import { MyWeddingsClient } from '@/components/dashboard/MyWeddingsClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Không Gian & Thiệp Cưới Của Tôi — DamCuoiOnline.vn',
  robots: { index: false, follow: false },
};

export default function MyWeddingsPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#FFFDF8] text-slate-900">
      <SiteHeader />
      <main className="flex-1">
        <MyWeddingsClient devAuthEnabled={!isHardenedProduction()} />
      </main>
      <SiteFooter />
    </div>
  );
}
