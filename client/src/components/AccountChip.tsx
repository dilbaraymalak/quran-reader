"use client";
// Account state, rendered into the reader's own top bar.
//
// The reader owns the header, so this mounts into the empty `#acctWrap` slot its
// markup reserves. Signed out, the reader stays fully usable — an account is an
// optional upgrade for syncing, never a gate on reading.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/_core/useAuth";

export default function AccountChip() {
  const { user, logout } = useAuth();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [, navigate] = useLocation();

  // The reader injects its header after mount, so the slot is looked up
  // *after* a render rather than during it.
  const [host, setHost] = useState<HTMLElement | null>(null);
  const tries = useRef(0);

  useEffect(() => {
    const find = () => {
      const el = document.getElementById("acctWrap");
      if (el) {
        setHost(el);
        return true;
      }
      return false;
    };
    if (find()) return;
    // The reader mounts synchronously in the same tick, but allow a few frames
    // in case of a slow paint before giving up quietly.
    let raf = 0;
    const tick = () => {
      if (find() || tries.current++ > 120) return;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const signOut = async () => {
    setBusy(true);
    try {
      await logout();
      setOpen(false);
      navigate("/");
    } finally {
      setBusy(false);
    }
  };

  const node = user ? (
    <div className="acct acct-in">
      <button
        type="button"
        className="acct-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        title={user.email}
      >
        <span className="acct-dot" aria-hidden="true" />
        <span className="acct-mail">{user.email}</span>
      </button>
      {open && (
        <div className="acct-pop" role="menu">
          <div className="acct-pop-head">
            <b>آپ کا اکاؤنٹ</b>
            <span>{user.email}</span>
          </div>
          <p className="acct-pop-note">
            آپ کی ترجیحات — تھیم، فونٹ سائز، قاری، وقفہ اور پڑھنے کی جگہ — محفوظ ہیں اور ہر ڈیوائس پر دستیاب ہوں گی۔
          </p>
          <button type="button" className="acct-signout" onClick={signOut} disabled={busy}>
            {busy ? "…" : "سائن آؤٹ"}
          </button>
        </div>
      )}
    </div>
  ) : (
    <div className="acct">
      <Link className="acct-link" to="/login">
        سائن ان
      </Link>
      <span className="acct-sep" aria-hidden="true">
        ·
      </span>
      <Link className="acct-link acct-link-strong" to="/signup">
        اکاؤنٹ بنائیں
      </Link>
    </div>
  );

  if (!host) return null;
  return createPortal(node, host);
}
