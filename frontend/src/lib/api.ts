/**
 * RAG Course API Client
 * Kết nối Frontend React với Backend FastAPI
 */

function defaultApiBase(): string {
  const configured = import.meta.env.VITE_API_BASE_URL;
  if (configured) return configured;
  // Web và app Electron đóng gói (app://local) đều gọi thẳng backend đã deploy; muốn đổi thì đặt VITE_API_BASE_URL khi build
  return 'https://api.doicanh.tech';
}

const API_BASE = defaultApiBase();

// Được App đăng ký: gọi khi token hết hạn/không hợp lệ để đưa người dùng về màn hình đăng nhập
let unauthorizedHandler: (() => void) | null = null;
// Được App đăng ký: báo khi mất / có lại kết nối tới máy chủ (dùng để hiện cảnh báo mất kết nối)
let connectionHandler: ((online: boolean) => void) | null = null;

const OFFLINE_MESSAGE = 'Không kết nối được máy chủ RAG Course. Vui lòng thử lại sau ít phút.';
const TIMEOUT_524_MESSAGE = 'Máy chủ xử lý quá thời gian chờ của cổng kết nối (524). Tác vụ có thể vẫn đang tiếp tục ở nền.';

export interface ApiUser {
  id: number;
  username: string;
  email: string;
  is_verified: boolean;
  created_at: string;
}

export interface RegisterResponse extends ApiUser {
  /** false: tài khoản đã tạo nhưng máy chủ chưa gửi được email OTP */
  email_sent?: boolean;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: ApiUser;
}

