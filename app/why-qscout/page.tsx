"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { ArrowLeft } from "lucide-react";
import Logo from "../components/Logo";

const SilkBackground = dynamic(() => import("../components/SilkBackground"), { ssr: false });

export default function WhyQScoutPage() {
  return <main className="why-qscout-page">
    <SilkBackground speed={5} scale={1} color="#11335D" noiseIntensity={1.5} rotation={0} />
    <div className="why-qscout-top"><Link className="why-qscout-back" href="/"><ArrowLeft size={16} />Back to QScout</Link><Link href="/" aria-label="QScout home"><Logo /></Link></div>
    <section className="why-qscout-hero"><p className="eyebrow">ABOUT QSCOUT</p><h1>Why QScout<span>✦</span></h1><p>What this tool is, who it&apos;s for, and how it works.</p></section>
    <section className="why-qscout-card" aria-label="Why QScout">
      <div className="why-qscout-section">
        <h3>What QScout is</h3>
        <p>QScout is a scholarship discovery and eligibility assistant built specifically for Queen&apos;s University students. It helps you discover scholarships, bursaries, awards, and other funding routes, narrow a large catalogue using information you&apos;ve already supplied, understand published requirements without leaving QScout, and continue to the official Queen&apos;s page once a likely match has been identified.</p>
      </div>
      <div className="why-qscout-section">
        <h3>Not an official Queen&apos;s product</h3>
        <p>QScout is not affiliated with, endorsed by, or operated by Queen&apos;s University. &quot;Built for Queen&apos;s students&quot; describes who QScout is for, not official university status.</p>
      </div>
      <div className="why-qscout-section">
        <h3>How matching works</h3>
        <p>Matching is deterministic and rules-based, not AI-generated. QScout uses information such as your program, year, academic standing, financial need, and residency to distinguish strong matches from awards that still need review. Eligibility results are guidance, not a final award decision. The official scholarship description and the awarding institution always remain authoritative.</p>
      </div>
      <div className="why-qscout-section">
        <h3>Your answers, your control</h3>
        <p>Your answers are private to your account and are never exposed publicly. Eligibility-group questions are always optional.</p>
      </div>
    </section>
  </main>;
}
