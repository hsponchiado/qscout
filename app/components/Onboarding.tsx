"use client";

import { FormEvent, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Sparkles } from "lucide-react";
import type { StudentProfile } from "../lib/profile";
import styles from "./Onboarding.module.css";

const allInterests = [
  "AI & machine learning", "Software engineering", "Data & analytics", "Cybersecurity & privacy", "Web & app development", "Cloud computing & DevOps", "Robotics & automation",
  "Engineering design", "Mechanical & aerospace engineering", "Civil & infrastructure engineering", "Electrical & computer engineering", "Chemical & process engineering", "Mining & geological engineering", "Materials engineering", "Energy & clean technology",
  "Entrepreneurship & startups", "Business strategy & consulting", "Finance & investing", "Accounting", "Marketing & communications", "Operations & supply chain", "Leadership & management", "Social enterprise",
  "Medicine & clinical care", "Nursing & patient care", "Biomedical & life sciences", "Public & global health", "Mental health & neuroscience", "Health policy", "Healthcare innovation", "Epidemiology & biostatistics",
  "Natural & physical sciences", "Biology & biotechnology", "Chemistry", "Physics & astronomy", "Mathematics & statistics", "Environmental science",
  "Psychology & human behaviour", "Economics", "Politics & international affairs", "Sociology & anthropology", "Geography & urban studies", "History, philosophy & ethics", "Languages, literature & culture", "Indigenous studies & reconciliation", "Equity, diversity & inclusion",
  "Design", "Fine arts & visual arts", "Music & performing arts", "Media, film & journalism", "Creative writing",
  "Teaching & education", "Educational technology", "Curriculum & instructional design", "Child & youth development", "Inclusive & special education", "Educational leadership",
  "Law & legal studies", "Human rights & social justice", "Criminal justice", "Corporate & commercial law", "Technology & privacy law", "Public policy & government",
  "Research", "Graduate studies & fellowships", "Entrepreneurship", "Innovation & interdisciplinary projects", "Environment & sustainability", "Community service & social impact", "Volunteer opportunities", "Internships & co-ops", "Scholarships & funding"
] as const;
const interestsByProgram: Record<string, readonly string[]> = {
  Computing: ["AI & machine learning", "Software engineering", "Data & analytics", "Cybersecurity & privacy", "Web & app development", "Cloud computing & DevOps", "Robotics & automation", "Electrical & computer engineering", "Research", "Innovation & interdisciplinary projects", "Entrepreneurship & startups", "Internships & co-ops", "Scholarships & funding"],
  Commerce: ["Entrepreneurship & startups", "Business strategy & consulting", "Finance & investing", "Accounting", "Marketing & communications", "Operations & supply chain", "Leadership & management", "Social enterprise", "Economics", "Data & analytics", "Innovation & interdisciplinary projects", "Research", "Internships & co-ops", "Scholarships & funding", "Community service & social impact"],
  "Health Sciences": ["Medicine & clinical care", "Nursing & patient care", "Biomedical & life sciences", "Public & global health", "Mental health & neuroscience", "Health policy", "Healthcare innovation", "Epidemiology & biostatistics", "Psychology & human behaviour", "Biology & biotechnology", "Research", "Community service & social impact", "Internships & co-ops", "Scholarships & funding"],
  Engineering: ["Engineering design", "Mechanical & aerospace engineering", "Civil & infrastructure engineering", "Electrical & computer engineering", "Chemical & process engineering", "Mining & geological engineering", "Materials engineering", "Energy & clean technology", "Robotics & automation", "AI & machine learning", "Data & analytics", "Software engineering", "Environment & sustainability", "Research", "Innovation & interdisciplinary projects", "Internships & co-ops", "Scholarships & funding"],
};
const skills = ["Python", "TypeScript", "Data analysis", "Figma", "Writing", "Public Speaking", "Leadership", "Java", "JavaScript", "Web Development"];
const types = ["Research positions", "Scholarships & funding", "Internships", "Hackathons & competitions"];
const toggle = (items: string[], item: string) => items.includes(item) ? items.filter((value) => value !== item) : [...items, item];