export interface ApiCourse {
  course_id: number;
  user_id: number;
  name: string;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface ApiDocument {
  document_id: number;
  course_id: number;
  filename: string;
  filepath: string;
  status: 'uploaded' | 'indexing' | 'indexed' | 'failed' | string;
  upload_at: string;
  error?: string | null;
}

export interface ApiChatSession {
  id: number;
  course_id: number;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface ApiChatMessage {
  id: number;
  session_id: number;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
}

export interface SendMessageResponse {
  user_message: ApiChatMessage;
  assistant_message: ApiChatMessage;
}

export interface IndexResponse {
  status?: 'indexing' | string;
  course_id: number;
  total_documents?: number;
  total_chunks?: number;
  new_chunks?: number;
  failed_files?: string[];
  message: string;
}

export interface AskResponse {
  question: string;
  answer: string;
}

class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail || `HTTP ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

const TOKEN_KEY = 'rag_course_token';
const USER_KEY = 'rag_course_user';

export const api = {
  setUnauthorizedHandler(handler: (() => void) | null) {
    unauthorizedHandler = handler;
  },

  setConnectionHandler(handler: ((online: boolean) => void) | null) {
    connectionHandler = handler;
  },

  // --- Auth Token Helpers ---
  getToken(): string | null {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },

  setSession(token: string, user: ApiUser) {
    try {
      localStorage.setItem(TOKEN_KEY, token);
      localStorage.setItem(USER_KEY, JSON.stringify(user));
    } catch (e) {
      console.error('Failed to save session to localStorage', e);
    }
  },

  getSavedUser(): ApiUser | null {
    try {
      const data = localStorage.getItem(USER_KEY);
      return data ? JSON.parse(data) : null;
    } catch {
      return null;
    }
  },

  clearSession() {
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    } catch (e) {
      console.error('Failed to clear session', e);
    }
  },

  async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const token = this.getToken();
    const headers = new Headers(options.headers || {});

    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
      headers.set('Content-Type', 'application/json');
    }

    const url = `${API_BASE}${endpoint}`;
    let res: Response;
    try {
      res = await fetch(url, { ...options, headers });
    } catch (err) {
      connectionHandler?.(false);
      throw new ApiError(0, OFFLINE_MESSAGE);
    }

    // Qua proxy của Vite (bản dev), máy chủ tắt sẽ trả 502/504 thay vì lỗi mạng
    if (res.status === 502 || res.status === 504) {
      connectionHandler?.(false);
      throw new ApiError(0, OFFLINE_MESSAGE);
    }
    connectionHandler?.(true);

    // Cloudflare 524: kết nối tới máy chủ vẫn thông nhưng xử lý quá 100 giây
    if (res.status === 524) {
      throw new ApiError(524, TIMEOUT_524_MESSAGE);
    }

    if (!res.ok) {
      let detail = `Lỗi ${res.status}`;
      try {
        const errorData = await res.json();
        if (typeof errorData?.detail === 'string') {
          detail = errorData.detail;
        } else if (Array.isArray(errorData?.detail)) {
          detail = errorData.detail.map((e: { msg?: string }) => e.msg).filter(Boolean).join(', ');
        } else if (errorData?.message) {
          detail = errorData.message;
        }
      } catch {
        detail = res.statusText || detail;
      }

      if (res.status === 401 && token) {
        // Token hết hạn hoặc không hợp lệ: xóa phiên và đưa về màn hình đăng nhập
        this.clearSession();
        unauthorizedHandler?.();
      }

      throw new ApiError(res.status, detail);
    }

    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      return (await res.json()) as T;
    }
    return (await res.text()) as unknown as T;
  },

  // --- Health Check ---
  async checkHealth(): Promise<boolean> {
    try {
      const res = await fetch(`${API_BASE}/api/health`, { method: 'GET' });
      return res.ok;
    } catch {
      return false;
    }
  },

  // --- Auth Endpoints ---
  async register(username: string, email: string, password: string): Promise<RegisterResponse> {
    return this.request<RegisterResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, email, password }),
    });
  },

  async verifyEmail(email: string, otpCode: string): Promise<ApiUser> {
    return this.request<ApiUser>('/api/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ email, otp_code: otpCode }),
    });
  },

  async resendOtp(email: string): Promise<{ message: string }> {
    return this.request<{ message: string }>('/api/auth/resend-otp', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  async login(usernameOrEmail: string, password: string): Promise<TokenResponse> {
    const res = await this.request<TokenResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username_or_email: usernameOrEmail, password }),
    });
    this.setSession(res.access_token, res.user);
    return res;
  },

  async forgotPassword(email: string): Promise<{ message: string }> {
    return this.request<{ message: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  async resetPassword(email: string, otpCode: string, newPassword: string): Promise<{ message: string }> {
    return this.request<{ message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ email, otp_code: otpCode, new_password: newPassword }),
    });
  },

  async getMe(): Promise<ApiUser> {
    return this.request<ApiUser>('/api/auth/me');
  },

  // --- Course Endpoints ---
  async listCourses(): Promise<ApiCourse[]> {
    return this.request<ApiCourse[]>('/api/courses');
  },

  async getCourse(courseId: number | string): Promise<ApiCourse> {
    return this.request<ApiCourse>(`/api/courses/${courseId}`);
  },

  async createCourse(name: string, description?: string): Promise<ApiCourse> {
    return this.request<ApiCourse>('/api/courses', {
      method: 'POST',
      body: JSON.stringify({ name, description: description || null }),
    });
  },

  async updateCourse(courseId: number | string, name?: string, description?: string): Promise<ApiCourse> {
    return this.request<ApiCourse>(`/api/courses/${courseId}`, {
      method: 'PUT',
      body: JSON.stringify({ name, description }),
    });
  },

  async deleteCourse(courseId: number | string): Promise<{ message: string }> {
    return this.request<{ message: string }>(`/api/courses/${courseId}`, {
      method: 'DELETE',
    });
  },

  // --- Documents Endpoints ---
  async listFiles(courseId: number | string): Promise<ApiDocument[]> {
    return this.request<ApiDocument[]>(`/api/courses/${courseId}/files`);
  },

  async uploadFile(
    courseId: number | string,
    file: File,
    onProgress?: (percent: number) => void,
  ): Promise<ApiDocument> {
    const formData = new FormData();
    formData.append('file', file);

    if (typeof XMLHttpRequest === 'undefined') {
      return this.request<ApiDocument>(`/api/courses/${courseId}/files`, {
        method: 'POST',
        body: formData,
      });
    }

    const token = this.getToken();
    const url = `${API_BASE}/api/courses/${courseId}/files`;

    return new Promise<ApiDocument>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', url);
      if (token) {
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      }

      if (onProgress && xhr.upload) {
        xhr.upload.onprogress = event => {
          if (event.lengthComputable && event.total > 0) {
            onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
          }
        };
      }

      xhr.onerror = () => {
        connectionHandler?.(false);
        reject(new ApiError(0, OFFLINE_MESSAGE));
      };
      xhr.ontimeout = () => {
        connectionHandler?.(false);
        reject(new ApiError(0, OFFLINE_MESSAGE));
      };
      xhr.onabort = () => {
        reject(new ApiError(0, 'Đã hủy tải tệp lên.'));
      };

      xhr.onload = () => {
        if (xhr.status === 502 || xhr.status === 504) {
          connectionHandler?.(false);
          reject(new ApiError(0, OFFLINE_MESSAGE));
          return;
        }
        connectionHandler?.(true);

        if (xhr.status === 524) {
          reject(new ApiError(524, TIMEOUT_524_MESSAGE));
          return;
        }

        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            resolve(JSON.parse(xhr.responseText) as ApiDocument);
          } catch {
            reject(new ApiError(xhr.status, 'Phản hồi máy chủ không hợp lệ.'));
          }
          return;
        }

        let detail = `Lỗi ${xhr.status}`;
        try {
          const errorData = JSON.parse(xhr.responseText);
          if (typeof errorData?.detail === 'string') {
            detail = errorData.detail;
          } else if (Array.isArray(errorData?.detail)) {
            detail = errorData.detail.map((e: { msg?: string }) => e.msg).filter(Boolean).join(', ');
          } else if (errorData?.message) {
            detail = errorData.message;
          }
        } catch {
          detail = xhr.statusText || detail;
        }

        if (xhr.status === 401 && token) {
          this.clearSession();
          unauthorizedHandler?.();
        }
        reject(new ApiError(xhr.status, detail));
      };

      xhr.send(formData);
    });
  },

  async deleteFile(fileId: number | string): Promise<{ message: string }> {
    return this.request<{ message: string }>(`/api/courses/files/${fileId}`, {
      method: 'DELETE',
    });
  },

  getFileDownloadUrl(fileId: number | string): string {
    return `${API_BASE}/api/courses/files/${fileId}/download`;
  },

  async downloadFileBlob(fileId: number | string): Promise<Blob> {
    const token = this.getToken();
    const headers = new Headers();
    if (token) headers.set('Authorization', `Bearer ${token}`);

    let res: Response;
    try {
      res = await fetch(this.getFileDownloadUrl(fileId), { headers });
    } catch {
      connectionHandler?.(false);
      throw new ApiError(0, OFFLINE_MESSAGE);
    }
    if (res.status === 502 || res.status === 504) {
      connectionHandler?.(false);
      throw new ApiError(0, OFFLINE_MESSAGE);
    }
    if (!res.ok) {
      if (res.status === 401 && token) {
        this.clearSession();
        unauthorizedHandler?.();
      }
      throw new ApiError(res.status, 'Không thể tải file từ máy chủ');
    }
    return res.blob();
  },

  // --- RAG Index & Q&A Endpoints ---
  async indexCourse(courseId: number | string): Promise<IndexResponse> {
    return this.request<IndexResponse>(`/api/courses/${courseId}/index`, {
      method: 'POST',
    });
  },

  async askQuestion(courseId: number | string, question: string, topK: number = 6, documentIds?: number[]): Promise<AskResponse> {
    return this.request<AskResponse>(`/api/courses/${courseId}/ask`, {
      method: 'POST',
      body: JSON.stringify({ question, top_k: topK, document_ids: documentIds }),
    });
  },

  // --- Chat Sessions & Messages Endpoints ---
  async listChatSessions(courseId: number | string): Promise<ApiChatSession[]> {
    return this.request<ApiChatSession[]>(`/api/courses/${courseId}/chats`);
  },

  async createChatSession(courseId: number | string, title?: string): Promise<ApiChatSession> {
    return this.request<ApiChatSession>(`/api/courses/${courseId}/chats`, {
      method: 'POST',
      body: JSON.stringify({ title: title || 'Cuộc trò chuyện mới' }),
    });
  },

  async listChatMessages(courseId: number | string, chatId: number | string): Promise<ApiChatMessage[]> {
    return this.request<ApiChatMessage[]>(`/api/courses/${courseId}/chats/${chatId}/messages`);
  },

  async sendChatMessage(
    courseId: number | string,
    chatId: number | string,
    question: string,
    topK: number = 6,
    documentIds?: number[]
  ): Promise<SendMessageResponse> {
    return this.request<SendMessageResponse>(`/api/courses/${courseId}/chats/${chatId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ question, top_k: topK, document_ids: documentIds }),
    });
  },

  async deleteChatSession(courseId: number | string, chatId: number | string): Promise<{ message: string }> {
    return this.request<{ message: string }>(`/api/courses/${courseId}/chats/${chatId}`, {
      method: 'DELETE',
    });
  },
};
