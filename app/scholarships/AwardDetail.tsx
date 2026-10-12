"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { ArrowLeft, X } from "lucide-react";
import styles from "./scholarships.module.css";

/**
 * Detail panel shell for /scholarships' `?award=` selection. Desktop: a non-modal <aside> column
 * beside the list. Mobile (modal): a native modal <dialog> (showModal gives the inert background
 * and keeps focus inside), full-screen, with body scroll locked. Escape closes in both (desktop: page-wide, see below); the heading
 * takes focus whenever the selected award changes. Returning focus to the opener is the page's job,
 * since it also has to happen when the browser's Back button closes the panel.
 */
export default function AwardDetail({ awardKey, title, modal, onClose, action, children }: { action?: ReactNode; awardKey: string; title: string; modal: boolean; onClose: () => void; children: ReactNode }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (modal && dialog && !dialog.open) dialog.showModal();
    headingRef.current?.focus();
  }, [modal, awardKey]);

  // Desktop Escape works page-wide, except while typing or while another dialog (tour, chat) is up.
  useEffect(() => {
    if (modal) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input:not([type=checkbox]):not([type=radio]):not([type=button]), select, textarea, [contenteditable]:not([contenteditable='false'])")) return;
      if (document.querySelector("[role='dialog']:not([aria-hidden='true']), dialog[open]")) return;
      onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [modal, onClose]);

  useEffect(() => {
    if (!modal) return;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = "hidden";
    return () => { root.style.overflow = previous; };
  }, [modal]);

  const header = <div className={styles.detailHeader}>
    {modal
      ? <button type="button" className={styles.detailBack} onClick={onClose}><ArrowLeft size={16} />Back</button>
      : <><span className={styles.detailActions} data-tour-step="detail-save">{action}</span><button type="button" className={styles.detailClose} onClick={onClose} aria-label="Close details"><X size={18} /></button></>}
    {modal && <span className={styles.detailActions} data-tour-step="detail-save">{action}</span>}
  </div>;
  const body = <div className={styles.detailBody}>
    <h2 id="award-detail-title" ref={headingRef} tabIndex={-1} className={styles.detailTitle}>{title}</h2>
    {children}
  </div>;

  return modal
    ? <dialog ref={dialogRef} className={`${styles.detail} ${styles.detailModal}`} aria-modal="true" aria-labelledby="award-detail-title" onCancel={(event) => { event.preventDefault(); onClose(); }}>{header}{body}</dialog>
    : <aside className={styles.detail} aria-labelledby="award-detail-title">{header}{body}</aside>;
}
