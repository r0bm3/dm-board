import { Link } from "wouter";
import { Panel } from "@/components/Panel";
import { DiceRoller } from "@/components/Dice";
import { TimerList, EventGenerator, CustomEventEditor } from "@/components/Timers";
import { CampaignPicker, SceneBoard, SoundLibrary, AudioUploads, SoundCredits } from "@/components/Sounds";
import { InitiativeTracker } from "@/components/Initiative";
import { CompendiumBrowser } from "@/components/Compendium";
import { Dices, Hourglass, Sparkles, Music, Swords, Library, Upload, BookOpen, ArrowRight } from "lucide-react";

const more = (href: string) => <Link href={href} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground" data-testid={`link-more-${href.slice(1)}`}>Open<ArrowRight className="h-3 w-3" /></Link>;

export function Dashboard() {
  return (
    <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
      <div className="lg:col-span-2 2xl:col-span-3"><CampaignPicker /></div>
      <Panel title="Soundboard" icon={<Music className="h-4 w-4" />} actions={more("/sounds")} className="lg:col-span-2 2xl:col-span-2" testId="widget-sounds"><SceneBoard compact /></Panel>
      <Panel title="Dice" icon={<Dices className="h-4 w-4" />} actions={more("/dice")} testId="widget-dice"><DiceRoller compact /></Panel>
      <Panel title="Random events" icon={<Sparkles className="h-4 w-4" />} actions={more("/timers")} testId="widget-events"><EventGenerator compact /></Panel>
      <Panel title="Timers" icon={<Hourglass className="h-4 w-4" />} actions={more("/timers")} testId="widget-timers"><TimerList compact /></Panel>
      <Panel title="Initiative" icon={<Swords className="h-4 w-4" />} actions={more("/party")} testId="widget-initiative"><InitiativeTracker compact /></Panel>
    </div>
  );
}

export function DicePage() {
  return <div className="mx-auto max-w-4xl"><Panel title="Dice roller" icon={<Dices className="h-4 w-4" />}><DiceRoller /></Panel></div>;
}

export function TimersPage() {
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Panel title="Random event timer" icon={<Sparkles className="h-4 w-4" />}><EventGenerator /></Panel>
      <Panel title="Timers" icon={<Hourglass className="h-4 w-4" />}><TimerList /></Panel>
      <Panel title="Your event tables" icon={<Library className="h-4 w-4" />} className="xl:col-span-2"><CustomEventEditor /></Panel>
    </div>
  );
}

export function SoundsPage() {
  return (
    <div className="flex flex-col gap-4">
      <Panel title="Scenes" icon={<Music className="h-4 w-4" />} actions={<SoundCredits />}><SceneBoard /></Panel>
      <Panel title="Sound library" icon={<Library className="h-4 w-4" />}><SoundLibrary /></Panel>
      <Panel title="Your audio" icon={<Upload className="h-4 w-4" />}><AudioUploads /></Panel>
    </div>
  );
}

export function CompendiumPage() {
  return <Panel title="Compendium" icon={<BookOpen className="h-4 w-4" />}><CompendiumBrowser /></Panel>;
}
