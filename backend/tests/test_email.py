"""
Script kiểm tra kết nối SMTP và gửi email thử nghiệm.
Chạy: python test_email.py [email_nhan]
"""
import os
import sys
from pathlib import Path

# Đảm bảo import được module app khi chạy từ bất kỳ thư mục nào
backend_dir = Path(__file__).resolve().parent.parent
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

if sys.stdout.encoding and sys.stdout.encoding.lower() != "utf-8":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

from dotenv import load_dotenv

load_dotenv(backend_dir / ".env", override=True)

from app.services.email_service import send_otp_email, _get_smtp_config


def main():
    host, port, user, password, from_name, from_address = _get_smtp_config()

    print("=" * 60)
    print("KIỂM TRA CẤU HÌNH SMTP")
    print("=" * 60)
    print(f"- SMTP Host    : {host}:{port}")
    print(f"- SMTP User    : {user}")
    print(f"- Password     : {'*' * len(password)} ({len(password)} ký tự)")
    print(f"- From Name    : {from_name}")
    print(f"- From Address : {from_address}")
    print("-" * 60)

    if not user or not password:
        print("[LỖI] SMTP_USER hoặc SMTP_PASSWORD chưa được điền trong file .env")
        return

    # Email nhận test (lấy từ tham số dòng lệnh hoặc mặc định là email gửi)
    to_email = sys.argv[1] if len(sys.argv) > 1 else user
    import random
    test_otp = str(random.randint(100000, 999999))
    print(f"Đang gửi email OTP thử nghiệm ({test_otp}) đến: {to_email} ...")

    try:
        send_otp_email(to_email, test_otp)
        print(f"\n[THÀNH CÔNG] Đã gửi email xác thực thành công!")
        print(f"-> Mã OTP vừa gửi là: {test_otp}")
        print(f"-> Vui lòng kiểm tra hộp thư đến (hoặc thư mục Spam) của: {to_email}")
    except RuntimeError as e:
        print(f"\n[THẤT BẠI] Gửi email không thành công:")
        print(f"Chi tiết: {e}")


if __name__ == "__main__":
    main()
