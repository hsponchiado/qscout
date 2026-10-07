"use client";

import { useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { gsap } from "gsap";
import Logo from "./Logo";
import styles from "./CardNav.module.css";

const desktopLinks = [
  { label: "Scholarships", href: "/scholarships" },
  { label: "Saved", href: "/scholarships?view=saved" },
  { label: "Tracker", href: "/tracker" },
  { label: "Profile", href: "/settings" }
];

type NavigationItem = { label: string; color: string; links: { label: string; href: string }[] };

const items: NavigationItem[] = [
  { label: "Scholarships", color: "#11335D", links: [{ label: "Find scholarships", href: "/scholarships" }, { label: "General answers", href: "/scholarship" }] },
  { label: "My progress", color: "#EEBD31", links: [{ label: "Scholarship matches", href: "/scholarships?view=matches" }, { label: "Needs review", href: "/scholarships?view=review" }, { label: "Application tracker", href: "/tracker" }] },
  { label: "Your profile", color: "#9D1939", links: [{ label: "Settings", href: "/settings" }, { label: "Saved", href: "/scholarships?view=saved" }, { label: "Why QScout", href: "/why-qscout" }, { label: "Terms & Privacy", href: "/legal" }] }
];

export function CardNav() {
  const [open, setOpen] = useState(false);
  const navRef = useRef<HTMLElement>(null);
  const cardsRef = useRef<HTMLDivElement[]>([]);
  const timelineRef = useRef<gsap.core.Timeline | null>(null);

  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const media = window.matchMedia("(max-width: 760px)");
    const expandedHeight = () => media.matches ? 410 : 290;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    gsap.set(nav, { height: 64, overflow: "hidden" });
    gsap.set(cardsRef.current, { y: 34, opacity: 0 });
    const timeline = gsap.timeline({ paused: true })
      .to(nav, { height: expandedHeight, duration: reduceMotion ? 0 : 0.45, ease: "power3.out" })
      .to(cardsRef.current, { y: 0, opacity: 1, duration: reduceMotion ? 0 : 0.35, stagger: reduceMotion ? 0 : 0.07, ease: "power3.out" }, "-=0.18");
    timelineRef.current = timeline;

    const onResize = () => { if (nav.classList.contains(styles.open)) gsap.set(nav, { height: expandedHeight() }); };
    window.addEventListener("resize", onResize);
    return () => { timeline.kill(); window.removeEventListener("resize", onResize); };
  }, []);

  const toggle = () => {
    const timeline = timelineRef.current;
    if (!timeline) return;
    if (open) { timeline.reverse(); setOpen(false); } else { timeline.play(); setOpen(true); }
  };

  return <div className={styles.container} data-tour-step="nav">
    <nav ref={navRef} className={`${styles.nav} ${open ? styles.open : ""}`} aria-label="QScout navigation">
      <div className={styles.topbar}>
        <div className={styles.brandGroup}>
          <button className={styles.menu} type="button" onClick={toggle} aria-label={open ? "Close navigation" : "Open navigation"} aria-expanded={open}>
            {open ? <X size={27}/> : <Menu size={28}/>}
          </button>
          <Link className={styles.brand} href="/" aria-label="QScout home"><Logo /></Link>
        </div>
        <div className={styles.desktopNav}>
          <ul className={styles.navLinks}>
            {desktopLinks.map((link) => <li key={link.label}><Link href={link.href}>{link.label}</Link></li>)}
          </ul>
          <Link className={styles.cta} href="/scholarships?view=matches">Explore matches <span className={styles.arrow}>→</span></Link>
        </div>
      </div>
      <div className={styles.cards} aria-hidden={!open}>
        {items.map((item, index) => <div className={styles.card} key={item.label} ref={(node) => { if (node) cardsRef.current[index] = node; }} style={{ backgroundColor: item.color }}>
          <span className={styles.cardLabel}>{item.label}</span>
          <div className={styles.links}>{item.links.map((link) => <a href={link.href} key={link.label}><ArrowUpRight size={16}/>{link.label}</a>)}</div>
        </div>)}
      </div>
    </nav>
  </div>;
}
