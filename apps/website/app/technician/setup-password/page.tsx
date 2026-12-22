'use client';

import React, { useState } from 'react';

export default function TechnicianPinSetupPage() {
  const [message, setMessage] = useState('');
  async function copyInvitation() {
    const token = new URLSearchParams(window.location.search).get('token') || '';
    if (token.length < 32) { setMessage('Invitation missing. Ask LCW for a new PIN invitation.'); return; }
    try { await navigator.clipboard.writeText(token); setMessage('Invitation copied. Paste it into the LCW Technician APK.'); }
    catch { setMessage('Copy the invitation link from your private message and paste it into the APK.'); }
  }
  return <main className="mx-auto max-w-lg px-6 py-16">
    <h1 className="text-2xl font-bold text-slate-900">Technician PIN setup</h1>
    <p className="mt-4 text-slate-600">For your security, set your six-digit PIN in the LCW Technician Android app only.</p>
    <ol className="mt-5 list-decimal space-y-2 pl-5 text-slate-700">
      <li>Open the LCW Technician app.</li>
      <li>Tap Request Access, then Reset / Activate PIN.</li>
      <li>Paste the private invitation and enter your new PIN twice.</li>
      <li>Sign in using your mobile number and PIN.</li>
    </ol>
    <button type="button" onClick={()=>void copyInvitation()} className="mt-6 rounded-lg bg-blue-700 px-5 py-3 font-semibold text-white">Copy invitation</button>
    {message && <p role="status" className="mt-4 text-slate-700">{message}</p>}
  </main>;
}
