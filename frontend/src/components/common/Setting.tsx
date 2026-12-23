import { useEffect, useState } from 'react';
import {
  Settings as SettingsIcon,
  Type,
  ShieldCheck,
  LogOut,
  X,
  Database,
  UserCheck,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { useFontSize } from './FontSizeContext';
import { useTheme, type Theme } from './ThemeContext';
import { CustomSelect } from './CustomSelect';
import { vault } from '../../utils/vaultCrypto';
import { api, authApi, type AuthResponse, type UserAccountStatus } from '../../api/client';
import { backupApi } from '../../api/v2Api';
import {
  isFirebaseConfigured,
  signInWithGooglePopup,
  consumeGoogleRedirectToken,
  signOutGoogle,
} from '../../utils/firebase';
import { RegeneratePhraseCard } from './RegeneratePhraseCard';

const Section: React.FC<{ title: string; icon: React.ReactNode; children: React.ReactNode }> = ({
  title,
  icon,
  children,
}) => (
  <div className="pd-pod rounded-xl">
    <div className="flex items-center gap-2.5 px-5 py-3.5 border-b border-[var(--border)]">
      <span className="text-[var(--muted)]">{icon}</span>
      <span className="text-[11px] font-mono font-bold uppercase tracking-widest text-[var(--muted)]">
        {title}
      </span>
    </div>
    <div className="px-5 py-4 flex flex-col gap-4">{children}</div>
  </div>
);

const Row: React.FC<{ label: string; right: React.ReactNode }> = ({ label, right }) => (
  <div className="flex items-center justify-between gap-4">
    <span className="text-sm font-medium">{label}</span>
    <div className="flex-shrink-0">{right}</div>
  </div>
);

const ThemeSelector: React.FC = () => {
  const { theme, setTheme } = useTheme();
  const themes: { value: Theme; label: string }[] = [
    { value: 'default', label: 'Stark Dark' },
    { value: 'matte-teal', label: 'Matte Teal' },
    { value: 'matte-charcoal', label: 'Matte Charcoal' },
    { value: 'midnight-purple', label: 'Midnight Purple' },
    { value: 'light-classic', label: 'Classic Light' },
  ];

  return (
    <CustomSelect
      value={theme}
      onChange={(val) => setTheme(val as Theme)}
      options={themes}
      className="w-[180px]"
    />
  );
};

const FontStepper: React.FC = () => {
  const { fontSize, increaseFontSize, decreaseFontSize } = useFontSize();
  const sizes = ['sm', 'base', 'lg', 'xl', '2xl', '3xl'];
  const idx = sizes.indexOf(fontSize);
  const labels: Record<string, string> = {
    sm: 'Small',
    base: 'Default',
    lg: 'Large',
    xl: 'X-Large',
    '2xl': '2X-Large',
    '3xl': '3X-Large',
  };

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        aria-label="Decrease text size"
        onClick={decreaseFontSize}
        disabled={idx === 0}
        className="pd-pusher w-7 h-7 flex items-center justify-center text-sm font-bold disabled:opacity-25 disabled:cursor-not-allowed"
      >
        −
      </button>
      <span className="text-xs font-mono w-16 text-center">{labels[fontSize]}</span>
      <button
        type="button"
        aria-label="Increase text size"
        onClick={increaseFontSize}
        disabled={idx === sizes.length - 1}
        className="pd-pusher w-7 h-7 flex items-center justify-center text-sm font-bold disabled:opacity-25 disabled:cursor-not-allowed"
      >
        +
      </button>
    </div>
  );
};

function updateLocalSession(res: AuthResponse) {
  localStorage.setItem('aabit_session_token', res.token);
  localStorage.setItem(
    'aabit_user_profile',
    JSON.stringify({
      name: res.name,
      email: res.email,
      emailVerified: res.emailVerified,
      loginMethod: res.loginMethod,
      firebaseLinked: res.firebaseLinked,
    })
  );
  window.dispatchEvent(new CustomEvent('aabit-profile-updated'));
}

