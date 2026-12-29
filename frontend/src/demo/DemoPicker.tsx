import { useState } from 'react';
import { ArrowLeft, ArrowUpRight, RotateCcw, Sprout } from 'lucide-react';
import { ThemeSwitch } from '@/components/navigation/ThemeSwitch';
import { AuthScene } from '@/features/auth/AuthScene';
import { demoAccount, judges, enterDemo, exitDemo } from './accounts';

export default function DemoPicker() {
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(false);
  async function reset() {
    try {
      await (await import('./space')).resetDemo();
      setNote('The original demo family is ready.');
      setConfirm(false);
    } catch { setNote('Couldn’t reset this browser’s demo. Try again.'); }
  }
  return <main className="auth-layout">
    <AuthScene room="together"/>
    <section className="auth-panel">
      <header className="auth-tools">
        <ThemeSwitch/>
        <button className="auth-demo" onClick={exitDemo}><ArrowLeft size={16}/>{demoAccount?'Exit demo':'Sign in'}</button>
      </header>
      <div className="auth-content demo-picker">
        <div className="auth-ornament"><Sprout size={18}/> Apnaa demo</div>
        <h1>Meet the Kulkarnis</h1>
        <p className="auth-description">Pick a family member to step inside. No email or password needed.</p>
        <div className="demo-people">
          {judges.map(person=><button key={person.id} type="button"
            aria-label={'Explore as '+person.name} onClick={()=>{
              try { enterDemo(person.id); } catch { setNote('Allow browser storage to start this demo.'); }
            }}>
            <span style={{background:person.color}}>{person.initials}</span>
            <div><strong>{person.name}</strong> · {person.city}<small>{person.hint}</small></div>
            <ArrowUpRight size={19}/>
          </button>)}
        </div>
        <p className="demo-guide">Try asking a question as Aarav, then switch to Aaji in the menu and answer it. Changes stay in this browser. Calls and AI use simulations.</p>
        {confirm ? <div className="demo-reset">
          <p>Clear the demo messages, uploads and edits for all three profiles in this browser?</p>
          <button onClick={()=>setConfirm(false)}>Cancel</button>
          <button onClick={()=>void reset()}>Clear demo data</button>
        </div> : <button className="auth-back" onClick={()=>setConfirm(true)}><RotateCcw size={15}/>Reset demo family</button>}
        {note && <p className="auth-description" role="status">{note}</p>}
      </div>
    </section>
  </main>;
}
