import type { Metadata } from "next";
import Link from "next/link";
import { PreferenceForm } from "./preference-form";
import s from "../style.module.css";
export const metadata: Metadata = {
  title: "MyARI email preferences", robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export default function PreferencePage() {
  return <div className={s.page}><header className={s.header}><Link href="/" className={s.brand}>MyARI</Link></header>
    <main className={s.preference}><div className={s.formCard}><h1 style={{fontSize: "40px"}}>Your email preferences</h1>
      <PreferenceForm /><p className={s.small}>Manage only your MyARI marketing email choices. Need help? Contact <a href="mailto:hello@myari.io">hello@myari.io</a>. <Link href="/privacy">Privacy policy</Link></p>
    </div></main></div>;
}