export const Settings: React.FC = () => {
  const isVaultUnlocked = vault.isOpen();
  const [loggingOut, setLoggingOut] = useState(false);
  const [showVaultInfo, setShowVaultInfo] = useState(false);

  // Account & Migration state
  const [account, setAccount] = useState<UserAccountStatus | null>(null);
  const [showMigrateModal, setShowMigrateModal] = useState(false);
  const [showMergeModal, setShowMergeModal] = useState(false);
  const [oldEmail, setOldEmail] = useState('');
  const [oldPassword, setOldPassword] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [chosenMethod, setChosenMethod] = useState<'FIREBASE_ONLY' | 'HYBRID'>('FIREBASE_ONLY');
  const [migBusy, setMigBusy] = useState(false);
  const [migMsg, setMigMsg] = useState<{ text: string; isErr: boolean } | null>(null);

  // GitHub Backup state
  const [ghRepo, setGhRepo] = useState('');
  const [ghBranch, setGhBranch] = useState('main');
  const [ghToken, setGhToken] = useState('');
  const [ghEnabled, setGhEnabled] = useState(false);
  const [ghHasToken, setGhHasToken] = useState(false);
  const [ghStatus, setGhStatus] = useState('Loading...');

  useEffect(() => {
    authApi
      .me()
      .then((a) => {
        setAccount(a);
        setEditEmail(a.email);
      })
      .catch(() => {});

    // Finish redirect-based Google account linking if returning from Google
    consumeGoogleRedirectToken()
      .then(async ({ token: idToken, dropped }) => {
        if (dropped) {
          localStorage.removeItem('aabit_pending_link_method');
          setMigMsg({
            text: 'Browser blocked the Google redirect session. Allow popups for aabit.vercel.app in your address bar and click Verify with Google again.',
            isErr: true,
          });
          setShowMigrateModal(true);
          return;
        }
        if (!idToken) return;
        const savedMethod = (localStorage.getItem('aabit_pending_link_method') || 'FIREBASE_ONLY') as
          | 'FIREBASE_ONLY'
          | 'HYBRID';
        localStorage.removeItem('aabit_pending_link_method');
        const res = await authApi.linkFirebase(idToken, savedMethod);
        updateLocalSession(res);
        setAccount({
          name: res.name,
          email: res.email,
          emailVerified: res.emailVerified,
          loginMethod: res.loginMethod,
          firebaseLinked: res.firebaseLinked,
        });
        setEditEmail(res.email);
      })
      .catch((e: unknown) => {
        localStorage.removeItem('aabit_pending_link_method');
        const err = e as { response?: { data?: { message?: string } }; message?: string };
        setMigMsg({
          text: err.response?.data?.message || err.message || 'Could not complete Google verification.',
          isErr: true,
        });
        setShowMigrateModal(true);
      });

    backupApi
      .getConfig()
      .then((c) => {
        setGhRepo(c.githubRepo || '');
        setGhBranch(c.githubBranch || 'main');
        setGhEnabled(c.enabled);
        setGhHasToken(c.hasToken);
        setGhStatus(c.lastStatus || 'Not configured');
      })
      .catch(() => setGhStatus('Unavailable'));
  }, []);

  const handleSaveEmailOnly = async () => {
    if (!editEmail.trim() || migBusy) return;
    setMigBusy(true);
    setMigMsg(null);
    try {
      const res = await authApi.updateEmail(editEmail.trim());
      updateLocalSession(res);
      setAccount({
        name: res.name,
        email: res.email,
        emailVerified: res.emailVerified,
        loginMethod: res.loginMethod,
        firebaseLinked: res.firebaseLinked,
      });
      setMigMsg({ text: 'Email updated. Verify with Google to protect your account.', isErr: false });
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string } } };
      setMigMsg({ text: err.response?.data?.message || 'Failed to update email.', isErr: true });
    } finally {
      setMigBusy(false);
    }
  };

  const handleLinkFirebase = async () => {
    if (migBusy) return;
    setMigBusy(true);
    setMigMsg(null);
    try {
      localStorage.setItem('aabit_pending_link_method', chosenMethod);
      const idToken = await signInWithGooglePopup();
      if (!idToken) return; // redirecting via signInWithRedirect
      localStorage.removeItem('aabit_pending_link_method');
      const res = await authApi.linkFirebase(idToken, chosenMethod);
      updateLocalSession(res);
      setAccount({
        name: res.name,
        email: res.email,
        emailVerified: res.emailVerified,
        loginMethod: res.loginMethod,
        firebaseLinked: res.firebaseLinked,
      });
      setEditEmail(res.email);
      setShowMigrateModal(false);
    } catch (e: unknown) {
      localStorage.removeItem('aabit_pending_link_method');
      const err = e as { response?: { data?: { message?: string } }; message?: string };
      setMigMsg({
        text: err.response?.data?.message || err.message || 'Could not link Google account.',
        isErr: true,
      });
    } finally {
      setMigBusy(false);
    }
  };

  const handleMergeLegacy = async () => {
    if (!oldEmail.trim() || !oldPassword.trim() || migBusy) return;
    setMigBusy(true);
    setMigMsg(null);
    try {
      const res = await authApi.mergeLegacy(oldEmail.trim(), oldPassword.trim(), chosenMethod);
      updateLocalSession(res);
      setAccount({
        name: res.name,
        email: res.email,
        emailVerified: res.emailVerified,
        loginMethod: res.loginMethod,
        firebaseLinked: res.firebaseLinked,
      });
      setEditEmail(res.email);
      setOldEmail('');
      setOldPassword('');
      setShowMergeModal(false);
      window.location.href = '/';
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string } } };
      setMigMsg({
        text: err.response?.data?.message || 'Could not link older account.',
        isErr: true,
      });
    } finally {
      setMigBusy(false);
    }
  };

  const handleSaveBackup = async () => {
    if (!ghRepo.trim()) {
      setGhStatus('Enter a repository (owner/repo) before saving.');
      return;
    }
    try {
      const saved = await backupApi.saveConfig({
        githubRepo: ghRepo.trim(),
        githubBranch: ghBranch.trim() || 'main',
        githubToken: ghToken,
        enabled: ghEnabled,
      });
      setGhToken('');
      setGhHasToken(saved.hasToken);
      setGhStatus(saved.lastStatus || 'Configuration saved.');
    } catch {
      setGhStatus('Failed to save config');
    }
  };

  const handleBackupNow = async () => {
    setGhStatus('Running snapshot...');
    try {
      const res = await backupApi.backupNow();
      setGhStatus(res.status);
    } catch {
      setGhStatus('Backup failed');
    }
  };

  const handleDownloadJson = async () => {
    try {
      const raw = await backupApi.exportJson();
      const blob = new Blob([typeof raw === 'string' ? raw : JSON.stringify(raw, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `aabit_backup_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setGhStatus('Export failed');
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await api.post('/auth/logout');
    } catch {}
    await signOutGoogle();
    vault.lock();
    [
      'aabit_session_token',
      'aabit_user_profile',
      'aabit_vault_init',
      'aabit_vault_initialized',
      'isAuthenticated',
      'aabit_vault_pin_wrapped',
      'aabit_vault_phrase_wrapped',
    ].forEach((k) => localStorage.removeItem(k));
    window.location.href = '/auth';
  };

  const isLegacy = account?.loginMethod === 'LEGACY_PASSWORD';

  return (
    <div className="flex flex-col gap-5 max-w-2xl mx-auto animate-in fade-in duration-200">
      <div className="flex items-center gap-3 mb-1">
        <SettingsIcon size={18} className="text-[var(--muted)]" />
        <h1 className="text-base font-bold tracking-tight">Settings</h1>
      </div>

      {/* Security Upgrade Nudge for Legacy / Unverified Users */}
      {account && (isLegacy || !account.emailVerified) && (
        <div className="pd-pod p-4 border-[#FF471A]/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle size={18} className="text-[#FF6B47] flex-shrink-0 mt-0.5" />
            <div>
              <div className="font-mono text-xs font-bold text-[#FF6B47] uppercase">
                Security Recommendation · Upgrade Your Login
              </div>
              <div className="text-xs text-[var(--muted)] mt-0.5">
                Signed in as <span className="font-mono text-[var(--text)]">{account.email}</span> (
                {account.emailVerified ? 'verified' : 'unverified'}). Fix any email typo and link Google without losing any data.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setMigMsg(null);
              setShowMigrateModal(true);
            }}
            className="pd-pusher-orange px-3.5 py-2 text-xs font-mono font-bold uppercase"
          >
            Upgrade &amp; Verify
          </button>
        </div>
      )}

      {/* Account & Login Security */}
      {account && (
        <Section title="Account & Login Security" icon={<UserCheck size={13} />}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="dial-well p-3 space-y-1">
              <div className="font-mono text-[10px] text-[var(--muted)] uppercase">Email</div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium truncate">{account.email}</span>
                <span
                  className={`px-1.5 py-0.5 rounded font-mono text-[9px] font-bold ${
                    account.emailVerified
                      ? 'bg-[#4ADE80]/15 text-[#4ADE80]'
                      : 'bg-[#FACC15]/15 text-[#FACC15]'
                  }`}
                >
                  {account.emailVerified ? 'VERIFIED' : 'UNVERIFIED'}
                </span>
              </div>
            </div>
            <div className="dial-well p-3 space-y-1">
              <div className="font-mono text-[10px] text-[var(--muted)] uppercase">Login Method</div>
              <div className="text-xs font-medium">
                {account.loginMethod === 'FIREBASE_ONLY'
                  ? 'Google Only (Recommended)'
                  : account.loginMethod === 'HYBRID'
                  ? 'Google + Password'
                  : 'Legacy Email & Password'}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-[var(--muted)]">
              Habits, tasks, roadmaps, and encrypted vault keys remain intact when switching.
            </span>
            <div className="flex flex-wrap gap-2">
              {account.firebaseLinked && (
                <button
                  type="button"
                  onClick={() => {
                    setMigMsg(null);
                    setShowMergeModal(true);
                  }}
                  className="pd-pusher px-3 py-1.5 text-xs font-mono font-bold uppercase"
                >
                  Link Older Account
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMigMsg(null);
                  setShowMigrateModal(true);
                }}
                className="pd-pusher px-3 py-1.5 text-xs font-mono font-bold uppercase"
              >
                Edit Email / Login Method
              </button>
            </div>
          </div>
        </Section>
      )}

      {/* Appearance */}
      <Section title="Appearance" icon={<Type size={13} />}>
        <Row label="Color Theme" right={<ThemeSelector />} />
        <div className="border-t border-[var(--border)] my-1" />
        <Row label="Text size" right={<FontStepper />} />
      </Section>

      {/* Security & Vault */}
      <Section title="Security & Vault" icon={<ShieldCheck size={13} />}>
        {isVaultUnlocked ? (
          <>
            <div className="flex justify-between items-center mb-1">
              <div className="flex items-center gap-2">
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                <span className="text-[11px] font-mono text-emerald-500">Vault unlocked</span>
              </div>
              <button
                type="button"
                onClick={() => setShowVaultInfo(true)}
                className="text-[10px] text-emerald-500 hover:text-emerald-400 font-mono underline underline-offset-2"
              >
                Read about Vault
              </button>
            </div>
            <RegeneratePhraseCard />
          </>
        ) : (
          <div className="border border-dashed border-[var(--border)] rounded-xl p-5 text-center">
            <p className="text-[var(--muted)] font-mono text-xs">Vault is locked.</p>
          </div>
        )}
      </Section>

      {/* GitHub Rolling 5-Snapshot Backup */}
      <Section title="GitHub Rolling 5-Snapshot Backup" icon={<Database size={13} />}>
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              value={ghRepo}
              onChange={(e) => setGhRepo(e.target.value)}
              placeholder="owner/private-backup-repo"
              className="dial-well px-3 py-2 text-xs font-mono outline-none"
            />
            <input
              value={ghBranch}
              onChange={(e) => setGhBranch(e.target.value)}
              placeholder="main"
              className="dial-well px-3 py-2 text-xs font-mono outline-none"
            />
          </div>
          <input
            type="password"
            value={ghToken}
            onChange={(e) => setGhToken(e.target.value)}
            placeholder={
              ghHasToken
                ? 'GitHub PAT saved (enter to rotate)'
                : 'GitHub Fine-Grained PAT (Contents: Read & Write)'
            }
            className="w-full dial-well px-3 py-2 text-xs font-mono outline-none"
          />
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={ghEnabled}
              onChange={(e) => setGhEnabled(e.target.checked)}
              className="aabit-chk"
            />
            <span>Enable 1-minute dirty-write watcher (keeps last 5 snapshots, 0 idle commits)</span>
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleSaveBackup}
              className="pd-pusher-orange px-3 py-1.5 text-xs font-mono font-bold uppercase"
            >
              Save Config
            </button>
            <button
              type="button"
              onClick={handleBackupNow}
              className="pd-pusher px-3 py-1.5 text-xs font-mono font-bold uppercase"
            >
              Backup Now
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="pd-pusher-mint px-3 py-1.5 text-xs font-mono font-bold uppercase"
            >
              Download Local JSON
            </button>
          </div>
          <div className="font-mono text-[11px] text-[var(--muted)]">Status: {ghStatus}</div>
        </div>
      </Section>

      {/* Session */}
      <Section title="Session" icon={<LogOut size={13} />}>
        <Row
          label="Sign out"
          right={
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-red-900/50 text-red-400 hover:bg-red-950/30 hover:border-red-800 transition-colors text-xs font-mono font-bold disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <LogOut size={12} />
              {loggingOut ? 'Signing out…' : 'Sign out'}
            </button>
          }
        />
      </Section>

      <div className="flex gap-4 text-[10px] font-mono text-[var(--muted)] px-1">
        <span>V1.0.0</span>
      </div>

      {/* Verify Email & Upgrade Login Modal */}
      {showMigrateModal && (
        <div
          className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={() => setShowMigrateModal(false)}
        >
          <div
            className="pd-pod w-full max-w-md p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
              <span className="font-mono text-xs font-bold uppercase text-[#4ADE80]">
                Verify Email &amp; Upgrade Login
              </span>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setShowMigrateModal(false)}
                className="text-[var(--muted)] hover:text-[var(--text)]"
              >
                <X size={15} />
              </button>
            </div>

            {migMsg && (
              <div
                className={`p-2.5 rounded border text-xs font-mono ${
                  migMsg.isErr
                    ? 'border-red-800/50 bg-red-950/25 text-red-300'
                    : 'border-emerald-800/50 bg-emerald-950/25 text-emerald-300'
                }`}
              >
                {migMsg.text}
              </div>
            )}

            <div className="space-y-2">
              <label className="block text-[11px] font-mono font-bold text-[var(--muted)]">
                1. FIX OR CONFIRM YOUR EMAIL
              </label>
              <div className="flex gap-2">
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="flex-1 dial-well px-3 py-2 text-xs outline-none"
                />
                <button
                  type="button"
                  disabled={migBusy}
                  onClick={handleSaveEmailOnly}
                  className="pd-pusher px-3 py-2 text-xs font-mono font-bold uppercase disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Save
                </button>
              </div>
              <p className="text-[11px] text-[var(--muted)]">
                Signed up with a typo email? Fix it here, or click Verify with Google below to adopt your verified Google email.
              </p>
            </div>

            <div className="space-y-2">
              <label className="block text-[11px] font-mono font-bold text-[var(--muted)]">
                2. CHOOSE LOGIN METHOD
              </label>
              <label className="dial-well p-3 flex items-start gap-2.5 cursor-pointer">
                <input
                  type="radio"
                  name="mig-method"
                  checked={chosenMethod === 'FIREBASE_ONLY'}
                  onChange={() => setChosenMethod('FIREBASE_ONLY')}
                  className="mt-0.5 accent-[#4ADE80]"
                />
                <div className="text-xs">
                  <div className="font-bold">
                    Google Only{' '}
                    <span className="font-mono text-[10px] text-[#4ADE80] ml-1">(Recommended)</span>
                  </div>
                  <div className="text-[var(--muted)] mt-0.5">
                    Retires your legacy password and protects your account with verified Google sign-in.
                  </div>
                </div>
              </label>
              <label className="dial-well p-3 flex items-start gap-2.5 cursor-pointer">
                <input
                  type="radio"
                  name="mig-method"
                  checked={chosenMethod === 'HYBRID'}
                  onChange={() => setChosenMethod('HYBRID')}
                  className="mt-0.5 accent-[#4ADE80]"
                />
                <div className="text-xs">
                  <div className="font-bold">Google + Keep Password</div>
                  <div className="text-[var(--muted)] mt-0.5">
                    Links Google while keeping email &amp; password active.
                  </div>
                </div>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowMigrateModal(false)}
                className="pd-pusher px-3 py-2 text-xs font-mono"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={migBusy || !isFirebaseConfigured()}
                onClick={handleLinkFirebase}
                className="pd-pusher-mint inline-flex items-center gap-1.5 px-4 py-2 text-xs font-mono font-bold uppercase disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {migBusy && <Loader2 size={13} className="animate-spin" />}
                <span>
                  {isFirebaseConfigured()
                    ? 'Verify with Google & Update'
                    : 'Google Sign-In Unavailable'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Link Older Password Account (Typo-Email Migration) Modal */}
      {showMergeModal && (
        <div
          className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={() => setShowMergeModal(false)}
        >
          <div
            className="pd-pod w-full max-w-md p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
              <span className="font-mono text-xs font-bold uppercase text-[#4ADE80]">
                Link Older Password Account
              </span>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setShowMergeModal(false)}
                className="text-[var(--muted)] hover:text-[var(--text)]"
              >
                <X size={15} />
              </button>
            </div>
            <p className="text-xs text-[var(--muted)]">
              Enter the email and password of your older account (even if it had a typo). All of its habits, tasks, roadmaps, and vault data will move to your Google sign-in (<span className="font-mono text-[var(--text)]">{account?.email}</span>).
            </p>
            {migMsg && (
              <div
                className={`p-2.5 rounded border text-xs font-mono ${
                  migMsg.isErr
                    ? 'border-red-800/50 bg-red-950/25 text-red-300'
                    : 'border-emerald-800/50 bg-emerald-950/25 text-emerald-300'
                }`}
              >
                {migMsg.text}
              </div>
            )}
            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-mono font-bold text-[var(--muted)] mb-1">
                  OLD EMAIL
                </label>
                <input
                  type="email"
                  value={oldEmail}
                  onChange={(e) => setOldEmail(e.target.value)}
                  placeholder="old-or-typo@example.com"
                  className="w-full dial-well px-3 py-2 text-xs outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-mono font-bold text-[var(--muted)] mb-1">
                  OLD PASSWORD
                </label>
                <input
                  type="password"
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  placeholder="Enter old account password"
                  className="w-full dial-well px-3 py-2 text-xs outline-none"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowMergeModal(false)}
                className="pd-pusher px-3 py-2 text-xs font-mono"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={migBusy || !oldEmail.trim() || !oldPassword.trim()}
                onClick={handleMergeLegacy}
                className="pd-pusher-mint inline-flex items-center gap-1.5 px-4 py-2 text-xs font-mono font-bold uppercase disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {migBusy && <Loader2 size={13} className="animate-spin" />}
                <span>Link &amp; Upgrade Account</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Vault Info Modal */}
      {showVaultInfo && (
        <div
          className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setShowVaultInfo(false)}
        >
          <div
            className="pd-pod p-5 max-w-md w-full shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck size={16} className="text-emerald-500" />
                <h2 className="text-sm font-bold font-mono uppercase tracking-wider">
                  The Experience Vault
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close vault info"
                onClick={() => setShowVaultInfo(false)}
                className="text-[var(--muted)] hover:text-[var(--text)] transition-colors"
              >
                <X size={15} />
              </button>
            </div>
            <div className="space-y-3 text-xs leading-relaxed text-[var(--muted)]">
              <p>
                Your journal is protected by client-side <strong className="text-[var(--text)]">AES-GCM 256-bit</strong> encryption. Every entry is encrypted in your browser before touching the server.
              </p>
              <p>
                Your master key lives only in your browser memory while unlocked and is wrapped by your <strong className="text-[var(--text)]">Vault PIN</strong> and <strong className="text-[var(--text)]">Recovery Phrase</strong>.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
