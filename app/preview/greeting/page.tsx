import { notFound } from "next/navigation";
import { HomeGreeting } from "../../components/home/HomeGreeting";

export default function GreetingPreview() {
  if (process.env.NODE_ENV !== "development") notFound();

  return (
    <main style={{ minHeight: "100vh", display: "grid", alignContent: "center", padding: "clamp(24px, 8vw, 96px)", background: "var(--qc-1)" }}>
      <div style={{ maxWidth: 720, width: "100%", margin: "0 auto" }}>
        <p style={{ margin: "0 0 24px", color: "var(--qc-15)", fontSize: 13 }}>Greeting preview · Source Serif 4 Semibold</p>
        <div style={{ padding: "clamp(24px, 5vw, 48px)", borderRadius: 18, background: "var(--qc-3)", color: "#f2f0ea", "--home-ink": "#f2f0ea", "--home-gold": "#eebd31" } as React.CSSProperties}>
          <HomeGreeting greeting="Good afternoon" name="Luke" />
        </div>
      </div>
    </main>
  );
}
