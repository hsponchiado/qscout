"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { ArrowLeft } from "lucide-react";
import Logo from "../components/Logo";

const SilkBackground = dynamic(() => import("../components/SilkBackground"), { ssr: false });

export default function LegalPage() {
  return <main className="why-qscout-page">
    <SilkBackground speed={5} scale={1} color="#11335D" noiseIntensity={1.5} rotation={0} />
    <div className="why-qscout-top"><Link className="why-qscout-back" href="/"><ArrowLeft size={16} />Back to QScout</Link><Link href="/" aria-label="QScout home"><Logo /></Link></div>
    <section className="why-qscout-hero"><p className="eyebrow">ABOUT QSCOUT</p><h1>Legal<span>✦</span></h1><p>Terms of Service and Privacy Policy for QScout. Last updated: August 23, 2026.</p></section>
    <section className="why-qscout-card" aria-label="Legal">
        <div id="privacy" className="why-qscout-section"><h2>Privacy Policy</h2></div>
        <div className="why-qscout-section">
          <h3>Who operates QScout</h3>
          <p>QScout is operated by Henrique, an individual developer. QScout is not affiliated with, endorsed by, or operated by Queen&apos;s University.</p>
        </div>
        <div className="why-qscout-section">
          <h3>What QScout collects</h3>
          <p>When you create an account, QScout stores your account email and password (via Supabase Auth), and the profile information you provide: your name, program, year, study stage, academic standing, financial need, residency, eligibility groups, preferred funding amount, acceptable application effort, career interests, and skills. QScout also stores which scholarships you&apos;ve saved, their application status, and your notification preferences (deadline reminders and the weekly quick-wins email).</p>
        </div>
        <div className="why-qscout-section">
          <h3>What stays on your device</h3>
          <p>Your individual answers to scholarship-specific eligibility questions are stored only on your own device (browser local storage), never sent to QScout&apos;s servers, and are cleared automatically when you sign out. They are not synchronized across devices. QScout also keeps a temporary local cache of your profile so pages load without re-fetching it — this cache is cleared on sign-out the same way. PostHog, QScout&apos;s analytics provider, also sets its own cookie and local storage entry on your device to recognize repeat visits anonymously — this is separate from QScout&apos;s own storage described above and is not cleared when you sign out.</p>
        </div>
        <div className="why-qscout-section">
          <h3>Who QScout shares data with</h3>
          <p>QScout uses a small number of service providers, and shares only what each one needs to do its job: Supabase for authentication and database storage (access is restricted to your own account via Row Level Security); Resend for delivering your sign-up confirmation code, deadline reminder emails, and the weekly nudge email; Google Gemini for the optional chat assistant — only if you use it: the messages you type into the chat, plus a limited set of profile fields (your name, program, year, study stage, academic standing, funding amount, application effort, interests, skills, and funding-route preferences). QScout itself never includes your residency, financial need, or eligibility-group answers in what it sends to Gemini — but anything you type into the chat is sent as-is, so avoid volunteering sensitive details there. Vercel hosts the application itself. PostHog collects product analytics (page views and interactions) to help improve QScout — no scholarship-profile fields are sent to it. QScout does not sell your data or share it with anyone else.</p>
        </div>
        <div className="why-qscout-section">
          <h3>Sensitive information</h3>
          <p>Residency, financial need, and eligibility-group (identity) questions are optional wherever QScout&apos;s matching logic allows it, and your answers to them are never shown publicly or to other users.</p>
        </div>
        <div className="why-qscout-section">
          <h3>Your rights</h3>
          <p>You can update most of your information yourself in Settings. To access, correct, or delete your account data, email qscout@sponch.dev — account data is deleted within 30 days of a verified request.</p>
        </div>
        <div className="why-qscout-section">
          <h3>Governing law</h3>
          <p>This policy is governed by the laws of Ontario, Canada, and Canada&apos;s Personal Information Protection and Electronic Documents Act (PIPEDA).</p>
        </div>
        <div className="why-qscout-section">
          <h3>Contact</h3>
          <p>Questions about this policy: qscout@sponch.dev.</p>
        </div>
        <div id="terms" className="why-qscout-section"><h2>Terms of Service</h2></div>
        <div className="why-qscout-section">
          <h3>What QScout is</h3>
          <p>QScout is a scholarship discovery and eligibility assistant built for Queen&apos;s University students. QScout is not affiliated with, endorsed by, or operated by Queen&apos;s University.</p>
        </div>
        <div className="why-qscout-section">
          <h3>Guidance, not a decision</h3>
          <p>Eligibility results shown in QScout are guidance to help you narrow down scholarships worth investigating — they are not a final award decision. The official scholarship description published by Queen&apos;s, and Queen&apos;s itself, are always the authoritative source. QScout does not guarantee that any listed award is currently open, unchanged from its published source, or accurately summarized.</p>
        </div>
        <div className="why-qscout-section">
          <h3>No warranty</h3>
          <p>QScout is provided &quot;as is,&quot; without warranty of any kind. QScout is not liable for missed deadlines, denied applications, or any decision made based on information shown in QScout.</p>
        </div>
        <div className="why-qscout-section">
          <h3>Your account</h3>
          <p>You must provide accurate information and keep your account credentials secure. Each person may hold one account. You must be eligible to attend or be attending post-secondary study to use QScout&apos;s core features.</p>
        </div>
        <div className="why-qscout-section">
          <h3>Acceptable use</h3>
          <p>Do not scrape, automate, or abuse QScout&apos;s services, misuse the chat assistant, or attempt to circumvent its access controls.</p>
        </div>
        <div className="why-qscout-section">
          <h3>Ending your account</h3>
          <p>QScout may suspend or terminate an account that violates these terms. You may stop using QScout and delete your account at any time by contacting qscout@sponch.dev.</p>
        </div>
        <div className="why-qscout-section">
          <h3>Changes to these terms</h3>
          <p>These terms may be updated from time to time; the &quot;Last updated&quot; date above reflects the most recent change. Continuing to use QScout after a change means you accept the updated terms.</p>
        </div>
        <div className="why-qscout-section">
          <h3>Governing law</h3>
          <p>These terms are governed by the laws of Ontario, Canada.</p>
        </div>
        <div className="why-qscout-section">
          <h3>Contact</h3>
          <p>Questions about these terms: qscout@sponch.dev.</p>
        </div>
    </section>
  </main>;
}
