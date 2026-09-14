"use client";

import { FormEvent, useState, type CSSProperties } from "react";
import { ArrowLeft, ArrowRight, Check, Sparkles } from "lucide-react";
import type { StudentProfile } from "../lib/profile";
import Logo from "./Logo";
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
import styles from "./Onboarding.module.css";

const toggle = (items: string[], item: string) =>
  items.includes(item) ? items.filter((value) => value !== item) : [...items, item];

function SingleSelectRows({ options, value, onChange }: {
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
}) {
  return <div className={styles.rowList}>
    {options.map((option) => <button type="button" key={option.value} className={`${styles.row} ${value === option.value ? styles.selected : ""}`} onClick={() => onChange(option.value)}>
      <span>{option.label}</span>
      {value === option.value && <Check size={15} />}
    </button>)}
  </div>;
}

const emptyProfile: StudentProfile = {
  name: "",
  university: "Queen's University",
  program: "",
  year: "",
  interests: [],
  skills: [],
  opportunityTypes: [],
  studyStage: "",
  academicStanding: "",
  financialNeed: "",
  residency: "",
  eligibilityGroups: [],
  fundingAmount: "",
  applicationEffort: "",
};

export function Onboarding({ onComplete }: { onComplete: (profile: StudentProfile) => Promise<void> }) {
  const [step, setStep] = useState(1);
  const [direction, setDirection] = useState<1 | -1>(1);
  const stepStyle = { "--step-dir": direction === 1 ? "12px" : "-12px" } as CSSProperties;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<StudentProfile>(emptyProfile);
  const set = <K extends keyof StudentProfile>(field: K, value: StudentProfile[K]) =>
    setProfile((current) => ({ ...current, [field]: value }));

  const valid = step === 1
    ? Boolean(profile.name && profile.program && profile.year)
    : step === 2
      ? Boolean(profile.studyStage && profile.academicStanding && profile.financialNeed && profile.residency)
      : step === 3
        ? true
        : Boolean(profile.opportunityTypes.length && profile.fundingAmount && profile.applicationEffort);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await onComplete(profile);
    } catch (submitError) {
      console.error(submitError);
      setSaving(false);
      setError("We could not save your answers. Please try again in a moment.");
    }
  };

  return <main className={styles.page}>
    <div className="grainient" aria-hidden="true"><i/><i/><i/><i/></div>
    <section className={styles.panel}>
      <div className={styles.topbar}>
        {step > 1
          ? <button type="button" className={styles.back} aria-label="Back" onClick={() => { setDirection(-1); setStep(step - 1); }}><ArrowLeft size={17} /></button>
          : <span className={styles.backSpacer} />}
        <div className={styles.brandMark}><Logo /></div>
        <div className={styles.track} aria-label={`Onboarding step ${step} of 4`}><b style={{ width: `${(step / 4) * 100}%` }} /></div>
        <span className={styles.stepCount}>STEP {step}/4</span>
      </div>
      <form onSubmit={submit}>
        {step === 1 && <div className={styles.step} style={stepStyle}>
          <p className={styles.eyebrow}>YOUR BASICS</p>
          <h1>Tell us where you’re headed.</h1>
          <p className={styles.intro}>We’ll use your program and year to remove scholarships that clearly do not fit.</p>
          <div className={styles.fields}>
            <label>Your name<input autoFocus value={profile.name} onChange={(event) => set("name", event.target.value)} placeholder="e.g. John" /></label>
            <label>Program<select value={profile.program} onChange={(event) => set("program", event.target.value)}><option value="">Choose your program</option>{programs.map((program) => <option value={program} key={program}>{program}</option>)}</select></label>
          </div>
          <p className={styles.label}>Year</p>
          <SingleSelectRows
            options={[{ value: "1", label: "First year" }, { value: "2", label: "Second year" }, { value: "3", label: "Third year" }, { value: "4", label: "Fourth year+" }]}
            value={profile.year}
            onChange={(value) => set("year", value)}
          />
        </div>}

        {step === 2 && <div className={styles.step} style={stepStyle}>
          <p className={styles.eyebrow}>ELIGIBILITY SIGNALS</p>
          <h1>Help us narrow the right awards.</h1>
          <p className={styles.intro}>These answers help QScout hide scholarships that clearly do not apply. “I’m not sure” is always okay.</p>
          <div className={styles.fields}>
            <label>What best describes your study stage?<select value={profile.studyStage} onChange={(event) => set("studyStage", event.target.value)}><option value="">Choose an answer</option>{studyStages.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
            <div className={styles.two}>
              <label>Academic standing<select value={profile.academicStanding} onChange={(event) => set("academicStanding", event.target.value)}><option value="">Choose an answer</option>{academicStandings.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
              <label>Do you expect financial need?<select value={profile.financialNeed} onChange={(event) => set("financialNeed", event.target.value)}><option value="">Choose an answer</option>{financialNeedOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
            </div>
            <label>Citizenship or residency<select value={profile.residency} onChange={(event) => set("residency", event.target.value)}><option value="">Choose an answer</option>{residencyOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
          </div>
        </div>}

        {step === 3 && <div className={styles.step} style={stepStyle}>
          <p className={styles.eyebrow}>OPTIONAL FILTERS</p>
          <h1>Anything else we should consider?</h1>
          <p className={styles.intro}>Select only what you’re comfortable sharing. These answers are optional and help QScout find awards that fit you better.</p>
          <p className={styles.label}>Eligibility groups <em>optional</em></p>
          <div className={`${styles.choices} ph-no-capture`}>{eligibilityGroups.map((group) => <button type="button" className={profile.eligibilityGroups?.includes(group) ? styles.selected : ""} onClick={() => set("eligibilityGroups", toggle(profile.eligibilityGroups ?? [], group))} key={group}>{profile.eligibilityGroups?.includes(group) && <Check size={15} />}{group}</button>)}</div>
          <p className={styles.helper}>Prefer not to say? Leave these unselected. QScout will still find broad scholarship matches.</p>
        </div>}

        {step === 4 && <div className={styles.step} style={stepStyle}>
          <p className={styles.eyebrow}>YOUR FUNDING SEARCH</p>
          <h1>What kind of funding should we find?</h1>
          <p className={styles.intro}>Choose the routes and application styles you want QScout to compare.</p>
          <p className={styles.label}>Funding routes</p>
          <div className={styles.choices}>{scholarshipTypes.map((type) => <button type="button" className={profile.opportunityTypes.includes(type) ? styles.selected : ""} onClick={() => set("opportunityTypes", toggle(profile.opportunityTypes, type))} key={type}>{profile.opportunityTypes.includes(type) && <Check size={15} />}{type}</button>)}</div>
          <div className={styles.fields}>
            <div className={styles.two}>
              <label>Preferred award size<select value={profile.fundingAmount} onChange={(event) => set("fundingAmount", event.target.value)}><option value="">Choose an answer</option>{fundingAmounts.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
              <label>Application effort<select value={profile.applicationEffort} onChange={(event) => set("applicationEffort", event.target.value)}><option value="">Choose an answer</option>{applicationEfforts.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
            </div>
          </div>
        </div>}

        {error && <p className={styles.message}>{error}</p>}
        <div className={styles.actions}>
          {step < 4 ? <button className={styles.next} type="button" disabled={!valid} onClick={() => { setDirection(1); setStep(step + 1); }}>Continue <ArrowRight size={17} /></button> : <button className={styles.next} disabled={!valid || saving} type="submit">{saving ? "Building your matches…" : "Find my scholarships"} <Sparkles size={16} /></button>}
        </div>
      </form>
      <p className={styles.footer}>Your answers stay private and are only used to personalize scholarship matches.</p>
    </section>
  </main>;
}
