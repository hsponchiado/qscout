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

function SingleSelectRows({ options, value, onChange, label }: {
  options: readonly { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  return <div className={styles.rowList} role="group" aria-label={label}>
    {options.map((option) => <button type="button" key={option.value} className={`${styles.row} ${value === option.value ? styles.selected : ""}`} aria-pressed={value === option.value} onClick={() => onChange(option.value)}>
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
      ? Boolean(profile.studyStage && profile.academicStanding)
      : step === 3
        ? Boolean(profile.financialNeed && profile.residency)
        : step === 4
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
    <div className={styles.topbar}>
      {step > 1
        ? <button type="button" className={styles.back} aria-label="Back" onClick={() => { setDirection(-1); setStep(step - 1); }}><ArrowLeft size={17} /></button>
        : <span className={styles.backSpacer} />}
      <div className={styles.brandMark}><Logo /></div>
      <div className={styles.track} role="progressbar" aria-label={`Onboarding step ${step} of 5`} aria-valuenow={step} aria-valuemin={1} aria-valuemax={5}><b style={{ width: `${(step / 5) * 100}%` }} /></div>
      <span className={styles.stepCount}>STEP {step}/5</span>
    </div>
    <div className={styles.content}>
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
            label="Year"
          />
        </div>}

        {step === 2 && <div className={styles.step} style={stepStyle}>
          <p className={styles.eyebrow}>ELIGIBILITY SIGNALS</p>
          <h1>Where do you stand academically?</h1>
          <p className={styles.intro}>Your study stage and standing help QScout separate awards you clearly qualify for from ones that need a closer look.</p>
          <p className={styles.label}>What best describes your study stage?</p>
          <SingleSelectRows options={studyStages} value={profile.studyStage ?? ""} onChange={(value) => set("studyStage", value)} label="What best describes your study stage?" />
          <p className={styles.label}>Academic standing</p>
          <SingleSelectRows options={academicStandings} value={profile.academicStanding ?? ""} onChange={(value) => set("academicStanding", value)} label="Academic standing" />
        </div>}

        {step === 3 && <div className={styles.step} style={stepStyle}>
          <p className={styles.eyebrow}>ELIGIBILITY SIGNALS</p>
          <h1>A couple more signals.</h1>
          <p className={styles.intro}>These stay private and only affect which awards QScout surfaces for you. “I’m not sure” is always okay.</p>
          <p className={styles.label}>Do you expect financial need?</p>
          <SingleSelectRows options={financialNeedOptions} value={profile.financialNeed ?? ""} onChange={(value) => set("financialNeed", value)} label="Do you expect financial need?" />
          <p className={styles.label}>Citizenship or residency</p>
          <SingleSelectRows options={residencyOptions} value={profile.residency ?? ""} onChange={(value) => set("residency", value)} label="Citizenship or residency" />
        </div>}

        {step === 4 && <div className={styles.step} style={stepStyle}>
          <p className={styles.eyebrow}>OPTIONAL FILTERS</p>
          <h1>Anything else we should consider?</h1>
          <p className={styles.intro}>Select only what you’re comfortable sharing. These answers are optional and help QScout find awards that fit you better.</p>
          <p className={styles.label}>Eligibility groups <em>optional</em></p>
          <div className={`${styles.rowList} ph-no-capture`} role="group" aria-label="Eligibility groups optional">{eligibilityGroups.map((group) => <button type="button" key={group} className={`${styles.row} ${profile.eligibilityGroups?.includes(group) ? styles.selected : ""}`} aria-pressed={profile.eligibilityGroups?.includes(group) ?? false} onClick={() => set("eligibilityGroups", toggle(profile.eligibilityGroups ?? [], group))}><span>{group}</span>{profile.eligibilityGroups?.includes(group) && <Check size={15} />}</button>)}</div>
          <p className={styles.helper}>Prefer not to say? Leave these unselected. QScout will still find broad scholarship matches.</p>
        </div>}

        {step === 5 && <div className={styles.step} style={stepStyle}>
          <p className={styles.eyebrow}>YOUR FUNDING SEARCH</p>
          <h1>What kind of funding should we find?</h1>
          <p className={styles.intro}>Choose the routes and application styles you want QScout to compare.</p>
          <p className={styles.label}>Funding routes</p>
          <div className={styles.rowList} role="group" aria-label="Funding routes">{scholarshipTypes.map((type) => <button type="button" key={type} className={`${styles.row} ${profile.opportunityTypes.includes(type) ? styles.selected : ""}`} aria-pressed={profile.opportunityTypes.includes(type)} onClick={() => set("opportunityTypes", toggle(profile.opportunityTypes, type))}><span>{type}</span>{profile.opportunityTypes.includes(type) && <Check size={15} />}</button>)}</div>
          <p className={styles.label}>Preferred award size</p>
          <SingleSelectRows options={fundingAmounts} value={profile.fundingAmount ?? ""} onChange={(value) => set("fundingAmount", value)} label="Preferred award size" />
          <p className={styles.label}>Application effort</p>
          <SingleSelectRows options={applicationEfforts} value={profile.applicationEffort ?? ""} onChange={(value) => set("applicationEffort", value)} label="Application effort" />
        </div>}

        {error && <p className={styles.message}>{error}</p>}
        <div className={styles.actions}>
          {step < 5 ? <button className={styles.next} type="button" disabled={!valid} onClick={() => { setDirection(1); setStep(step + 1); }}>Continue <ArrowRight size={17} /></button> : <button className={styles.next} disabled={!valid || saving} type="submit">{saving ? "Building your matches…" : "Find my scholarships"} <Sparkles size={16} /></button>}
        </div>
      </form>
      <p className={styles.footer}>Your answers stay private and are only used to personalize scholarship matches.</p>
    </div>
  </main>;
}
