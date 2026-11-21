import { useState, type FormEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Modal } from '../../components/Modal';
import { api } from '../../lib/api';

type Step = 'send' | 'reset' | 'done';

/**
 * Đổi mật khẩu khi đang đăng nhập, dùng lại luồng OTP của backend:
 * gửi mã về email -> nhập mã + mật khẩu mới -> đăng nhập lại
 * (backend vô hiệu hóa các phiên cũ sau khi đổi mật khẩu).
 */
export function ChangePasswordDialog({ email, onClose, onRelogin }: { email: string; onClose: () => void; onRelogin: () => void }) {
  const [step, setStep] = useState<Step>('send');
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function sendCode() {
    setBusy(true);
    setError('');
    try {
      await api.forgotPassword(email);
      setStep('reset');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không gửi được mã xác nhận.');
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!/^\d{6}$/.test(otp.trim())) return setError('Mã xác nhận gồm 6 chữ số.');
    if (password.length < 8) return setError('Mật khẩu mới cần ít nhất 8 ký tự.');
    if (password !== confirmation) return setError('Mật khẩu xác nhận chưa khớp.');
    setBusy(true);
    setError('');
    try {
      await api.resetPassword(email, otp.trim(), password);
      setStep('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không đổi được mật khẩu.');
    } finally {
      setBusy(false);
    }
  }

  // Sau khi đổi xong, phiên hiện tại hết hiệu lực: đóng hộp thoại cũng là đăng nhập lại
  const close = step === 'done' ? onRelogin : onClose;

  return (
    <Modal title="Đổi mật khẩu" onClose={close}>
      {step === 'send' && (
        <>
          <p>
            Mã xác nhận gồm 6 chữ số sẽ được gửi tới <strong>{email}</strong>. Dùng mã đó để đặt mật khẩu mới.
          </p>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="modal-actions">
            <button className="button button-secondary" disabled={busy} onClick={onClose}>Hủy</button>
            <button className="button button-primary" disabled={busy} onClick={sendCode}>
              {busy ? 'Đang gửi…' : 'Gửi mã xác nhận'}
            </button>
          </div>
        </>
      )}

      {step === 'reset' && (
        <form className="modal-form" onSubmit={submit}>
          <p className="muted">Đã gửi mã tới {email}. Mã có hiệu lực trong 10 phút.</p>
          <label>
            Mã xác nhận
            <input
              inputMode="numeric"
              maxLength={6}
              autoFocus
              required
              value={otp}
              onChange={e => setOtp(e.target.value.replace(/\D/g, ''))}
              placeholder="123456"
            />
          </label>
          <label>
            Mật khẩu mới
            <div className="password-input">
              <input
                type={visible ? 'text' : 'password'}
                autoComplete="new-password"
                required
                maxLength={100}
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Ít nhất 8 ký tự"
              />
              <button type="button" className="icon-button" aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} onClick={() => setVisible(!visible)}>
                {visible ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>
          <label>
            Xác nhận mật khẩu mới
            <input
              type={visible ? 'text' : 'password'}
              autoComplete="new-password"
              required
              maxLength={100}
              value={confirmation}
              onChange={e => setConfirmation(e.target.value)}
              placeholder="Nhập lại mật khẩu mới"
            />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="modal-actions">
            <button type="button" className="button button-secondary" disabled={busy} onClick={sendCode}>Gửi lại mã</button>
            <button className="button button-primary" disabled={busy}>{busy ? 'Đang lưu…' : 'Đổi mật khẩu'}</button>
          </div>
        </form>
      )}

      {step === 'done' && (
        <>
          <p>Đã đổi mật khẩu. Vì lý do bảo mật, bạn cần đăng nhập lại bằng mật khẩu mới trên mọi thiết bị.</p>
          <div className="modal-actions">
            <button className="button button-primary" onClick={onRelogin}>Đăng nhập lại</button>
          </div>
        </>
      )}
    </Modal>
  );
}
