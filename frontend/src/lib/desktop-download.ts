const GITHUB_RELEASE_BASE = 'https://github.com/Nvp1511/RAG_Course/releases/latest/download';

export const WINDOWS_INSTALLER_URL =
  import.meta.env.VITE_WINDOWS_DOWNLOAD_URL || `${GITHUB_RELEASE_BASE}/RAG-Course-Setup.exe`;

export const MAC_INSTALLER_URL =
  import.meta.env.VITE_MAC_DOWNLOAD_URL || `${GITHUB_RELEASE_BASE}/RAG-Course-Mac.dmg`;

export type DesktopOS = 'windows' | 'mac';

/** Kiểm tra xem người dùng đang chạy bên trong bản App Electron đóng gói hay đang mở trên trình duyệt web */
export function isElectronApp(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.location.protocol === 'app:' || window.location.protocol === 'file:') return true;
  if (typeof navigator !== 'undefined' && navigator.userAgent.includes('Electron')) return true;
  return false;
}

/** Tự nhận diện hệ điều hành máy tính của người dùng để ưu tiên đúng bộ cài (.exe hoặc .dmg) */
export function detectClientOS(): DesktopOS {
  if (typeof navigator === 'undefined') return 'windows';
  const ua = `${navigator.userAgent} ${navigator.platform || ''}`.toLowerCase();
  if (ua.includes('mac')) return 'mac';
  return 'windows';
}

/** Dọn dẹp Service Worker cũ (nếu trình duyệt từng đăng ký trước đó) khi chạy trên web */
let cleanedLegacySw = false;
export function cleanupLegacyServiceWorker(): void {
  if (cleanedLegacySw || typeof window === 'undefined') return;
  cleanedLegacySw = true;
  if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
    navigator.serviceWorker
      .getRegistrations()
      .then(registrations => {
        for (const reg of registrations) void reg.unregister();
      })
      .catch(() => {});
  }
}
