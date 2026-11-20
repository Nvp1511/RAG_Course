import logging
import os
import smtplib
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText

from dotenv import load_dotenv

logger = logging.getLogger(__name__)


def _get_smtp_config():
	load_dotenv(override=True)
	host = os.getenv("SMTP_HOST", "smtp.gmail.com")
	port = int(os.getenv("SMTP_PORT", "587"))
	user = os.getenv("SMTP_USER", "").strip()
	password = os.getenv("SMTP_PASSWORD", "").replace(" ", "").strip()
	from_name = os.getenv("EMAIL_FROM_NAME", "RAG Course")
	from_address = os.getenv("EMAIL_FROM_ADDRESS", user).strip() or user
	return host, port, user, password, from_name, from_address


def _build_otp_email(to_email: str, otp_code: str, from_name: str, from_address: str) -> MIMEMultipart:
	msg = MIMEMultipart("alternative")
	msg["Subject"] = "Mã xác thực tài khoản RAG Course"
	msg["From"] = f"{from_name} <{from_address}>"
	msg["To"] = to_email

	text_body = f"""\
Xin chào,

Mã OTP để xác thực tài khoản của bạn là:

  {otp_code}

Mã có hiệu lực trong 10 phút.
Vui lòng không chia sẻ mã này với bất kỳ ai.

Nếu bạn không thực hiện yêu cầu này, hãy bỏ qua email này.

Trân trọng,
{from_name}
"""

	html_body = f"""\
<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Xác thực tài khoản</title>
</head>
<body style="margin:0;padding:0;background:#f4f6fb;font-family:'Segoe UI',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6fb;padding:40px 0;">
    <tr>
      <td align="center">
        <table width="520" cellpadding="0" cellspacing="0"
          style="background:#ffffff;border-radius:16px;overflow:hidden;
                 box-shadow:0 4px 24px rgba(0,0,0,0.08);">
          <!-- Header -->
          <tr>
            <td style="background:linear-gradient(135deg,#6366f1 0%,#8b5cf6 100%);
                        padding:36px 40px;text-align:center;">
              <h1 style="margin:0;color:#ffffff;font-size:26px;font-weight:700;
                          letter-spacing:-0.5px;">RAG Course</h1>
              <p style="margin:8px 0 0;color:rgba(255,255,255,0.85);font-size:14px;">
                Xác thực tài khoản của bạn
              </p>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="padding:40px 40px 32px;">
              <p style="margin:0 0 24px;color:#374151;font-size:15px;line-height:1.6;">
                Xin chào! Đây là mã OTP để xác thực tài khoản của bạn:
              </p>
              <!-- OTP Box -->
              <div style="background:#f5f3ff;border:2px dashed #8b5cf6;
                          border-radius:12px;padding:24px;text-align:center;
                          margin:0 0 28px;">
                <span style="font-size:42px;font-weight:800;letter-spacing:12px;
                              color:#6366f1;font-family:'Courier New',monospace;">
                  {otp_code}
                </span>
              </div>
              <p style="margin:0 0 8px;color:#6b7280;font-size:13px;">
                ⏱ Mã có hiệu lực trong <strong>10 phút</strong>.
              </p>
              <p style="margin:0;color:#6b7280;font-size:13px;">
                🔒 Vui lòng không chia sẻ mã này với bất kỳ ai.
              </p>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="background:#f9fafb;padding:20px 40px;
                        border-top:1px solid #f0f0f0;text-align:center;">
              <p style="margin:0;color:#9ca3af;font-size:12px;">
                Nếu bạn không thực hiện yêu cầu này, hãy bỏ qua email này.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
"""

	msg.attach(MIMEText(text_body, "plain", "utf-8"))
	msg.attach(MIMEText(html_body, "html", "utf-8"))
	return msg


def _build_password_reset_email(to_email: str, otp_code: str, from_name: str, from_address: str) -> MIMEMultipart:
  msg = MIMEMultipart("alternative")
  msg["Subject"] = "Mã khôi phục mật khẩu RAG Course"
  msg["From"] = f"{from_name} <{from_address}>"
  msg["To"] = to_email

  text_body = f"""\
Xin chào,

Mã OTP để khôi phục mật khẩu của bạn là:

  {otp_code}

Mã có hiệu lực trong 10 phút và chỉ được sử dụng một lần.
Nếu bạn không yêu cầu khôi phục mật khẩu, hãy bỏ qua email này.

Trân trọng,
{from_name}
"""
  msg.attach(MIMEText(text_body, "plain", "utf-8"))
  return msg


def send_otp_email(to_email: str, otp_code: str) -> None:
	"""Gửi email chứa mã OTP xác thực qua SMTP.

	Raises:
		RuntimeError: Nếu SMTP chưa được cấu hình hoặc gửi thất bại.
	"""
	host, port, user, password, from_name, from_address = _get_smtp_config()

	if not user or not password:
		raise RuntimeError(
			"SMTP chưa được cấu hình. "
			"Vui lòng đặt SMTP_USER và SMTP_PASSWORD trong file .env."
		)

	msg = _build_otp_email(to_email, otp_code, from_name, from_address)

	try:
		with smtplib.SMTP(host, port, timeout=10) as server:
			server.ehlo()
			server.starttls()
			server.ehlo()  # Bắt buộc theo RFC 3207 sau starttls
			server.login(user, password)
			server.sendmail(from_address or user, to_email, msg.as_string())
		logger.info("OTP email sent successfully to %s", to_email)
	except (smtplib.SMTPAuthenticationError, smtplib.SMTPServerDisconnected) as exc:
		logger.exception("SMTP authentication/connection failed for %s", user)
		raise RuntimeError(
			"Xác thực gửi email thất bại: Google từ chối mật khẩu (BadCredentials) hoặc ngắt kết nối. "
			"Vui lòng tạo App Password (mật khẩu ứng dụng 16 ký tự) mới tại https://myaccount.google.com/apppasswords và cập nhật SMTP_PASSWORD trong file .env."
		) from exc
	except smtplib.SMTPException as exc:
		logger.exception("Failed to send OTP email to %s: %s", to_email, exc)
		raise RuntimeError(f"Không thể gửi email xác thực: {exc}") from exc


def send_password_reset_email(to_email: str, otp_code: str) -> None:
  """Gửi email OTP để khôi phục mật khẩu."""
  host, port, user, password, from_name, from_address = _get_smtp_config()

  if not user or not password:
    raise RuntimeError(
      "SMTP chưa được cấu hình. Vui lòng đặt SMTP_USER và SMTP_PASSWORD trong file .env."
    )

  msg = _build_password_reset_email(to_email, otp_code, from_name, from_address)
  try:
    with smtplib.SMTP(host, port, timeout=10) as server:
      server.ehlo()
      server.starttls()
      server.ehlo()
      server.login(user, password)
      server.sendmail(from_address or user, to_email, msg.as_string())
    logger.info("Password reset email sent successfully to %s", to_email)
  except smtplib.SMTPException as exc:
    logger.exception("Failed to send password reset email to %s: %s", to_email, exc)
    raise RuntimeError(f"Không thể gửi email khôi phục mật khẩu: {exc}") from exc
