"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Check, LogOut, Save, Sparkles } from "lucide-react";
import { clearLocalScholarshipData, getSupabaseClient, loadProfile, saveProfile, type StudentProfile } from "../lib/profile";
import Logo from "../components/Logo";
import {
  academicStandings,
  applicationEfforts,
  eligibilityGroups,
  financialNeedOptions,
  fundingAmounts,
  programs,
  residencyOptions,
  scholarshipTypes,
  studyStages,
} from "../lib/scholarship-profile";

const toggle = (items: string[], item: string) => items.includes(item) ? items.filter((value) => value !== item) : [...items, item];

export default function SettingsPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) { setMessage("Connect Supabase to edit your profile."); setLoading(false); return; }
    client.auth.getUser().then(async ({ data }) => {
      if (!data.user) { setMessage("Sign in to edit your profile."); setLoading(false); return; }
      setUserId(data.user.id);
      const loaded = await loadProfile(data.user.id);
      if (loaded) setProfile(loaded);
      try {
        const stored = window.sessionStorage.getItem("qscout-scholarship-profile");
        if (stored) {
          const parsed = JSON.parse(stored) as Partial<StudentProfile>;
          delete parsed.deadlineRemindersEnabled;
          delete parsed.profileNudgeEmailsEnabled;
          setProfile((current) => current ? { ...current, ...parsed } : current);
        }
      } catch { /* use the account profile */ }
      setLoading(false);
    });
  }, []);

  const update = <K extends keyof StudentProfile>(field: K, value: StudentProfile[K]) => setProfile((current) => current ? { ...current, [field]: value } : current);

  const submit = async () => {
    if (!profile || !userId) return;
    setSaving(true); setMessage("");
    try {
      await saveProfile(profile, userId);
      window.localStorage.setItem("qscout-opportunity-types", JSON.stringify(profile.opportunityTypes));
      window.sessionStorage.setItem("qscout-scholarship-profile", JSON.stringify(profile));
      setMessage("Your scholarship profile has been updated.");
      router.push("/");
    } catch { setMessage("We couldn’t save your changes. Please try again."); }
    setSaving(false);
  };

  const signOut = async () => {
    const supabase = getSupabaseClient();
    if (supabase) await supabase.auth.signOut();
    clearLocalScholarshipData();
    router.push("/");
  };

  if (loading) return <main className="settings-page"><div className="settings-loading"><Sparkles size={24} /><p>Loading your settings…</p></div></main>;
  if (!profile) return <main className="settings-page"><div className="settings-loading"><h1>Profile settings</h1><p>{message}</p><Link className="settings-back" href="/">Back to QScout</Link></div></main>;

  return <main className="settings-page">
    <div className="settings-top"><Link className="settings-back" href="/"><ArrowLeft size={16} />Back to QScout</Link><Link href="/" aria-label="QScout home"><Logo /></Link></div>
    <section className="settings-hero"><p className="eyebrow">YOUR PROFILE • SETTINGS</p><h1>Shape your scholarship matches<span>✦</span></h1><p>Update the details QScout uses to prioritize scholarships, bursaries, and awards for you.</p></section>
    <form className="settings-card" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <section className="settings-section"><div className="settings-section-heading"><div><p className="type">YOUR BASICS</p><h2>Where you are headed</h2></div><Sparkles size={18} /></div><div className="settings-grid"><label>Name<input value={profile.name} onChange={(event) => update("name", event.target.value)} /></label><label>Program<select value={profile.program} onChange={(event) => update("program", event.target.value)}><option value="">Choose your program</option>{programs.map((program) => <option value={program} key={program}>{program}</option>)}</select></label><label>Year<select value={profile.year} onChange={(event) => update("year", event.target.value)}><option value="">Choose</option><option value="1">First year</option><option value="2">Second year</option><option value="3">Third year</option><option value="4">Fourth year+</option></select></label></div></section>

      <section className="settings-section"><div className="settings-section-heading"><div><p className="type">ELIGIBILITY SIGNALS</p><h2>Answers that narrow your matches</h2><p>“I’m not sure” keeps awards in your review list instead of hiding them.</p></div></div><div className="settings-grid settings-grid-two"><label>Study stage<select value={profile.studyStage ?? ""} onChange={(event) => update("studyStage", event.target.value)}><option value="">Choose an answer</option>{studyStages.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label><label>Academic standing<select value={profile.academicStanding ?? ""} onChange={(event) => update("academicStanding", event.target.value)}><option value="">Choose an answer</option>{academicStandings.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label><label>Financial need<select value={profile.financialNeed ?? ""} onChange={(event) => update("financialNeed", event.target.value)}><option value="">Choose an answer</option>{financialNeedOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label><label>Citizenship or residency<select value={profile.residency ?? ""} onChange={(event) => update("residency", event.target.value)}><option value="">Choose an answer</option>{residencyOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label></div></section>

      <section className="settings-section"><div className="settings-section-heading"><div><p className="type">OPTIONAL FILTERS</p><h2>Eligibility groups</h2><p>Select only what you’re comfortable sharing.</p></div></div><div className="settings-chips">{eligibilityGroups.map((group) => <button type="button" className={profile.eligibilityGroups?.includes(group) ? "selected" : ""} onClick={() => update("eligibilityGroups", toggle(profile.eligibilityGroups ?? [], group))} key={group}>{profile.eligibilityGroups?.includes(group) && <Check size={14} />}{group}</button>)}</div></section>

      <section className="settings-section"><div className="settings-section-heading"><div><p className="type">YOUR FUNDING SEARCH</p><h2>Scholarship routes</h2><p>Choose the kinds of funding and application effort you want QScout to compare.</p></div></div><div className="settings-chips">{scholarshipTypes.map((type) => <button type="button" className={profile.opportunityTypes.includes(type) ? "selected" : ""} onClick={() => update("opportunityTypes", toggle(profile.opportunityTypes, type))} key={type}>{profile.opportunityTypes.includes(type) && <Check size={14} />}{type}</button>)}</div><div className="settings-grid settings-grid-two settings-search-preferences"><label>Preferred award size<select value={profile.fundingAmount ?? ""} onChange={(event) => update("fundingAmount", event.target.value)}><option value="">Choose an answer</option>{fundingAmounts.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label><label>Application effort<select value={profile.applicationEffort ?? ""} onChange={(event) => update("applicationEffort", event.target.value)}><option value="">Choose an answer</option>{applicationEfforts.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label></div><label className="settings-exclusions">Anything you don&apos;t want to see?<input value={profile.exclusions.join(", ")} onChange={(event) => update("exclusions", event.target.value.split(",").map((value) => value.trim()).filter(Boolean))} placeholder="e.g. awards requiring a separate reference" /></label></section>

      <section className="settings-section"><div className="settings-section-heading"><div><p className="type">NOTIFICATIONS</p><h2>Deadline reminders</h2><p>A one-time email about 7 days before a saved scholarship&apos;s deadline.</p></div></div><div className="settings-chips"><button type="button" className={profile.deadlineRemindersEnabled ? "selected" : ""} onClick={() => update("deadlineRemindersEnabled", !profile.deadlineRemindersEnabled)}>{profile.deadlineRemindersEnabled && <Check size={14} />}Email me before a saved deadline</button></div></section>
      <section className="settings-section"><div className="settings-section-heading"><div><p className="type">NOTIFICATIONS</p><h2>Profile nudges</h2><p>A weekly email when scholarships are close to becoming a match.</p></div></div><div className="settings-chips"><button type="button" className={profile.profileNudgeEmailsEnabled ? "selected" : ""} onClick={() => update("profileNudgeEmailsEnabled", !profile.profileNudgeEmailsEnabled)}>{profile.profileNudgeEmailsEnabled && <Check size={14} />}Email me weekly quick-win scholarships</button></div></section>

      <section className="settings-section"><div className="settings-section-heading"><div><p className="type">ACCOUNT</p><h2>Session</h2></div></div><button className="settings-signout" type="button" onClick={() => void signOut()}><LogOut size={15} />Sign out</button></section>

      <div className="settings-footer"><p className={message.includes("updated") ? "success" : ""}>{message}</p><button className="settings-save" type="submit" disabled={saving}><Save size={16} />{saving ? "Saving…" : "Save changes"}</button></div>
    </form>
  </main>;
}
