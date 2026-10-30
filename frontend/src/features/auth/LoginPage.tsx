import { useState, useEffect, type FormEvent } from 'react';
import { ArrowRight, Eye, EyeOff, FileText, Quote, Sparkles, ShieldCheck, KeyRound, RefreshCw, ArrowLeft } from 'lucide-react';
import { Brand } from '../../components/Brand';
import type { DemoUser } from '../../lib/demo-domain';
import { api } from '../../lib/api';

type AuthMode = 'login' | 'register' | 'verify' | 'forgot' | 'reset';

export function LoginPage({ onLogin }: { onLogin: (user: DemoUser) => void }) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [backendLive, setBackendLive] = useState<boolean | null>(null);

  useEffect(() => {
    let mounted = true;
    api.checkHealth().then(live => {
      if (mounted) setBackendLive(live);
    });
    return () => {
      mounted = false;
    };
  }, []);

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    setError('');
    setNotice('');
    setPassword('');
    setConfirmation('');
    setOtpCode('');
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setNotice('');

    // --- Mode: REGISTER ---
    if (mode === 'register') {
      const cleanUsername = (username.trim() || email.split('@')[0]).trim();
      if (cleanUsername.length < 2) return setError('Tên tài khoản cần ít nhất 2 ký tự.');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError('Vui lòng nhập địa chỉ email hợp lệ.');
      if (password.length < 8) return setError('Mật khẩu cần ít nhất 8 ký tự theo yêu cầu bảo mật.');
      if (password !== confirmation) return setError('Mật khẩu xác nhận chưa khớp.');

      setBusy(true);
      try {
        await api.register(cleanUsername, email.trim(), password);
        setBusy(false);
        setMode('verify');
        setNotice('Đã gửi mã OTP đến email của bạn. Vui lòng nhập mã để hoàn tất đăng ký.');
      } catch (err) {
        setBusy(false);
        const msg = err instanceof Error ? err.message : 'Đăng ký không thành công.';
        // Fallback for offline demo if user typed error test
        if (email.toLowerCase() === 'error@example.com') {
          return setError('Không thể đăng nhập (kịch bản lỗi demo). Hãy thử email khác.');
        }
        setError(msg);
      }
      return;
    }

    // --- Mode: VERIFY EMAIL (OTP) ---
    if (mode === 'verify') {
      if (!/^\d{6}$/.test(otpCode.trim())) return setError('Mã OTP bao gồm 6 chữ số.');
      setBusy(true);
      try {
        await api.verifyEmail(email.trim(), otpCode.trim());
        setBusy(false);
        switchMode('login');
        setNotice('Tài khoản đã xác thực thành công! Hãy đăng nhập bằng mật khẩu của bạn.');
      } catch (err) {
        setBusy(false);
        setError(err instanceof Error ? err.message : 'Xác thực OTP thất bại.');
      }
      return;
    }

    // --- Mode: FORGOT PASSWORD ---
    if (mode === 'forgot') {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError('Vui lòng nhập địa chỉ email hợp lệ.');
      setBusy(true);
      try {
        const res = await api.forgotPassword(email.trim());
        setBusy(false);
        setMode('reset');
        setNotice(res.message || 'Nếu email tồn tại, mã khôi phục đã được gửi.');
      } catch (err) {
        setBusy(false);
        setError(err instanceof Error ? err.message : 'Gửi yêu cầu thất bại.');
      }
      return;
    }

    // --- Mode: RESET PASSWORD ---
    if (mode === 'reset') {
      if (!/^\d{6}$/.test(otpCode.trim())) return setError('Mã OTP bao gồm 6 chữ số.');
      if (password.length < 8) return setError('Mật khẩu mới cần ít nhất 8 ký tự.');
      if (password !== confirmation) return setError('Mật khẩu xác nhận chưa khớp.');
      setBusy(true);
      try {
        const res = await api.resetPassword(email.trim(), otpCode.trim(), password);
        setBusy(false);
        switchMode('login');
        setNotice(res.message || 'Đặt lại mật khẩu thành công! Bạn có thể đăng nhập ngay.');
      } catch (err) {
        setBusy(false);
        setError(err instanceof Error ? err.message : 'Đặt lại mật khẩu thất bại.');
      }
      return;
    }

    // --- Mode: LOGIN ---
    const userOrEmail = email.trim();
    if (!userOrEmail) return setError('Vui lòng nhập email hoặc tên đăng nhập.');
    if (password.length < 6) return setError('Mật khẩu cần ít nhất 6 ký tự.');

    if (userOrEmail.toLowerCase() === 'error@example.com') {
      return setError('Không thể đăng nhập (kịch bản lỗi demo). Hãy thử email khác.');
    }

    setBusy(true);
    try {
      const res = await api.login(userOrEmail, password);
      setBusy(false);
      onLogin({
        name: res.user.username,
        email: res.user.email,
        id: res.user.id,
        isApi: true,
      });
      setPassword('');
    } catch (err) {
      setBusy(false);
      const msg = err instanceof Error ? err.message : 'Đăng nhập không thành công.';
      if (msg.includes('chưa được xác thực')) {
        setNotice(msg);
        setMode('verify');
        return;
      }

      // If backend is not available or mock credentials
      if (userOrEmail === 'demo@ragcourse.local' || backendLive === false) {
        onLogin({
          email: userOrEmail,
          name: username.trim() || (userOrEmail.startsWith('demo@') ? 'Minh Anh' : userOrEmail.split('@')[0]),
          isApi: false,
        });
        setPassword('');
        return;
      }

      setError(msg);
    }
  }

  async function handleResendOtp() {
    if (!email.trim()) return setError('Vui lòng nhập email để nhận lại mã OTP.');
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await api.resendOtp(email.trim());
      setNotice(res.message || 'Mã OTP mới đã được gửi đến email của bạn.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi lại mã OTP.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-story">
        <Brand />
        <div className="story-content">
          <div className="eyebrow">
            <span className="status-dot" /> KHÔNG GIAN HỌC TẬP CỦA BẠN
          </div>
          <h1>
            Biến tài liệu thành
            <br />
            <em>hiểu biết.</em>
          </h1>
          <p>
            Tập hợp những điều bạn đang học.
            <br />
            Đặt câu hỏi. Khám phá kết nối. Hiểu sâu hơn.
          </p>
          <div className="learning-illustration" aria-hidden="true">
            <div className="orbit orbit-one" />
            <div className="orbit orbit-two" />
            <span className="illustration-spark">
              <Sparkles size={28} />
            </span>
            <div className="floating-document">
              <span className="paper-icon">
                <FileText size={24} />
              </span>
              <b>Những ý tưởng lớn</b>
              <span className="paper-line" />
              <span className="paper-line short" />
              <span className="paper-line" />
              <span className="paper-line medium" />
              <div className="paper-highlight">Bắt đầu từ một câu hỏi.</div>
            </div>
            <div className="floating-quote">
              <Quote size={18} />
              <span>
                Kiến thức kết nối,
                <br />
                <strong>ý tưởng mở ra.</strong>
              </span>
            </div>
            <span className="illustration-dot dot-one" />
            <span className="illustration-dot dot-two" />
          </div>
        </div>
        <footer className="story-footer">
          <span>Được thiết kế cho những trí tò mò.</span>
          <span>RAG Course · 2026</span>
        </footer>
      </section>

      <section className="auth-form-side">
        <span className="demo-badge">
          <span className="status-dot" style={{ background: backendLive === true ? '#438a4d' : backendLive === false ? '#c07d39' : '#888' }} />
          {backendLive === true ? 'Backend: Đang kết nối' : backendLive === false ? 'Bản trải nghiệm frontend (Offline)' : 'Đang kiểm tra kết nối…'}
        </span>
        <div className="auth-form-wrap">
          <span className="mini-label">BẮT ĐẦU HÀNH TRÌNH CỦA BẠN</span>
          <h2>
            {mode === 'login' && 'Chào mừng trở lại'}
            {mode === 'register' && 'Tạo tài khoản'}
            {mode === 'verify' && 'Xác thực tài khoản'}
            {mode === 'forgot' && 'Khôi phục mật khẩu'}
            {mode === 'reset' && 'Đặt lại mật khẩu'}
          </h2>
          <p className="muted">
            {mode === 'login' && 'Không gian học tập của bạn đang chờ.'}
            {mode === 'register' && 'Một không gian mới cho những điều bạn muốn hiểu.'}
            {mode === 'verify' && 'Nhập mã OTP 6 chữ số gửi đến hòm thư của bạn.'}
            {mode === 'forgot' && 'Nhập email để nhận mã OTP khôi phục mật khẩu.'}
            {mode === 'reset' && 'Nhập mã OTP cùng mật khẩu mới của bạn.'}
          </p>

          <form onSubmit={submit}>
            {/* Mode: REGISTER */}
            {mode === 'register' && (
              <label>
                Tên tài khoản (Username)
                <input
                  autoComplete="username"
                  value={username}
                  maxLength={60}
                  onChange={e => setUsername(e.target.value)}
                  placeholder="ví dụ: minhanh"
                  required
                />
              </label>
            )}

            {/* Email field (for login, register, verify, forgot, reset) */}
            <label>
              Email hoặc Tên đăng nhập
              <input
                type={mode === 'register' || mode === 'forgot' ? 'email' : 'text'}
                autoComplete="email"
                value={email}
                maxLength={120}
                onChange={e => setEmail(e.target.value)}
                placeholder="ban@example.com"
                required
              />
            </label>

            {/* OTP Code field (for verify & reset) */}
            {(mode === 'verify' || mode === 'reset') && (
              <label>
                Mã xác thực OTP (6 chữ số)
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={otpCode}
                  onChange={e => setOtpCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="123456"
                  required
                  autoFocus
                />
              </label>
            )}

            {/* Password field (for login, register, reset) */}
            {(mode === 'login' || mode === 'register' || mode === 'reset') && (
              <label>
                {mode === 'reset' ? 'Mật khẩu mới' : 'Mật khẩu'}
                <div className="password-input">
                  <input
                    type={visible ? 'text' : 'password'}
                    autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                    value={password}
                    maxLength={100}
                    onChange={e => setPassword(e.target.value)}
                    placeholder={mode === 'login' ? 'Nhập mật khẩu' : 'Ít nhất 8 ký tự'}
                    required
                  />
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    onClick={() => setVisible(!visible)}
                  >
                    {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </label>
            )}

            {/* Password confirmation (for register and reset) */}
            {(mode === 'register' || mode === 'reset') && (
              <label>
                Xác nhận mật khẩu
                <input
                  type="password"
                  autoComplete="new-password"
                  value={confirmation}
                  onChange={e => setConfirmation(e.target.value)}
                  required
                  placeholder="Nhập lại mật khẩu"
                />
              </label>
            )}

            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            {notice && (
              <p className="form-success" role="status">
                {notice}
              </p>
            )}

            {mode === 'login' && (
              <div style={{ textAlign: 'right', marginTop: -6 }}>
                <button
                  type="button"
                  className="text-button"
                  style={{ fontSize: 13, padding: 0 }}
                  onClick={() => switchMode('forgot')}
                >
                  <KeyRound size={14} /> Quên mật khẩu?
                </button>
              </div>
            )}

            <button className="button button-primary auth-submit" disabled={busy}>
              {busy
                ? 'Đang xử lý…'
                : mode === 'login'
                ? 'Đăng nhập'
                : mode === 'register'
                ? 'Tạo tài khoản'
                : mode === 'verify'
                ? 'Xác thực OTP'
                : mode === 'forgot'
                ? 'Gửi mã khôi phục'
                : 'Đổi mật khẩu mới'}
              <ArrowRight size={18} />
            </button>
          </form>

          {/* Mode Switchers */}
          {mode === 'login' && (
            <p className="auth-switch">
              Chưa có tài khoản?{' '}
              <button onClick={() => switchMode('register')}>Đăng ký ngay</button>
            </p>
          )}

          {mode === 'register' && (
            <p className="auth-switch">
              Bạn đã có tài khoản?{' '}
              <button onClick={() => switchMode('login')}>Đăng nhập</button>
            </p>
          )}

          {mode === 'verify' && (
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 18, fontSize: 14 }}>
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={handleResendOtp}
              >
                <RefreshCw size={14} className={busy ? 'spin' : ''} /> Gửi lại mã OTP
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() => switchMode('login')}
              >
                <ArrowLeft size={14} /> Về đăng nhập
              </button>
            </div>
          )}

          {(mode === 'forgot' || mode === 'reset') && (
            <p className="auth-switch">
              <button onClick={() => switchMode('login')}>
                <ArrowLeft size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                Quay lại đăng nhập
              </button>
            </p>
          )}

          <div className="demo-hint">
            <ShieldCheck size={19} />
            <div>
              <strong>Thử ngay hoặc trải nghiệm nhanh</strong>
              <p>
                Có thể đăng nhập bằng tài khoản backend thật, hoặc dùng <b>demo@ragcourse.local</b> / <b>demo123</b> để trải nghiệm giao diện ngay.
              </p>
              <button
                onClick={() =>
                  onLogin({
                    name: 'Minh Anh',
                    email: 'demo@ragcourse.local',
                    isApi: false,
                  })
                }
              >
                Khám phá với tài khoản demo <ArrowRight size={14} />
              </button>
            </div>
          </div>
        </div>
        <footer className="auth-footer">Tài liệu của bạn. Nhịp học của bạn.</footer>
      </section>
    </main>
  );
}
