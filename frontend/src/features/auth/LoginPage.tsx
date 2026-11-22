import { useState, useEffect, type FormEvent } from 'react';
import { ArrowRight, Eye, EyeOff, FileText, Quote, Sparkles, KeyRound, RefreshCw, ArrowLeft } from 'lucide-react';
import { Brand } from '../../components/Brand';
import { friendlyAuthError, normalizeAccountId, validateUsername, type User } from '../../lib/domain';
import { api } from '../../lib/api';

type AuthMode = 'login' | 'register' | 'verify' | 'forgot' | 'reset';

export function LoginPage({ onLogin, initialNotice = '' }: { onLogin: (user: User) => void; initialNotice?: string }) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(initialNotice);
  const [busy, setBusy] = useState(false);
  const [backendLive, setBackendLive] = useState<boolean | null>(null);

  useEffect(() => {
    let mounted = true;
    // Kiểm tra kết nối; nếu chưa có thì thử lại mỗi 5 giây (vd. backend đang khởi động)
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      api.checkHealth().then(live => {
        if (!mounted) return;
        setBackendLive(live);
        if (!live) timer = setTimeout(check, 5000);
      });
    };
    check();
    return () => {
      mounted = false;
      if (timer) clearTimeout(timer);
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
    if (busy) return;
    setError('');
    setNotice('');

    // --- Mode: REGISTER ---
    if (mode === 'register') {
      const usernameError = validateUsername(username);
      if (usernameError) return setError(usernameError);
      const cleanUsername = normalizeAccountId(username);
      const cleanEmail = normalizeAccountId(email);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) return setError('Vui lòng nhập địa chỉ email hợp lệ.');
      if (password.length < 8) return setError('Mật khẩu cần ít nhất 8 ký tự theo yêu cầu bảo mật.');
      if (password !== confirmation) return setError('Mật khẩu xác nhận chưa khớp.');

      setBusy(true);
      try {
        const created = await api.register(cleanUsername, cleanEmail, password);
        setBusy(false);
        // Bước xác thực OTP dùng đúng email đã lưu (chữ thường)
        setEmail(cleanEmail);
        setMode('verify');
        setNotice(created.email_sent === false
          ? 'Tài khoản đã được tạo nhưng máy chủ chưa gửi được email OTP. Bấm "Gửi lại mã OTP" để thử lại.'
          : 'Đã gửi mã OTP đến email của bạn. Vui lòng nhập mã để hoàn tất đăng ký.');
      } catch (err) {
        setBusy(false);
        setError(err instanceof Error ? friendlyAuthError(err.message) : 'Đăng ký không thành công.');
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
        const res = await api.forgotPassword(normalizeAccountId(email));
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
        const res = await api.resetPassword(normalizeAccountId(email), otpCode.trim(), password);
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
    if (!password) return setError('Vui lòng nhập mật khẩu.');

    setBusy(true);
    try {
      const lowered = normalizeAccountId(userOrEmail);
      let res;
      try {
        res = await api.login(lowered, password);
      } catch (firstError) {
        // Tài khoản đăng ký trước đây có thể còn chữ hoa trong tên/email
        const status = (firstError as { status?: number }).status;
        if (status !== 401 || lowered === userOrEmail) throw firstError;
        res = await api.login(userOrEmail, password);
      }
      setBusy(false);
      onLogin({ id: res.user.id, name: res.user.username, email: res.user.email });
      setPassword('');
    } catch (err) {
      setBusy(false);
      const msg = err instanceof Error ? err.message : 'Đăng nhập không thành công.';
      if (msg.includes('chưa được xác thực')) {
        setMode('verify');
        if (userOrEmail.includes('@')) {
          setEmail(normalizeAccountId(userOrEmail));
          setNotice(msg);
        } else {
          setEmail('');
          setNotice('Tài khoản chưa được xác thực. Nhập email của tài khoản rồi bấm "Gửi lại mã OTP" để nhận mã.');
        }
        return;
      }
      setError(friendlyAuthError(msg));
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
          <h1>Hỏi đáp ngay trên giáo trình của bạn</h1>
          <p>
            Tải lên bài giảng, giáo trình của từng môn. Đặt câu hỏi và nhận câu trả lời kèm nguồn trích dẫn để đối chiếu với tài liệu gốc.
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
              <b>Cơ sở dữ liệu.pdf</b>
              <span className="paper-line" />
              <span className="paper-line short" />
              <span className="paper-line" />
              <span className="paper-line medium" />
              <div className="paper-highlight">Khóa chính là gì?</div>
            </div>
            <div className="floating-quote">
              <Quote size={18} />
              <span>
                Câu trả lời luôn ghi rõ
                <br />
                <strong>trích từ tài liệu nào.</strong>
              </span>
            </div>
            <span className="illustration-dot dot-one" />
            <span className="illustration-dot dot-two" />
          </div>
        </div>
        <footer className="story-footer">
          <span>© 2026 RAG Course</span>
        </footer>
      </section>

      <section className="auth-form-side">
        <span className="status-badge">
          <span className="status-dot" style={{ background: backendLive === true ? '#438a4d' : backendLive === false ? '#c0533a' : '#888' }} />
          {backendLive === true ? 'Máy chủ: Sẵn sàng' : backendLive === false ? 'Không kết nối được máy chủ' : 'Đang kiểm tra kết nối…'}
        </span>
        <div className="auth-form-wrap">
          {mode !== 'login' && (
            <button type="button" className="auth-back-button" disabled={busy} onClick={() => switchMode('login')}>
              <ArrowLeft size={15} /> Quay lại đăng nhập
            </button>
          )}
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
                Tên đăng nhập
                <input
                  autoComplete="username"
                  value={username}
                  maxLength={60}
                  onChange={e => setUsername(e.target.value.replace(/\s/g, ''))}
                  placeholder="ví dụ: minhanh"
                  aria-describedby="username-hint"
                  required
                />
                <small id="username-hint" className="field-hint">
                  2–60 ký tự, không có khoảng trắng và dấu @. Không phân biệt chữ hoa, chữ thường.
                </small>
              </label>
            )}

            {/* Email field (for login, register, verify, forgot, reset) */}
            <label>
              {mode === 'login' ? 'Email hoặc tên đăng nhập' : 'Email'}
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
                <div className="password-input">
                  <input
                    type={visible ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmation}
                    maxLength={100}
                    onChange={e => setConfirmation(e.target.value)}
                    required
                    placeholder="Nhập lại mật khẩu"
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
              <button type="button" disabled={busy} onClick={() => switchMode('register')}>Đăng ký ngay</button>
            </p>
          )}

          {mode === 'register' && (
            <p className="auth-switch">
              Bạn đã có tài khoản?{' '}
              <button type="button" disabled={busy} onClick={() => switchMode('login')}>Đăng nhập</button>
            </p>
          )}

          {mode === 'verify' && (
            <div style={{ marginTop: 18, fontSize: 14 }}>
              <button type="button" className="text-button" disabled={busy} onClick={handleResendOtp}>
                <RefreshCw size={14} className={busy ? 'spin' : ''} /> Gửi lại mã OTP
              </button>
            </div>
          )}

          {backendLive === false && (
            <p className="form-error" role="alert">
              Không kết nối được máy chủ RAG Course. Hãy kiểm tra backend đã chạy ở cổng 8000.
            </p>
          )}
        </div>
      </section>
    </main>
  );
}
