import { useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Eye, EyeOff, FileText, Quote, Sparkles, ShieldCheck } from 'lucide-react';
import { Brand } from '../../components/Brand';
import type { DemoUser } from '../../lib/demo-domain';
import { api } from '../../lib/api';

type AuthMode = 'login' | 'register' | 'verify' | 'forgot' | 'reset';

export function LoginPage({ onLogin }: { onLogin: (user: DemoUser) => void }) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [registeredUser, setRegisteredUser] = useState<{ email: string; name: string } | null>(null);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  function switchMode(nextRegister: boolean) {
    setRegister(nextRegister);
    setError('');
    setNotice('');
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(''); setNotice('');
    if (register && name.trim().length < 2) return setError('Vui lòng nhập tên có ít nhất 2 ký tự.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError('Vui lòng nhập địa chỉ email hợp lệ.');
    if (password.length < 6) return setError('Mật khẩu demo cần ít nhất 6 ký tự.');
    if (register && password !== confirmation) return setError('Mật khẩu xác nhận chưa khớp.');
    setBusy(true);
    await new Promise(resolve => setTimeout(resolve, 350));
    setBusy(false);
    const cleanEmail = email.trim().toLowerCase();
    if (cleanEmail === 'error@example.com') return setError('Không thể đăng nhập (kịch bản lỗi demo). Hãy thử email khác.');
    if (register) {
      const cleanName = name.trim();
      setRegisteredUser({ email: cleanEmail, name: cleanName });
      setPassword('');
      setConfirmation('');
      onLogin({ email: cleanEmail, name: cleanName });
      return;
    }
    const matchedName = registeredUser?.email === cleanEmail ? registeredUser.name : name.trim();
    onLogin({ email: cleanEmail, name: matchedName || (cleanEmail.startsWith('demo@') ? 'Minh Anh' : cleanEmail.split('@')[0]) });
    setPassword('');
  }
  return <main className="auth-page">
    <section className="auth-story">
      <Brand />
      <div className="story-content"><div className="eyebrow"><span className="status-dot" /> KHÔNG GIAN HỌC TẬP CỦA BẠN</div><h1>Biến tài liệu thành<br /><em>hiểu biết.</em></h1><p>Tập hợp những điều bạn đang học.<br />Đặt câu hỏi. Khám phá kết nối. Hiểu sâu hơn.</p>
        <div className="learning-illustration" aria-hidden="true"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><span className="illustration-spark"><Sparkles size={28} /></span><div className="floating-document"><span className="paper-icon"><FileText size={24} /></span><b>Những ý tưởng lớn</b><span className="paper-line" /><span className="paper-line short" /><span className="paper-line" /><span className="paper-line medium" /><div className="paper-highlight">Bắt đầu từ một câu hỏi.</div></div><div className="floating-quote"><Quote size={18} /><span>Kiến thức kết nối,<br /><strong>ý tưởng mở ra.</strong></span></div><span className="illustration-dot dot-one" /><span className="illustration-dot dot-two" /></div>
      </div><footer className="story-footer"><span>Được thiết kế cho những trí tò mò.</span><span>RAG Course · 2026</span></footer>
    </section>
    <section className="auth-form-side"><span className="demo-badge demo-badge-static"><span className="status-dot" /> Bản trải nghiệm frontend</span><div className="auth-form-wrap">{register && <button type="button" className="auth-back-button" disabled={busy} onClick={() => switchMode(false)}><ArrowLeft size={15} /> Quay lại đăng nhập</button>}<span className="mini-label">BẮT ĐẦU HÀNH TRÌNH CỦA BẠN</span><h2>{register ? 'Tạo tài khoản' : 'Chào mừng trở lại'}</h2><p className="muted">{register ? 'Một không gian mới cho những điều bạn muốn hiểu.' : 'Không gian học tập của bạn đang chờ.'}</p>
      <form onSubmit={submit}>
        {register && <label>Họ và tên<input autoComplete="name" value={name} maxLength={60} onChange={e => setName(e.target.value)} placeholder="Tên của bạn" required /></label>}
        <label>Email<input type="email" autoComplete="email" value={email} maxLength={120} onChange={e => setEmail(e.target.value)} placeholder="ban@example.com" required /></label>
        <label>Mật khẩu<div className="password-input"><input type={visible ? 'text' : 'password'} autoComplete={register ? 'new-password' : 'current-password'} value={password} maxLength={100} onChange={e => setPassword(e.target.value)} placeholder="Ít nhất 6 ký tự cho bản demo" required /><button type="button" className="icon-button" aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</button></div></label>
        {register && <label>Xác nhận mật khẩu<div className="password-input"><input type={visible ? 'text' : 'password'} autoComplete="new-password" value={confirmation} maxLength={100} onChange={e => setConfirmation(e.target.value)} required placeholder="Nhập lại mật khẩu" /><button type="button" className="icon-button" aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</button></div></label>}
        {error && <p className="form-error" role="alert">{error}</p>}{notice && <p className="form-success" role="status">{notice}</p>}
        <button className="button button-primary auth-submit" disabled={busy}>{busy ? 'Đang xử lý…' : register ? 'Tạo tài khoản demo' : 'Đăng nhập'}<ArrowRight size={18} /></button>
      </form><p className="auth-switch">{register ? 'Bạn đã có tài khoản?' : 'Chưa có tài khoản?'} <button type="button" disabled={busy} onClick={() => switchMode(!register)}>{register ? 'Đăng nhập' : 'Đăng ký'}</button></p>
      <div className="demo-hint"><ShieldCheck size={19} /><div><strong>Thử ngay, không cần máy chủ</strong><p>Dùng <b>demo@ragcourse.local</b> / <b>demo123</b>, hoặc email bất kỳ. Đăng nhập chỉ là mô phỏng; không nhập mật khẩu thật.</p><button type="button" disabled={busy} onClick={() => onLogin({ name: 'Minh Anh', email: 'demo@ragcourse.local' })}>Khám phá với tài khoản demo <ArrowRight size={14} /></button></div></div>
    </div><footer className="auth-footer">Tài liệu của bạn. Nhịp học của bạn.</footer></section>
  </main>;
}
