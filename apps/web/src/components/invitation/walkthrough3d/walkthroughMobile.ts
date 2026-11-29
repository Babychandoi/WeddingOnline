import type { Walkthrough3DTemplateId } from '@dco/shared';
import { IS_HANDHELD } from '@/components/three/deviceTier';

const COMPACT_TEMPLATES: ReadonlySet<Walkthrough3DTemplateId> = new Set([
  '3d-anh-dao-kyoto',
  '3d-ben-du-thuyen-champagne',
  '3d-ben-nuoc-con-do',
  '3d-cau-trau-que-huong',
  '3d-dalat-nha-kinh-hoa',
  '3d-doi-huong-duong',
  '3d-ha-long-du-thuyen',
  '3d-nhat-binh-cung-dinh',
  '3d-nui-tuyet-thuy-si',
  '3d-phu-quoc-ngoc-trai',
  '3d-rap-cuoi',
  '3d-rap-la-dua-mien-tay',
  '3d-rung-dom-dom',
  '3d-song-hoai-tha-den',
  '3d-thac-ban-gioc',
  '3d-thang-long-hoang-kim',
  '3d-thung-lung-cam-tu-cau',
  '3d-thuy-ta-cung-trang',
  '3d-trang-an-thuy-dinh',
  '3d-tren-may',
  '3d-vuon-cam-dia-trung-hai',
  '3d-vuon-hoa-dao',
]);

export function usesCompactMobileScenery(templateId: Walkthrough3DTemplateId) {
  return IS_HANDHELD && COMPACT_TEMPLATES.has(templateId);
}
