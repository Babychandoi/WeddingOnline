import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { dbRepo, toPublicWedding } from '@dco/database';
import { isHallAwaitingActivation, STARTER_TEMPLATES } from '@dco/shared';
import { isHardenedProduction } from '@dco/shared/server';
import { DashboardClient, type DashboardTab } from '@/components/dashboard/DashboardClient';
import { getSessionFromRequest } from '@/lib/session';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Bảng Quản Trị Tiệc Cưới — DamCuoiOnline.vn',
  robots: { index: false, follow: false },
};

const VALID_TABS = new Set<DashboardTab>([
  'builder',
  'setup',
  'settings',
  'photos',
  'members',
  'thiep',
  'printqr',
  'ledger',
]);

export default async function DashboardPage({ params, searchParams }: { params: { slug: string }; searchParams: { tab?: string } }) {
  const wedding = await dbRepo.getWeddingBySlug(params.slug);
  if (!wedding) notFound();

  if (isHallAwaitingActivation(wedding)) {
    const auth = await getSessionFromRequest();
    let allowed = auth?.user.id === wedding.ownerId;
    if (!allowed && auth) {
      const member = await dbRepo.getMember(wedding.id, auth.user.id);
      allowed = Boolean(member && ['OWNER', 'BRIDE', 'GROOM'].includes(member.role));
    }
    if (!allowed) redirect(`/w/${wedding.slug}`);
  }

  const [scene, photos] = await Promise.all([
    dbRepo.getSceneByWeddingId(wedding.id),
    dbRepo.listPhotos(wedding.id),
  ]);
  const layout = scene?.layoutData ?? STARTER_TEMPLATES.luxury_ballroom.layout;
  const initialTab =
    searchParams.tab && VALID_TABS.has(searchParams.tab as DashboardTab)
      ? (searchParams.tab as DashboardTab)
      : undefined;

  return (
    <DashboardClient
      wedding={toPublicWedding(wedding)}
      ownerId={wedding.ownerId}
      layout={layout}
      photos={photos}
      devAuthEnabled={!isHardenedProduction()}
      initialTab={initialTab}
    />
  );
}
