import Image from "next/image";
import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import "./dashboard-business-studio.css";

const tools = [
  { title: "Create a Newsletter", description: "Stay meaningfully connected.", href: "/dashboard/newsletters", icon: "mail", detail: "Choose a newsletter and create a saved draft." },
  { title: "Design a Flyer", description: "Make a lasting impression.", href: "/dashboard/assistant?create=flyer", icon: "palette", detail: "Opens AI Assistant. Authorized AI access required." },
  { title: "Create a Voice Script", description: "Find the right words.", href: "/dashboard/voice-scripts?new=1", icon: "mic", detail: "Open your existing Voice Scripts workspace." },
  { title: "Build a Campaign", description: "Turn connections into opportunities.", href: "/dashboard/campaigns?new=1#campaign-builder", icon: "auto_awesome", detail: "Create a draft; review before activation." },
];

export function DashboardBusinessStudio() {
  return <section className="business-studio" aria-labelledby="business-studio-title">
    <header><p className="studio-eyebrow">A little intention. A meaningful next step.</p><h2 id="business-studio-title">The Business Studio</h2><p>Make today meaningful. Create what&apos;s next.</p></header>
    <div className="studio-next"><h3>Your Next Move</h3><nav aria-label="Your next move"><Link href="/dashboard/contacts?view=pipeline&segment=all">Nurture your relationships <span aria-hidden="true"><Icon name="arrow_outward" /></span></Link><Link href="/dashboard/calendar">Review upcoming appointments <span aria-hidden="true"><Icon name="arrow_outward" /></span></Link><Link href="/dashboard/tasks">Review priorities &amp; follow-ups <span aria-hidden="true"><Icon name="arrow_outward" /></span></Link></nav></div>
    <h3 className="studio-create-title">Create Something Beautiful</h3><div className="studio-tools">{tools.map(tool => <Link key={tool.title} href={tool.href} title={tool.detail} className="studio-tool"><span aria-hidden="true"><Icon name={tool.icon} /></span><span><strong>{tool.title}</strong><small>{tool.description}</small>{tool.title === "Design a Flyer" && <small className="studio-access">AI access required</small>}</span><span aria-hidden="true"><Icon name="arrow_outward" /></span></Link>)}</div>
  </section>;
}

export function DashboardClosingSignature() {
  return <footer className="dashboard-closing-signature" aria-label="The MyARI philosophy"><Image src="/brand/heroes/campaign-library-interior.png" alt="" fill sizes="(max-width: 768px) 100vw, 1200px" className="signature-photograph" /><div className="signature-copy"><p>THE MYARI PHILOSOPHY</p><h2>Elevate your business. <em>Reclaim your time.</em></h2><small>MyARI · Your business. Beautifully in motion.</small></div></footer>;
}
