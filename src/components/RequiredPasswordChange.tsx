'use client';
import { useState, type FormEvent } from 'react';
import { KeyRound, LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { postJson } from '@/lib/client-api';
import './account.css';

export default function RequiredPasswordChange({ onSuccess, onLogout }: { onSuccess: () => Promise<void>; onLogout: () => Promise<void> }) {
  const [current, setCurrent] = useState(''), [password, setPassword] = useState(''), [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy) return;
    if (password !== confirm) { setError('كلمتا المرور غير متطابقتين.'); return; }
    setBusy(true); setError('');
    try {
      await postJson('/api/account', { action: 'password', currentPassword: current, newPassword: password });
      setCurrent(''); setPassword(''); setConfirm(''); await onSuccess();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذّر تغيير كلمة المرور.'); }
    finally { setBusy(false); }
  }
  return <main className="account-page"><section className="account-card" aria-labelledby="required-password-title">
    <span className="account-emblem"><KeyRound size={30}/></span><h1 id="required-password-title">اختر كلمة مرورك</h1>
    <p>كلمة المرور اللي أعطتك الإدارة مؤقتة. غيّرها حتى تكمّل دخولك.</p>
    <form className="account-form" onSubmit={submit}>
      <label>كلمة المرور المؤقتة<input type="password" required minLength={1} maxLength={128} autoComplete="current-password" value={current} onChange={e=>setCurrent(e.target.value)}/></label>
      <label>كلمة المرور الجديدة<input type="password" required minLength={1} maxLength={128} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>
      <label>تأكيد كلمة المرور الجديدة<input type="password" required minLength={1} maxLength={128} autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>
      {error&&<p className="account-error" role="alert">{error}</p>}
      <Button disabled={busy} type="submit"><KeyRound size={16}/>{busy?'جارٍ الحفظ…':'حفظ ومتابعة'}</Button>
      <Button disabled={busy} type="button" variant="outline" onClick={()=>void onLogout()}><LogOut size={16}/>تسجيل الخروج</Button>
    </form>
  </section></main>;
}