import { useEffect, useState } from 'react';
import { ChevronDown, Download } from 'lucide-react';
import { useMenuDismiss } from './use-menu-dismiss';
import {
  MAC_INSTALLER_URL,
  WINDOWS_INSTALLER_URL,
  cleanupLegacyServiceWorker,
  detectClientOS,
  isElectronApp,
} from '../lib/desktop-download';

export function InstallAppButton({ className = '' }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const container = useMenuDismiss(open, () => setOpen(false));

  useEffect(() => {
    cleanupLegacyServiceWorker();
  }, []);

  // Tự động ẩn nút tải khi đang mở bên trong chính ứng dụng Desktop Electron
  if (isElectronApp()) return null;

  const os = detectClientOS();
  const primaryUrl = os === 'mac' ? MAC_INSTALLER_URL : WINDOWS_INSTALLER_URL;
  const primaryLabel = os === 'mac' ? 'Tải cho macOS' : 'Tải cho Windows';
  const primaryTitle =
    os === 'mac'
      ? 'Tải bộ cài đặt RAG Course cho macOS (.dmg)'
      : 'Tải bộ cài đặt RAG Course cho Windows (.exe)';

  return (
    <div className={`install-app-group ${className}`.trim()} ref={container}>
      <a
        className="install-app-link"
        href={primaryUrl}
        target="_blank"
        rel="noopener noreferrer"
        title={primaryTitle}
      >
        <Download size={15} />
        <span>{primaryLabel}</span>
      </a>
      <button
        type="button"
        className="install-app-more"
        aria-label="Chọn hệ điều hành khác để tải ứng dụng"
        aria-expanded={open}
        onClick={() => setOpen(v => !v)}
      >
        <ChevronDown size={14} />
      </button>

      {open && (
        <div className="dropdown install-app-dropdown">
          <a
            href={WINDOWS_INSTALLER_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
          >
            <Download size={15} />
            <div>
              <strong>Windows (.exe)</strong>
              <small>Bộ cài đặt chuẩn Windows 10/11 (64-bit)</small>
            </div>
          </a>
          <a
            href={MAC_INSTALLER_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
          >
            <Download size={15} />
            <div>
              <strong>macOS (.dmg)</strong>
              <small>Dành cho Mac chip Apple Silicon & Intel</small>
            </div>
          </a>
        </div>
      )}
    </div>
  );
}