export function Onboarding({ onComplete }: { onComplete: (profile: StudentProfile) => Promise<void> }) {
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [profile, setProfile] = useState<StudentProfile>({ name: "", university: "Queen's University", program: "", year: "", interests: [], skills: [], opportunityTypes: [], exclusions: [] });
  const set = <K extends keyof StudentProfile>(field: K, value: StudentProfile[K]) => setProfile((current) => ({ ...current, [field]: value }));
  const availableInterests = profile.program ? interestsByProgram[profile.program] ?? allInterests : allInterests;
  const setProgram = (program: string) => setProfile((current) => ({ ...current, program, interests: current.interests.filter((interest) => (interestsByProgram[program] ?? allInterests).includes(interest)) }));
  const valid = step === 1 ? Boolean(profile.name && profile.program && profile.year) : step === 2 ? profile.interests.length > 0 : profile.opportunityTypes.length > 0;
  const submit = async (event: FormEvent) => { event.preventDefault(); setSaving(true); await onComplete(profile); };

  return <main className={styles.page}>
    <div className="grainient" aria-hidden="true"><i/><i/><i/><i/></div>
    <section className={styles.panel}>
      <div className={styles.brand}><img src="/qscout-logo.png" alt="QScout" /></div>
      <div className={styles.progress}><span className={step >= 1 ? styles.done : ""}/><span className={step >= 2 ? styles.done : ""}/><span className={step >= 3 ? styles.done : ""}/></div>
      <form onSubmit={submit}>
        {step === 1 && <div className={styles.step}><p className={styles.eyebrow}>BUILT FOR QUEEN’S STUDENTS</p><h1>Tell us where you’re headed.</h1><p className={styles.intro}>We’ll use this to find Queen’s opportunities worth your time.</p><div className={styles.fields}><label>Your name<input autoFocus value={profile.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Henrique"/></label><div className={styles.two}><label>Program<select value={profile.program} onChange={(e) => setProgram(e.target.value)}><option value="">Choose your program</option><option value="Computing">Computing</option><option value="Commerce">Commerce</option><option value="Health Sciences">Health Sciences</option><option value="Engineering">Engineering</option></select></label><label>Year<select value={profile.year} onChange={(e) => set("year", e.target.value)}><option value="">Choose</option><option value="1">First year</option><option value="2">Second year</option><option value="3">Third year</option><option value="4">Fourth year+</option></select></label></div></div></div>}
        {step === 2 && <div className={styles.step}><p className={styles.eyebrow}>YOUR DIRECTION</p><h1>What are you curious about?</h1><p className={styles.intro}>Pick areas that make sense for <b>{profile.program}</b>. You can always change these later.</p><div className={styles.choices}>{availableInterests.map((interest) => <button type="button" className={profile.interests.includes(interest) ? styles.selected : ""} onClick={() => set("interests", toggle(profile.interests, interest))} key={interest}>{profile.interests.includes(interest) && <Check size={15}/>} {interest}</button>)}</div><p className={styles.label}>Skills & experience <em>optional</em></p><div className={styles.choices}>{skills.map((skill) => <button type="button" className={profile.skills.includes(skill) ? styles.selected : ""} onClick={() => set("skills", toggle(profile.skills, skill))} key={skill}>{profile.skills.includes(skill) && <Check size={15}/>} {skill}</button>)}</div></div>}
        {step === 3 && <div className={styles.step}><p className={styles.eyebrow}>BUILD YOUR FEED</p><h1>Which opportunities matter most?</h1><p className={styles.intro}>Select everything you want QScout to watch for.</p><div className={styles.choices}>{types.map((type) => <button type="button" className={profile.opportunityTypes.includes(type) ? styles.selected : ""} onClick={() => set("opportunityTypes", toggle(profile.opportunityTypes, type))} key={type}>{profile.opportunityTypes.includes(type) && <Check size={15}/>} {type}</button>)}</div><label className={styles.exclude}>Anything you don’t want to see? <em>optional</em><input value={profile.exclusions.join(", ")} onChange={(e) => set("exclusions", e.target.value.split(",").map((value) => value.trim()).filter(Boolean))} placeholder="e.g. unpaid roles, biology"/></label></div>}
        <div className={styles.actions}>{step > 1 ? <button className={styles.back} type="button" onClick={() => setStep(step - 1)}><ArrowLeft size={17}/> Back</button> : <span/>}{step < 3 ? <button className={styles.next} type="button" disabled={!valid} onClick={() => setStep(step + 1)}>Continue <ArrowRight size={17}/></button> : <button className={styles.next} disabled={!valid || saving} type="submit">{saving ? "Building your feed…" : "See my opportunities"} <Sparkles size={16}/></button>}</div>
      </form>
      <p className={styles.footer}>Your profile stays private and is only used to personalize QScout.</p>
    </section>
  </main>;
}
