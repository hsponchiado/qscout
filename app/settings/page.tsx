"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Check, LogOut, Save } from "lucide-react";
import { safeNext } from "../lib/post-auth";
import { clearLocalScholarshipData, getSupabaseClient, loadProfile, saveProfile, type StudentProfile } from "../lib/profile";
import Logo from "../components/Logo";
import styles from "./settings.module.css";
import {
  academicStandings,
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
  // ?next= (e.g. from /eligibility's "Edit in Settings"): after saving, offer a link back instead of going home.
  const [next, setNext] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setNext(safeNext(new URLSearchParams(window.location.search).get("next")));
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
      setSaved(true);
      if (!next) router.push("/");
    } catch { setMessage("We couldn’t save your changes. Please try again."); }
    setSaving(false);
  };

  const signOut = async () => {
    const supabase = getSupabaseClient();
    if (supabase) await supabase.auth.signOut();
    clearLocalScholarshipData();
    router.push("/");
  };

  const grainient = <div className="grainient" aria-hidden="true"><i /><i /><i /><i /></div>;

  if (loading) return <main className={styles.page}>{grainient}<div className={styles.loading}><p>Loading your settings…</p></div></main>;
  if (!profile) return <main className={styles.page}>{grainient}<div className={styles.loading}><h1>Profile settings</h1><p>{message}</p><Link className={styles.backLink} href="/"><ArrowLeft size={16} />Back to QScout</Link></div></main>;

  return <main className={styles.page}>
    {grainient}
    <div className={styles.topBar}>
      <Link className={styles.backLink} href="/"><ArrowLeft size={16} />Back to QScout</Link>
      <Link className={styles.mark} href="/" aria-label="QScout home"><Logo /></Link>
    </div>

    <header className={styles.masthead}>
      <h1 className={styles.title}>Shape your scholarship matches</h1>
      <p className={styles.lede}>Update the details QScout uses to prioritize scholarships, bursaries, and awards for you. Your profile and saved scholarships sync to your account; eligibility answers are saved on this device.</p>
    </header>

    <form onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <div className={styles.grid}>
        <section className={`${styles.card} ${styles.cardWide}`}>
          <p className={styles.cardLabel}>Your basics</p>
          <h2 className={styles.cardTitle}>Where you are headed</h2>
          <div className={`${styles.fields} ${styles.fields3}`}>
            <label className={styles.field}>Name<input value={profile.name} onChange={(event) => update("name", event.target.value)} /></label>
            <label className={styles.field}>Program<select value={profile.program} onChange={(event) => update("program", event.target.value)}><option value="">Choose your program</option>{programs.map((program) => <option value={program} key={program}>{program}</option>)}</select></label>
            <label className={styles.field}>Year<select value={profile.year} onChange={(event) => update("year", event.target.value)}><option value="">Choose</option><option value="1">First year</option><option value="2">Second year</option><option value="3">Third year</option><option value="4">Fourth year+</option></select></label>
          </div>
        </section>

        <section className={`${styles.card} ${styles.cardWide}`}>
          <p className={styles.cardLabel}>Eligibility signals</p>
          <h2 className={styles.cardTitle}>Answers that narrow your matches</h2>
          <p className={styles.cardHint}>“I’m not sure” keeps awards in your review list instead of hiding them.</p>
          <div className={`${styles.fields} ${styles.fields4}`}>
            <label className={styles.field}>Study stage<select value={profile.studyStage ?? ""} onChange={(event) => update("studyStage", event.target.value)}><option value="">Choose an answer</option>{studyStages.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
            <label className={styles.field}>Academic standing<select value={profile.academicStanding ?? ""} onChange={(event) => update("academicStanding", event.target.value)}><option value="">Choose an answer</option>{academicStandings.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
            <label className={styles.field}>Financial need<select value={profile.financialNeed ?? ""} onChange={(event) => update("financialNeed", event.target.value)}><option value="">Choose an answer</option>{financialNeedOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
            <label className={styles.field}>Citizenship or residency<select value={profile.residency ?? ""} onChange={(event) => update("residency", event.target.value)}><option value="">Choose an answer</option>{residencyOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
          </div>
        </section>

        <section className={styles.card}>
          <p className={styles.cardLabel}>Optional filters</p>
          <h2 className={styles.cardTitle}>Eligibility groups</h2>
          <p className={styles.cardHint}>Select only what you’re comfortable sharing.</p>
          <div className={`${styles.chips} ph-no-capture`}>{eligibilityGroups.map((group) => <button type="button" className={`${styles.chip}${profile.eligibilityGroups?.includes(group) ? ` ${styles.chipOn}` : ""}`} onClick={() => update("eligibilityGroups", toggle(profile.eligibilityGroups ?? [], group))} key={group}>{profile.eligibilityGroups?.includes(group) && <Check size={14} />}{group}</button>)}</div>
        </section>

        <section className={styles.card}>
          <p className={styles.cardLabel}>Your funding search</p>
          <h2 className={styles.cardTitle}>Scholarship routes</h2>
          <p className={styles.cardHint}>Choose the kinds of funding you want QScout to compare.</p>
          <div className={styles.chips}>{scholarshipTypes.map((type) => <button type="button" className={`${styles.chip}${profile.opportunityTypes.includes(type) ? ` ${styles.chipOn}` : ""}`} onClick={() => update("opportunityTypes", toggle(profile.opportunityTypes, type))} key={type}>{profile.opportunityTypes.includes(type) && <Check size={14} />}{type}</button>)}</div>
          <div className={styles.fields}>
            <label className={styles.field}>Preferred award size<select value={profile.fundingAmount ?? ""} onChange={(event) => update("fundingAmount", event.target.value)}><option value="">Choose an answer</option>{fundingAmounts.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
          </div>
        </section>

        <section className={styles.card}>
          <p className={styles.cardLabel}>Notifications</p>
          <h2 className={styles.cardTitle}>Emails QScout can send you</h2>
          <div className={styles.toggleRow}>
            <div>
              <p className={styles.toggleTitle}>Deadline reminders</p>
              <p className={styles.toggleHint}>A one-time email about 7 days before a saved scholarship’s deadline.</p>
            </div>
            <button type="button" className={`${styles.chip}${profile.deadlineRemindersEnabled ? ` ${styles.chipOn}` : ""}`} aria-pressed={Boolean(profile.deadlineRemindersEnabled)} onClick={() => update("deadlineRemindersEnabled", !profile.deadlineRemindersEnabled)}>{profile.deadlineRemindersEnabled && <Check size={14} />}{profile.deadlineRemindersEnabled ? "On" : "Off"}</button>
          </div>
          <div className={styles.toggleRow}>
            <div>
              <p className={styles.toggleTitle}>Profile nudges</p>
              <p className={styles.toggleHint}>A weekly email when scholarships are close to becoming a match.</p>
            </div>
            <button type="button" className={`${styles.chip}${profile.profileNudgeEmailsEnabled ? ` ${styles.chipOn}` : ""}`} aria-pressed={Boolean(profile.profileNudgeEmailsEnabled)} onClick={() => update("profileNudgeEmailsEnabled", !profile.profileNudgeEmailsEnabled)}>{profile.profileNudgeEmailsEnabled && <Check size={14} />}{profile.profileNudgeEmailsEnabled ? "On" : "Off"}</button>
          </div>
        </section>

        <section className={styles.card}>
          <p className={styles.cardLabel}>Account</p>
          <h2 className={styles.cardTitle}>Session</h2>
          <p className={styles.cardHint}>Signing out clears the scholarship answers saved on this device.</p>
          <button className={styles.signOut} type="button" onClick={() => void signOut()}><LogOut size={15} />Sign out</button>
        </section>
      </div>

      <div className={styles.saveBar}>
        <p className={`${styles.saveMsg}${message.includes("updated") ? ` ${styles.saveMsgOk}` : ""}`} role="status">{message}{saved && next && <> <Link href={next}>Back to eligibility check</Link></>}</p>
        <button className={styles.saveBtn} type="submit" disabled={saving}><Save size={16} />{saving ? "Saving…" : "Save changes"}</button>
      </div>
    </form>
  </main>;
}
