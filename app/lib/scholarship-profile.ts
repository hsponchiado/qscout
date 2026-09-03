export const programs = [
  "Art History and Art Conservation",
  "Bio Psychology",
  "Biochemistry",
  "Biology",
  "Biotech",
  "Chemistry",
  "Classics and Archaeology",
  "Commerce",
  "Computing",
  "Concurrent Education",
  "Drama and Music",
  "Economics",
  "Employment Relations",
  "Engineering",
  "English Literature and Creative Writing",
  "Environmental Studies",
  "Film and Media",
  "Fine Art",
  "French Studies",
  "Gender Studies",
  "Geography and Planning",
  "Geological Sciences",
  "Global Development Studies",
  "Health Sciences",
  "History",
  "International Studies",
  "Kinesiology and Health Studies",
  "Languages, Literatures, and Cultures",
  "Liberal Studies",
  "Life Sciences",
  "Mathematics and Statistics",
  "Philosophy",
  "Physics, Engineering Physics, and Astronomy",
  "Political Studies",
  "Psychology",
  "Religion",
  "Sociology",
  "Other",
] as const;

export const scholarshipTypes = [
  "Queen's scholarships",
  "Bursaries & need-based aid",
  "Faculty & program awards",
  "External scholarships",
] as const;

export const studyStages = [
  { value: "current-undergrad", label: "Current undergraduate student" },
  { value: "entering-undergrad", label: "Entering first-year undergraduate" },
  { value: "graduate", label: "Graduate student or applicant" },
] as const;

export const academicStandings = [
  { value: "strong", label: "Excellent / competitive" },
  { value: "good", label: "Good" },
  { value: "other", label: "Satisfactory or not sure" },
] as const;

export const financialNeedOptions = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
  { value: "unsure", label: "I'm not sure" },
] as const;

export const residencyOptions = [
  { value: "canadian", label: "Canadian citizen" },
  { value: "permanent-resident", label: "Permanent resident" },
  { value: "international", label: "International student" },
  { value: "protected", label: "Protected person" },
  { value: "unsure", label: "I'm not sure" },
] as const;

export const eligibilityGroups = [
  "Indigenous student",
  "Black or racialized student",
  "First-generation university student",
  "Student with a disability",
  "Varsity athlete",
  "Student with dependants",
  "2SLGBTQ+ student",
] as const;

export const fundingAmounts = [
  { value: "any", label: "Any amount" },
  { value: "under-1000", label: "Under $1,000" },
  { value: "1000-5000", label: "$1,000 to $5,000" },
  { value: "over-5000", label: "More than $5,000" },
] as const;

export const applicationEfforts = [
  { value: "automatic", label: "Automatic consideration only" },
  { value: "short", label: "Short application" },
  { value: "essay", label: "Essay or reference required" },
  { value: "any", label: "Any application" },
] as const;
