import axios from 'axios';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'https://aabit.onrender.com/api/v1',
});

export interface Tag {
  id: string;
  name: string;
}

export interface ExperienceResponse {
  id: string;
  timestamp: string;
  markdownContent: string;
  sensitive: boolean;
  clientEncrypted: boolean;
  tags: string[];
}

export interface ExperienceRequest {
  markdownContent: string;
  sensitive: boolean;
  clientEncrypted: boolean;
  tags: string[];
}

export interface AuthResponse {
  token: string;
  name: string;
  email: string;
  emailVerified: boolean;
  loginMethod: 'LEGACY_PASSWORD' | 'FIREBASE_ONLY' | 'HYBRID';
  firebaseLinked: boolean;
}

export interface UserAccountStatus {
  name: string;
  email: string;
  emailVerified: boolean;
  loginMethod: 'LEGACY_PASSWORD' | 'FIREBASE_ONLY' | 'HYBRID';
  firebaseLinked: boolean;
}

export const authApi = {
  login: (email: string, password: string) =>
    api.post<AuthResponse>('/auth/login', { email, password }).then(r => r.data),
  register: (email: string, password: string, name?: string) =>
    api.post<AuthResponse>('/auth/register', { email, password, name }).then(r => r.data),
  firebaseLogin: (idToken: string) =>
    api.post<AuthResponse>('/auth/firebase', { idToken }).then(r => r.data),
  linkFirebase: (idToken: string, loginMethod: 'FIREBASE_ONLY' | 'HYBRID') =>
    api.post<AuthResponse>('/auth/link-firebase', { idToken, loginMethod }).then(r => r.data),
  mergeLegacy: (oldEmail: string, oldPassword: string, loginMethod: 'FIREBASE_ONLY' | 'HYBRID') =>
    api.post<AuthResponse>('/auth/merge-legacy', { oldEmail, oldPassword, loginMethod }).then(r => r.data),
  updateEmail: (email: string) =>
    api.put<AuthResponse>('/auth/email', { email }).then(r => r.data),
  me: () =>
    api.get<UserAccountStatus>('/auth/me').then(r => r.data),
};

export interface VaultMetadata {
  vaultPinWrapped: string | null;
  vaultPhraseWrapped: string | null;
}

// Outbound Handshake Interceptor
api.interceptors.request.use((config) => {
  const sessionToken = localStorage.getItem('aabit_session_token');
  if (sessionToken && config.headers) {
    config.headers.Authorization = `Bearer ${sessionToken}`;
  }
  return config;
}, (error) => Promise.reject(error));

// Inbound Error Boundary Interceptor
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      localStorage.removeItem('aabit_session_token');
      localStorage.removeItem('aabit_user_profile');
      if (window.location.pathname !== '/auth') {
        window.location.href = '/auth';
      }
    } else if (error.response && error.response.data && error.response.data.message) {
      // Dispatch a custom event to our GlobalErrorToast
      window.dispatchEvent(
        new CustomEvent('api-error', {
          detail: { message: error.response.data.message }
        })
      );
    } else {
      window.dispatchEvent(
        new CustomEvent('api-error', {
          detail: { message: 'An unexpected network error occurred.' }
        })
      );
    }
    return Promise.reject(error);
  }
);