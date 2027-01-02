import React, { useEffect, useState } from 'react';
import { saveBriefDraft } from '@/lib/briefDraft';
import { recordBriefStep } from '@/lib/briefSteps';
import { finishLaterUrl } from '@/lib/finishLater';
import { requestFinishLaterEmail } from '@/lib/finishLaterApi';
import { PUBLISHED_SITE_ORIGIN } from '@/lib/publishedSite';
import { validContactEmail } from '@/lib/quoteFlow';
import { currentBriefSource } from '@/lib/recordAdVisit';
import { commitCustomMeasure } from '@/lib/customSize';
import {
  Upload, X, Image as ImageIcon, Hammer, Mountain, TreePine, Palette, Ruler,
  ArrowRight, AlertCircle, Check, ShieldCheck, Calculator,
} from 'lucide-react';
import {
  type CraftMode, type StoneJob, type TimberAccent, type StoneType, type ProjectScope,
  type SizeBand, type PaletteId, type ComfortBudget, type MantelType, type HearthType,
  type TimberType, type TimberTone, type KitchenLayout, type CountertopType, type ProjectSetting,
  type CeilingHeight, type IndoorStoneStyle, type HearthKind, type FireboxKind, type MantelStyle,
  type Estimate,
  STONE_JOBS, TIMBER_ACCENTS, INDOOR_TIMBER_ACCENTS, SIZE_OPTIONS, PALETTES, OFFERED_CRAFT_MODES,
  KITCHEN_INSERTS_NOTE, stonesForJob, stonesForIndoorStyle, stoneRate, scopeFromBand, ceilingSqft, sqftForSteps, sqftForWall, sqftForBeds, sqftForKitchen, kitchenLayoutLabel,
  comfortBudgetsFor, INDOOR_SCOPE_NOTE, formatClientEstimateRange, ESTIMATE_RANGE_NOTE,
  INDOOR_STONE_STYLES, HEARTH_KINDS, MANTEL_STYLES, FIREBOX_KINDS, CEILING_HEIGHTS,
  MANTEL_OPTIONS, HEARTH_OPTIONS, COUNTERTOP_OPTIONS, TIMBER_OPTIONS,
} from '@/lib/pricing';
import {
  defaultTimberSize, isTimberItem, parseTimberMeasure, timberSizeFromBand, TIMBER_FINISH_NOTE, TIMBER_LIMITS, TIMBER_SIZE_OPTIONS,
  type TimberItemId, type TimberSizeBand, type TimberSizeChoice,
} from '@/lib/timberSizes';
import { HIGHER_COST_NOTE, SPECIAL_MATERIAL_NOTE, NOTES_HELPER, NOTES_LABEL, notesNeedCustomReview } from '@/lib/customReview';
import { VENEER_AREAS, VENEER_PHOTO_NOTE, VENEER_SEPARATE_QUOTE_NOTE, VENEER_WALL_PREP_NOTE } from '@/lib/houseVeneer';
import {
  featureCountLabel, featureLimitState, stoneCapHint, timberCapHint, FEATURE_LIMIT_MESSAGE, RENDER_TIP_EMAIL,
} from '@/lib/featureLimits';

/** No yard-before and concept pair is in the repo. Swap these two files when a real pair exists. */
const EXAMPLE_YARD = '/builders/rockstar-masonry/example-before.webp';
const EXAMPLE_DESIGN = '/builders/rockstar-masonry/example-after.webp';

export interface HomeownerFormProps {
  setting: ProjectSetting;
  setSetting: (setting: ProjectSetting) => void;
  craftMode: Exclude<CraftMode, 'timber'>;
  setCraftMode: (mode: Exclude<CraftMode, 'timber'>) => void;
  projects: ProjectScope[];
  toggleProject: (job: StoneJob) => void;
  updateProject: (job: StoneJob, patch: Partial<ProjectScope>) => void;
  palette: PaletteId;
  setPalette: (palette: PaletteId) => void;
  comfortBudget: ComfortBudget;
  setComfortBudget: (budget: ComfortBudget) => void;
  timberAccents: TimberAccent[];
  toggleAccent: (accent: TimberAccent) => void;
  privacyScreenLf: number;
  setPrivacyScreenLf: (value: number) => void;
  timberStepCount: number;
  setTimberStepCount: (value: number) => void;
  timberSizes: Partial<Record<TimberItemId, TimberSizeChoice>>;
  setTimberSize: (id: TimberItemId, size: TimberSizeChoice) => void;
  mantel: MantelType;
  setMantel: (mantel: MantelType) => void;
  hearth: HearthType;
  setHearth: (hearth: HearthType) => void;
  kitchenLayout: KitchenLayout;
  countertopType: CountertopType;
  setCountertopType: (counter: CountertopType) => void;
  timberType: TimberType;
  setTimberType: (timber: TimberType) => void;
  timberTone: TimberTone;
  setTimberTone: (tone: TimberTone) => void;
  photo: string | null;
  setPhoto: (photo: string | null) => void;
  photoError: string | null;
  photoWarning: string | null;
  fitNote: string | null;
  onKeepSelections: () => void;
  onFitToBudget?: () => void;
  fileInputRef: React.RefObject<HTMLInputElement>;
  handlePhotoSelect: (file: File) => void;
  handleDrop: (event: React.DragEvent) => void;
  notes: string;
  setNotes: (notes: string) => void;
  ceiling: CeilingHeight;
  setCeiling: (height: CeilingHeight) => void;
  stoneStyle: IndoorStoneStyle;
  setStoneStyle: (style: IndoorStoneStyle) => void;
  hearthKind: HearthKind;
  setHearthKind: (kind: HearthKind) => void;
  firebox: FireboxKind;
  setFirebox: (kind: FireboxKind) => void;
  existingFire: boolean;
  setExistingFire: (value: boolean) => void;
  mantelStyle: MantelStyle;
  setMantelStyle: (style: MantelStyle) => void;
  onGenerate: () => void;
  canGenerate: boolean;
  missingForDesign: string | null;
  genError: string | null;
  sharedVisit: boolean;
  estimate: Estimate;
  onWalkthrough: () => void;
}

const STEPS = ['Project', 'Colour', 'Photo', 'Design'];

export const HomeownerForm: React.FC<HomeownerFormProps> = (props) => {
  const {
    setting, setSetting, craftMode, setCraftMode, projects, toggleProject, updateProject, palette, setPalette,
    comfortBudget, setComfortBudget, timberAccents, toggleAccent, timberSizes, setTimberSize, mantel, setMantel, hearth, setHearth, kitchenLayout,
    countertopType, setCountertopType, timberType, setTimberType, timberTone, setTimberTone,
    photo, setPhoto, photoError, photoWarning, fitNote, onKeepSelections, onFitToBudget, fileInputRef, handlePhotoSelect, handleDrop, notes, setNotes, ceiling, setCeiling, stoneStyle, setStoneStyle, hearthKind, setHearthKind,
    firebox, setFirebox, existingFire, setExistingFire, mantelStyle, setMantelStyle,
    onGenerate, canGenerate, missingForDesign, genError, sharedVisit, estimate, onWalkthrough,
  } = props;
  const [showStones, setShowStones] = useState(false);
  const veneerMixed = projects.some((project) => project.job === 'house_veneer') && projects.length > 1;
  const indoor = setting === 'indoor';
  const jobChoices = STONE_JOBS.filter((job) => (job.place ?? 'outdoor') === setting);
  const accentChoices = indoor ? INDOOR_TIMBER_ACCENTS : TIMBER_ACCENTS;
  const budgets = comfortBudgetsFor(setting);
  const featureLimits = featureLimitState(projects.length, craftMode === 'harmony' ? timberAccents.length : 0);
  // Steps light in funnel order: project, colour, photo, then the design.
  const done = [projects.length > 0, projects.length > 0 && Boolean(palette), Boolean(photo), canGenerate];

  useEffect(() => {
    const nodes = document.querySelectorAll<HTMLElement>('[data-brief-step="photo"]');
    if (nodes.length === 0) return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.intersectionRatio < 0.4) continue;
        recordBriefStep('photo');
      }
    }, { threshold: [0.4] });
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, []);

  return (
    <>
      {sharedVisit && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-950/30 px-4 py-3 text-sm text-amber-100">
          Someone shared a Stone &amp; Timber design. Pick your project and design yours.
        </div>
      )}

      <nav aria-label="Design steps" className="px-1">
        <ol className="grid grid-cols-4 gap-2">
          {STEPS.map((label, index) => {
            const ready = done[index];
            return (
              <li key={label} className="flex min-w-0 flex-col items-center gap-1.5 text-center">
                <span className={`flex h-10 w-10 items-center justify-center rounded-full border-2 text-sm font-semibold ${ready ? 'border-amber-400 bg-amber-500/15 text-amber-100' : 'border-white/20 bg-[#1C1F25] text-stone-100'}`}>{index + 1}</span>
                <span className={`h-1.5 w-full rounded-full ${ready ? 'bg-amber-500' : 'bg-white/15'}`} />
                <span className={`text-sm font-semibold leading-tight ${ready ? 'text-amber-100' : 'text-stone-100'}`}>{label}</span>
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="text-center pb-0">
        <h2 className="font-serif text-3xl font-semibold text-stone-50 leading-tight">Pick your project</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-stone-200">Choose the space and size. Your ballpark range updates as you go.</p>
        <p className="mx-auto mt-2 flex w-full max-w-md items-center gap-2 rounded-2xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-left text-sm font-medium leading-snug text-amber-100 sm:w-fit">
          <ShieldCheck size={18} className="shrink-0 text-amber-400" aria-hidden="true" />
          <span className="text-pretty">Our Vancouver Island masons and woodworkers, with over 10 years of experience.</span>
        </p>
        <p data-testid="ready-design-contact" className="mx-auto max-w-md text-center text-[12px] leading-[1.15] text-amber-100/75">
          Already have a design ready? Projects typically start at $5k+ — email{' '}
          <a
            href="mailto:stoneandtimbermarketplace@gmail.com?subject=Stone%20%26%20Timber%20%E2%80%94%20Free%20Site%20Walkthrough"
            className="text-amber-300 underline decoration-amber-400/45 underline-offset-2 hover:text-amber-200 hover:decoration-amber-300"
          >
            stoneandtimbermarketplace@gmail.com
          </a>
          {' '}(or call{' '}
          <a
            href="tel:+17786790781"
            className="whitespace-nowrap text-amber-300 underline decoration-amber-400/45 underline-offset-2 hover:text-amber-200 hover:decoration-amber-300"
          >
            (778) 679-0781
          </a>
          ) to book a free site walkthrough.
        </p>
      </div>

      {genError && (
        <div className="bg-red-950/40 border border-red-600/30 rounded-2xl p-4 flex items-start gap-3">
          <AlertCircle className="text-red-400 shrink-0 mt-0.5" size={20} />
          <div>
            <h4 className="text-sm font-semibold text-red-200">The design could not be prepared</h4>
            <p className="text-xs text-stone-300 mt-1 leading-relaxed">{genError}</p>
          </div>
        </div>
      )}

      <Section title={indoor ? 'Indoor fireplace' : 'Stone projects'} icon={<Mountain size={14} className="text-amber-500" />} aside={<FeatureCounter count={featureCountLabel(featureLimits)} />}>
        <div className="grid grid-cols-2 gap-2">
          {(['outdoor', 'indoor'] as const).map((place) => (
            <button key={place} type="button" onClick={() => setSetting(place)}
              className={`min-h-12 py-2.5 px-3 rounded-2xl border text-left ${setting === place ? 'bg-amber-600/20 border-amber-500 text-amber-300' : 'bg-[#21252D] border-white/5 text-stone-200'}`}>
              <span className="block text-base font-semibold">{place === 'indoor' ? 'Indoor' : 'Outdoor'}</span>
              <span className="block text-sm mt-0.5 leading-snug text-stone-300">{place === 'indoor' ? 'An existing fireplace' : 'The backyard'}</span>
            </button>
          ))}
        </div>
        <p className="text-[11px] text-stone-500 leading-relaxed">{indoor ? 'Choose a reface, a hearth, or both. A timber mantel is a separate accent.' : 'Choose one or more. Each has its own size. Pergolas and gazebos are timber accents.'}</p>
        <div className="grid grid-cols-2 gap-2">
          {jobChoices.map((job) => {
            const active = projects.some((project) => project.job === job.id);
            const blocked = !active && featureLimits.blockStone;
            return (
              <button key={job.id} type="button" onClick={() => toggleProject(job.id)} disabled={blocked}
                className={`min-h-12 py-3 px-3 rounded-2xl border text-base font-medium leading-snug ${active ? 'bg-amber-600/20 border-amber-500 text-amber-300' : 'bg-[#21252D] border-white/5 text-stone-200'} ${blocked ? 'opacity-40 cursor-not-allowed' : ''}`}>
                {job.label}{active && <Check size={16} className="inline ml-1" />}
              </button>
            );
          })}
        </div>
        {projects.map((project) => (
          <ProjectSizeCard key={project.job} project={project} updateProject={updateProject} showStones={showStones} ceiling={ceiling} setCeiling={setCeiling} stoneStyle={stoneStyle} setStoneStyle={setStoneStyle} />
        ))}
        {indoor && projects.some((project) => project.job === 'indoor_fireplace') && (
          <div className="space-y-3">
            <p className="text-base font-semibold text-stone-100">Hearth</p>
            <div className="grid gap-2">
              {HEARTH_KINDS.map((item) => (
                <ChoiceTile key={item.id} plain selected={hearthKind === item.id} title={item.label} detail={item.detail} onClick={() => setHearthKind(item.id)} />
              ))}
            </div>
            <p className="text-base font-semibold text-stone-100">The fire</p>
            <div className="grid grid-cols-2 gap-2">
              {FIREBOX_KINDS.map((item) => (
                <button key={item.id} type="button" onClick={() => setFirebox(item.id)}
                  className={`min-h-12 rounded-2xl border px-3 py-3 text-base font-medium ${firebox === item.id ? 'border-amber-500 text-amber-200 bg-amber-600/15' : 'border-white/10 text-stone-200'}`}>
                  {item.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setExistingFire(true)} className={`min-h-12 rounded-2xl border px-3 py-3 text-base font-medium ${existingFire ? 'border-amber-500 text-amber-200 bg-amber-600/15' : 'border-white/10 text-stone-200'}`}>Existing fireplace</button>
              <button type="button" onClick={() => setExistingFire(false)} className={`min-h-12 rounded-2xl border px-3 py-3 text-base font-medium ${!existingFire ? 'border-amber-500 text-amber-200 bg-amber-600/15' : 'border-white/10 text-stone-200'}`}>New build-out</button>
            </div>
          </div>
        )}
        {projects.length === 0 && <p className="text-[11px] text-amber-300">Choose at least one stone project.</p>}
        {featureLimits.totalReached ? (
          <FeatureLimitNote text={FEATURE_LIMIT_MESSAGE} />
        ) : featureLimits.stoneCapReached && (
          <p className="text-[11px] text-stone-400 leading-relaxed">{stoneCapHint(featureLimits.maxStone)}</p>
        )}
        {indoor && <p className="text-[11px] text-stone-400 leading-relaxed">{INDOOR_SCOPE_NOTE}</p>}
      </Section>

      <Section title="Stone &amp; wood accents" icon={<Hammer size={14} className="text-amber-500" />}>
        <div className="grid grid-cols-2 gap-2">
          {OFFERED_CRAFT_MODES.map((mode) => (
            <button key={mode.id} type="button" onClick={() => setCraftMode(mode.id)}
              className={`min-h-12 py-3 px-3 rounded-2xl border text-left ${craftMode === mode.id ? 'bg-amber-600/20 border-amber-500 text-amber-300' : 'bg-[#21252D] border-white/5 text-stone-200'}`}>
              <span className="block text-base font-semibold">{mode.label}</span>
              <span className="block text-sm mt-1 leading-snug text-stone-300">{mode.blurb}</span>
            </button>
          ))}
        </div>
      </Section>

      {craftMode === 'harmony' && (
        <Section title="Timber accents" icon={<TreePine size={14} className="text-amber-500" />} aside={<FeatureCounter count={featureCountLabel(featureLimits)} />}>
          <p className="text-[11px] text-stone-500 leading-relaxed -mt-1">{indoor ? 'A timber mantel on the fireplace. Stone only leaves the surround without a mantel.' : 'A pergola or gazebo sits on the new stone, not on the bare yard.'}</p>
          <div className="grid grid-cols-2 gap-2">
            {accentChoices.map((accent) => {
              const active = timberAccents.includes(accent.id);
              const blocked = !active && featureLimits.blockTimber;
              return (
                <button key={accent.id} type="button" onClick={() => toggleAccent(accent.id)} disabled={blocked}
                  className={`min-h-12 py-3 px-3 rounded-2xl border text-base font-medium leading-snug ${active ? 'bg-amber-600/20 border-amber-500 text-amber-300' : 'bg-[#21252D] border-white/5 text-stone-200'} ${blocked ? 'opacity-40 cursor-not-allowed' : ''}`}>
                  {accent.label}{active && <Check size={16} className="inline ml-1" />}
                </button>
              );
            })}
          </div>
          {timberAccents.filter(isTimberItem).map((id) => (
            <TimberSizeCard
              key={id}
              id={id}
              size={timberSizes[id] ?? defaultTimberSize(id)}
              onChange={(size) => setTimberSize(id, size)}
            />
          ))}
          <p className="text-[11px] text-stone-400 leading-relaxed">{TIMBER_FINISH_NOTE}</p>
          {indoor && timberAccents.includes('timber_mantel') && (
            <div className="grid grid-cols-1 gap-2">
              {MANTEL_STYLES.map((item) => (
                <button key={item.id} type="button" onClick={() => { setMantelStyle(item.id); setTimberType(item.timber); }}
                  className={`min-h-11 rounded-xl border px-3 py-2 text-left text-[11px] font-medium ${mantelStyle === item.id ? 'border-amber-500 text-amber-300 bg-amber-600/15' : 'border-white/10 text-stone-400'}`}>
                  {item.label}
                </button>
              ))}
            </div>
          )}
          {timberAccents.length > 0 && !indoor && (
            <div className="space-y-2">
              <label className="text-[11px] text-stone-400 uppercase tracking-wider block">Timber</label>
              <select value={timberType} onChange={(e) => setTimberType(e.target.value as TimberType)} className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-2.5 text-sm">
                {TIMBER_OPTIONS.map((opt) => <option key={opt.label}>{opt.label}</option>)}
              </select>
              <select value={timberTone} onChange={(e) => setTimberTone(e.target.value as TimberTone)} className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-2.5 text-sm">
                <option>Natural Cedar</option>
                <option>Deep Espresso Fir</option>
                <option>Weathered Driftwood Grey</option>
                <option>Clear Coat Douglas Fir</option>
              </select>
            </div>
          )}
          {timberAccents.length > 0 && <p className="text-[11px] text-stone-400 leading-relaxed">{SPECIAL_MATERIAL_NOTE}</p>}
          {timberAccents.length === 0 && <p className="text-[11px] text-amber-300">{indoor ? 'Choose a timber mantel, or switch to Stone only.' : 'Choose a timber accent, or switch to Stone only.'}</p>}
          {featureLimits.totalReached && featureLimits.stone < featureLimits.maxStone ? (
            <FeatureLimitNote text={FEATURE_LIMIT_MESSAGE} />
          ) : !featureLimits.totalReached && featureLimits.timberCapReached && (
            <p className="text-[11px] text-stone-400 leading-relaxed">{timberCapHint(featureLimits.maxTimber)}</p>
          )}
        </Section>
      )}

      {projects.some((project) => project.job === 'fireplace') && (
        <Section title="Fireplace details" icon={<Hammer size={14} className="text-amber-500" />}>
          <p className="text-base font-semibold text-stone-100">Mantel</p>
          <div className="grid gap-2">
            {MANTEL_OPTIONS.map((opt) => (
              <ChoiceTile key={opt.label} selected={mantel === opt.label} title={opt.title} detail={opt.detail} image={opt.image} onClick={() => setMantel(opt.label)} />
            ))}
          </div>
          <p className="text-base font-semibold text-stone-100">Hearth</p>
          <div className="grid gap-2">
            {HEARTH_OPTIONS.map((opt) => (
              <ChoiceTile key={opt.label} selected={hearth === opt.label} title={opt.title} detail={opt.detail} image={opt.image} onClick={() => setHearth(opt.label)} />
            ))}
          </div>
        </Section>
      )}
      {projects.some((project) => project.job === 'outdoor_kitchen') && (
        <Section title="Kitchen top" icon={<Hammer size={14} className="text-amber-500" />}>
          <p className="text-base leading-snug text-stone-200">Layout: {kitchenLayoutLabel(projects.find((project) => project.job === 'outdoor_kitchen')?.lengthFt)}. Change the kitchen size above to change the layout.</p>
          <div className="grid gap-2">
            {COUNTERTOP_OPTIONS.map((opt) => (
              <ChoiceTile key={opt.label} selected={countertopType === opt.label} title={opt.title} detail={opt.detail} image={opt.image} onClick={() => setCountertopType(opt.label)} />
            ))}
          </div>
        </Section>
      )}

      <Section title="Colour" icon={<Palette size={14} className="text-amber-500" />}>
        <p className="text-base leading-snug text-stone-200 -mt-1">A colour tone. Every picture is the same flagstone. We match a local stone to it.</p>
        <div className="grid grid-cols-2 gap-2">
          {PALETTES.map((item) => (
            <button key={item.id} type="button" onClick={() => setPalette(item.id)}
              className={`rounded-2xl border overflow-hidden text-left ${palette === item.id ? 'border-amber-500' : 'border-white/10'}`}>
              <img src={item.swatch} alt="" className="h-24 w-full object-cover" />
              <span className="block px-3 pt-2 text-base font-semibold text-stone-100">{item.label}</span>
              <span className="block px-3 pb-3 text-sm text-stone-300 leading-snug">{item.blurb}</span>
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setShowStones((open) => !open)} className="text-[11px] text-amber-300 underline underline-offset-2">
          {showStones ? 'Hide the stone list' : 'Prefer a specific stone?'}
        </button>
        <p className="text-[11px] text-stone-400 leading-relaxed">{SPECIAL_MATERIAL_NOTE}</p>
      </Section>

      <Section title="Comfortable budget" icon={<Ruler size={14} className="text-amber-500" />}>
        <p className="text-[11px] text-stone-500 leading-relaxed -mt-1">This chooses a standard or a premium local stone. The ballpark range updates as you choose.</p>
        <div className="grid grid-cols-2 gap-2">
          {budgets.map((item) => (
            <button key={item.id} type="button" onClick={() => setComfortBudget(item.id)}
              className={`min-h-12 py-3 px-3 rounded-2xl border text-base font-semibold ${comfortBudget === item.id ? 'bg-amber-600/20 border-amber-500 text-amber-300' : 'bg-[#21252D] border-white/5 text-stone-200'}`}>
              {item.label}
            </button>
          ))}
        </div>
      </Section>

      {projects.length > 0 && (
        <div data-testid="ballpark-range" className="bg-[#121316] rounded-3xl p-5 border border-amber-500/25 space-y-3">
          <div className="flex items-center gap-2">
            <Calculator size={18} className="text-amber-400" />
            <span className="text-[10px] bg-amber-500/15 text-amber-200 font-bold uppercase tracking-wider px-2.5 py-1 rounded-full">Ballpark</span>
          </div>
          <h3 className="font-serif text-2xl font-bold text-amber-300">{formatClientEstimateRange(estimate)}</h3>
          <p className="text-xs text-stone-400 leading-relaxed">{ESTIMATE_RANGE_NOTE}</p>
          {projects.some((project) => project.job === 'outdoor_kitchen') && <p className="text-xs text-stone-300 leading-relaxed">{KITCHEN_INSERTS_NOTE}</p>}
          {projects.some((project) => project.job === 'house_veneer') && <p className="text-xs text-amber-200 leading-relaxed">{VENEER_WALL_PREP_NOTE}</p>}
          {setting === 'indoor' && <p className="text-xs text-stone-300 leading-relaxed">{INDOOR_SCOPE_NOTE}</p>}
        </div>
      )}

      <Section title={NOTES_LABEL} icon={<Hammer size={14} className="text-amber-500" />}>
        <p className="text-[11px] text-stone-400 leading-relaxed -mt-1">{NOTES_HELPER}</p>
        {projects.some((project) => project.job === 'house_veneer') && <p className="text-[11px] text-amber-200 leading-relaxed">{VENEER_PHOTO_NOTE}</p>}
        {projects.some((project) => project.job === 'house_veneer') && <p className="text-[11px] text-amber-200 leading-relaxed">{VENEER_WALL_PREP_NOTE}</p>}
        {veneerMixed && <p className="text-[11px] text-amber-200 leading-relaxed">{VENEER_SEPARATE_QUOTE_NOTE}</p>}
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3}
          className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-2.5 text-sm text-stone-100 focus:border-amber-500/50 focus:outline-none resize-y"
          placeholder={veneerMixed ? 'Suggestion: please quote the stone veneer separately from the other work.' : 'Optional'} />
        {(notesNeedCustomReview(notes) || projects.some((project) => project.job === 'house_veneer' && project.band === 'custom')) && <HigherCostNote />}
      </Section>

      {fitNote && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-950/40 p-4 space-y-3">
          <p className="text-sm text-amber-100 leading-relaxed">{fitNote}</p>
          {onFitToBudget && (
            <button type="button" onClick={onFitToBudget} className="w-full min-h-11 rounded-xl bg-amber-600 text-white text-sm font-semibold">
              Fit to my budget
            </button>
          )}
          <button type="button" onClick={onKeepSelections} className="text-sm font-medium text-amber-300 underline underline-offset-2">
            Keep my selections and raise the budget
          </button>
        </div>
      )}

      <Section step="photo" title="Upload your space" icon={<Upload size={14} className="text-amber-500" />}>
        <p className="text-base leading-snug text-stone-200 -mt-1">Add a photo to see your free custom design preview.</p>
        <input ref={fileInputRef} type="file" accept="image/*" className="hidden"
          onChange={(e) => { const file = e.target.files?.[0]; if (file) handlePhotoSelect(file); }} />
        {!photo ? (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <ExampleShot src={EXAMPLE_YARD} label="Before" alt="A homeowner's backyard photo before the design" />
              <ExampleShot src={EXAMPLE_DESIGN} label="Design" alt="The same backyard with a flagstone patio and stone fire pit" />
            </div>
            <div className="flex items-stretch gap-2">
              <button type="button" onClick={() => fileInputRef.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={handleDrop}
                className="flex min-h-[7.25rem] min-w-0 flex-1 flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-white/15 bg-[#1C1F25] px-3 py-3 text-stone-400 transition hover:border-amber-500/40 hover:text-amber-300">
                <Upload size={20} />
                <span className="text-center text-sm font-semibold leading-snug">Tap to upload or drag a photo here</span>
                <span className="text-center text-[10px] text-stone-500">JPG or PNG</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="relative rounded-2xl overflow-hidden border border-white/10">
            <img src={photo} alt="Your space" className="w-full max-h-72 object-contain bg-[#0B0C0E]" />
            <button type="button" onClick={() => setPhoto(null)} aria-label="Remove photo"
              className="absolute top-2 right-2 w-10 h-10 rounded-lg bg-black/70 backdrop-blur-md flex items-center justify-center text-stone-300 hover:text-white transition">
              <X size={16} />
            </button>
            <div className="absolute bottom-2 left-2 bg-black/70 backdrop-blur-md px-2.5 py-1 rounded-lg flex items-center gap-1.5">
              <ImageIcon size={12} className="text-amber-400" />
              <span className="text-[10px] text-stone-200 font-medium">Your uploaded photo</span>
            </div>
          </div>
        )}
        <p className="text-[11px] text-stone-400 leading-relaxed">Any photo of the area works, even one already on your phone.</p>
        {projects.some((project) => project.job === 'house_veneer') && <p className="text-[11px] text-amber-200 leading-relaxed">{VENEER_PHOTO_NOTE}</p>}
        {projects.some((project) => project.job === 'house_veneer') && <p className="text-[11px] text-amber-200 leading-relaxed">{VENEER_WALL_PREP_NOTE}</p>}
        {photoError && <p className="text-xs text-red-300 leading-relaxed">{photoError}</p>}
        {photoWarning && <p className="text-xs text-amber-200 leading-relaxed">{photoWarning}</p>}
        <button type="button" onClick={onGenerate} disabled={!canGenerate}
          className={`w-full min-h-12 py-4 rounded-2xl font-semibold text-sm flex items-center justify-center gap-2 shadow-lg ${canGenerate ? 'bg-amber-600 text-white hover:bg-amber-500 shadow-amber-600/20' : 'bg-[#21252D] text-stone-500 border border-white/5'}`}>
          See my design <ArrowRight size={16} />
        </button>
        {missingForDesign && (
          <p data-testid="design-missing" className="mt-1 text-center text-sm font-medium leading-relaxed text-stone-100">
            {missingForDesign}
          </p>
        )}
        <button type="button" data-testid="walkthrough-request" onClick={onWalkthrough} disabled={projects.length === 0}
          className="w-full min-h-12 py-4 rounded-2xl border border-amber-500/40 bg-amber-950/30 text-amber-100 font-semibold text-sm disabled:opacity-40">
          No photo handy? Request a free site walkthrough
        </button>
        <FinishLater />
        <p data-testid="plan-in-mind-note" className="text-[11px] text-stone-400 leading-relaxed">
          Already have a plan in mind? You don&apos;t need to use the design tool to request work—just call or text{' '}
          <a href="tel:+17786790781" className="text-amber-300 underline underline-offset-2">(778) 679-0781</a>
          {' '}or email{' '}
          <a href={`mailto:${RENDER_TIP_EMAIL}`} className="text-amber-300 underline underline-offset-2">{RENDER_TIP_EMAIL}</a>
          {' '}with your specs and measurements, and our team will get it sorted for you.
        </p>
        <p data-testid="render-tip" className="text-[11px] text-stone-500 leading-relaxed">
          Need help or can&apos;t quite get the design you want? Email{' '}
          <a href={`mailto:${RENDER_TIP_EMAIL}`} className="text-amber-300 underline underline-offset-2">{RENDER_TIP_EMAIL}</a> and we&apos;ll prepare a custom concept for you.
        </p>
      </Section>
    </>
  );
};

const ProjectSizeCard: React.FC<{
  project: ProjectScope;
  updateProject: (job: StoneJob, patch: Partial<ProjectScope>) => void;
  showStones: boolean;
  ceiling?: CeilingHeight;
  setCeiling?: (height: CeilingHeight) => void;
  stoneStyle?: IndoorStoneStyle;
  setStoneStyle?: (style: IndoorStoneStyle) => void;
}> = ({ project, updateProject, showStones, ceiling = '9', setCeiling, stoneStyle = 'stacked', setStoneStyle }) => {
  const options = SIZE_OPTIONS[project.job];
  const indoorFace = project.job === 'indoor_fireplace';
  const chooseBand = (band: SizeBand) => {
    const next = scopeFromBand(project.job, band, project.stone);
    const sqft = indoorFace && band === 'l' ? ceilingSqft(ceiling) : next.sqft;
    updateProject(project.job, { ...next, sqft, stone: project.stone, stoneLocked: project.stoneLocked, veneerArea: project.veneerArea ?? next.veneerArea });
  };
  const styleStones = indoorFace ? stonesForIndoorStyle(stoneStyle) : [];
  return (
    <div className="rounded-2xl border border-white/10 bg-[#1C1F25] p-3 space-y-2">
      <p className="text-xs font-semibold text-stone-200">{STONE_JOBS.find((job) => job.id === project.job)?.label}</p>
      {project.job === 'house_veneer' && (
        <div className="grid grid-cols-1 gap-1.5">
          {VENEER_AREAS.map((area) => (
            <button key={area.id} type="button" onClick={() => updateProject(project.job, { veneerArea: area.id })}
              className={`min-h-11 rounded-xl border px-2 py-2 text-left text-[11px] ${ (project.veneerArea ?? 'wainscot') === area.id ? 'border-amber-500 text-amber-300' : 'border-white/10 text-stone-400'}`}>
              {area.label}
            </button>
          ))}
          <p className="text-[11px] text-amber-200 leading-relaxed">{VENEER_WALL_PREP_NOTE}</p>
        </div>
      )}
      <SizeBandPicker options={options} selected={project.band} onSelect={chooseBand} />
      {project.job === 'outdoor_kitchen' && <p className="text-[11px] text-amber-200 leading-relaxed">{KITCHEN_INSERTS_NOTE}</p>}
      {project.job === 'stone_steps' && <p className="text-[11px] text-stone-400 leading-relaxed">Steps match your flagstone unless you choose concrete.</p>}
      <p className="text-[10px] text-stone-500 leading-relaxed">{options.find((option) => option.band === project.band)?.detail}</p>
      {indoorFace && project.band === 'l' && setCeiling && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {CEILING_HEIGHTS.map((item) => (
            <button key={item.id} type="button" onClick={() => { setCeiling(item.id); updateProject(project.job, { sqft: item.sqft, band: 'l' }); }}
              className={`min-h-11 rounded-xl border px-1 py-2 text-[10px] ${ceiling === item.id ? 'border-amber-500 text-amber-300' : 'border-white/10 text-stone-400'}`}>
              {item.label}
            </button>
          ))}
        </div>
      )}
      {indoorFace && setStoneStyle && (
        <div className="grid gap-2">
          <p className="text-base font-semibold text-stone-100">How the stone is built</p>
          {INDOOR_STONE_STYLES.map((item) => (
            <ChoiceTile key={item.id} selected={stoneStyle === item.id} title={item.label} detail={item.detail} image={item.image} onClick={() => {
              setStoneStyle(item.id);
              const nextStone = stonesForIndoorStyle(item.id)[0];
              if (nextStone) updateProject(project.job, { stone: nextStone, stoneLocked: true });
            }} />
          ))}
        </div>
      )}
      {indoorFace && showStones && styleStones.length > 0 && (
        <div className="grid grid-cols-2 gap-2">
          {styleStones.map((id) => {
            const stone = stoneRate(id);
            return (
              <button key={id} type="button" onClick={() => updateProject(project.job, { stone: id, stoneLocked: true })}
                className={`rounded-xl border overflow-hidden text-left ${project.stone === id ? 'border-amber-500' : 'border-white/10'}`}>
                <img src={stone.thumbnail} alt="" className="h-12 w-full object-cover" />
                <span className="block px-2 py-1 text-[10px] text-stone-200">{id}</span>
              </button>
            );
          })}
        </div>
      )}
      {project.band === 'custom' && (
        <CustomSize project={project} updateProject={updateProject} />
      )}
      {(showStones || project.job === 'house_veneer' || project.job === 'stone_steps') && (
        <div className="grid grid-cols-2 gap-2 pt-1">
          {stonesForJob(project.job).map((stone) => (
            <button key={stone.id} type="button" onClick={() => updateProject(project.job, { stone: stone.id, stoneLocked: true })}
              className={`rounded-xl border overflow-hidden text-left ${project.stone === stone.id ? 'border-amber-500' : 'border-white/10'}`}>
              <img src={stone.thumbnail} alt="" className="h-14 w-full object-cover" />
              <span className="block px-2 py-1 text-[10px] text-stone-200">{stone.id}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

const CustomSize: React.FC<{ project: ProjectScope; updateProject: (job: StoneJob, patch: Partial<ProjectScope>) => void }> = ({ project, updateProject }) => {
  if (project.job === 'stone_steps') {
    return <NumberField label="Number of steps" value={project.stepCount ?? 5} min={1} max={30} onChange={(count) => updateProject(project.job, { stepCount: count, sqft: sqftForSteps(count), band: 'custom' })} />;
  }
  if (project.job === 'retaining_wall') {
    return (
      <div className="grid grid-cols-2 gap-2">
        <NumberField label="Length (ft)" value={project.lengthFt ?? 20} min={4} max={120} onChange={(lengthFt) => updateProject(project.job, { lengthFt, sqft: sqftForWall(lengthFt, project.heightFt ?? 3), band: 'custom' })} />
        <NumberField label="Height (ft)" value={project.heightFt ?? 3} min={1} max={8} onChange={(heightFt) => updateProject(project.job, { heightFt, sqft: sqftForWall(project.lengthFt ?? 20, heightFt), band: 'custom' })} />
      </div>
    );
  }
  if (project.job === 'garden_beds') {
    return <NumberField label="Bed wall (linear ft)" value={project.linearFt ?? 24} min={4} max={200} onChange={(linearFt) => updateProject(project.job, { linearFt, sqft: sqftForBeds(linearFt), band: 'custom' })} />;
  }
  if (project.job === 'outdoor_kitchen') {
    return <NumberField label="Island length (ft)" value={project.lengthFt ?? 8} min={4} max={30} onChange={(lengthFt) => updateProject(project.job, { lengthFt, sqft: sqftForKitchen(lengthFt), band: 'custom' })} />;
  }
  if (project.job === 'indoor_hearth') return null;
  if (project.job === 'house_veneer') {
    return <p className="text-[11px] text-amber-200 leading-relaxed">Custom — discuss with our team. The range uses a medium area until that visit.</p>;
  }
  if (project.job === 'indoor_fireplace') {
    return <NumberField label="Stone face (sq ft)" value={project.sqft} min={30} max={200} onChange={(sqft) => updateProject(project.job, { sqft, band: 'custom' })} />;
  }
  return <NumberField label="Area (sq ft)" value={project.sqft} min={20} max={2000} onChange={(sqft) => updateProject(project.job, { sqft, band: 'custom' })} />;
};

const SizeBandPicker: React.FC<{ options: { band: SizeBand; label: string }[]; selected: SizeBand; onSelect: (band: SizeBand) => void }> = ({ options, selected, onSelect }) => (
  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
    {options.map((option) => (
      <button key={option.band} type="button" onClick={() => onSelect(option.band)}
        className={`min-h-12 rounded-xl border px-2 py-2 text-base font-medium ${selected === option.band ? 'border-amber-500 text-amber-300 bg-amber-600/15' : 'border-white/10 text-stone-200'}`}>
        {option.label}
      </button>
    ))}
  </div>
);

const HigherCostNote: React.FC = () => (
  <p className="rounded-xl border border-[#C5A059] bg-[#C5A059]/10 px-3 py-2 text-[11px] leading-relaxed text-amber-100">{HIGHER_COST_NOTE}</p>
);

const TimberSizeCard: React.FC<{ id: TimberItemId; size: TimberSizeChoice; onChange: (size: TimberSizeChoice) => void }> = ({ id, size, onChange }) => {
  const options = TIMBER_SIZE_OPTIONS[id];
  const limits = TIMBER_LIMITS[id];
  const label = id.split('_').join(' ');
  return (
    <div className="rounded-2xl border border-white/10 bg-[#1C1F25] p-3 space-y-2">
      <p className="text-xs font-semibold text-stone-200 capitalize">{label.split('_').join(' ')}</p>
      <SizeBandPicker
        options={options.map((option) => ({ band: option.band as SizeBand, label: option.label }))}
        selected={size.band as SizeBand}
        onSelect={(band) => onChange(timberSizeFromBand(id, band as TimberSizeBand))}
      />
      <p className="text-[10px] text-stone-500 leading-relaxed">{options.find((option) => option.band === size.band)?.detail}</p>
      {size.band === 'custom' && (
        <TimberCustomFields id={id} size={size} limits={limits} onChange={onChange} />
      )}
    </div>
  );
};

const TimberCustomFields: React.FC<{
  id: TimberItemId;
  size: TimberSizeChoice;
  limits: (typeof TIMBER_LIMITS)[TimberItemId];
  onChange: (size: TimberSizeChoice) => void;
}> = ({ id, size, limits, onChange }) => {
  const apply = (patch: Partial<TimberSizeChoice>) => onChange({ ...size, ...patch, band: 'custom' });
  if (id === 'pergola' || id === 'gazebo') {
    return (
      <div className="grid grid-cols-2 gap-2">
        <TimberMeasure label="Width (ft)" value={size.widthFt ?? 12} min={limits.width?.[0] ?? 6} max={limits.width?.[1] ?? 40} onValid={(widthFt) => apply({ widthFt })} />
        <TimberMeasure label="Length (ft)" value={size.lengthFt ?? 12} min={limits.length?.[0] ?? 6} max={limits.length?.[1] ?? 40} onValid={(lengthFt) => apply({ lengthFt })} />
      </div>
    );
  }
  if (id === 'privacy_screen') {
    return (
      <div className="grid grid-cols-2 gap-2">
        <TimberMeasure label="Length (ft)" value={size.lengthFt ?? 16} min={limits.length?.[0] ?? 4} max={limits.length?.[1] ?? 80} onValid={(lengthFt) => apply({ lengthFt })} />
        <TimberMeasure label="Height (ft)" value={size.heightFt ?? 6} min={limits.height?.[0] ?? 4} max={limits.height?.[1] ?? 8} onValid={(heightFt) => apply({ heightFt })} />
      </div>
    );
  }
  if (id === 'timber_steps') {
    return <TimberMeasure label="Number of steps" value={size.count ?? 5} min={limits.count?.[0] ?? 1} max={limits.count?.[1] ?? 30} onValid={(count) => apply({ count })} />;
  }
  return <TimberMeasure label="Length (ft)" value={size.lengthFt ?? 6} min={limits.length?.[0] ?? 3} max={limits.length?.[1] ?? 20} onValid={(lengthFt) => apply({ lengthFt })} />;
};

const TimberMeasure: React.FC<{ label: string; value: number; min: number; max: number; onValid: (value: number) => void }> = ({ label, value, min, max, onValid }) => {
  const [text, setText] = useState(String(value));
  const [error, setError] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(String(value));
  }, [value, focused]);
  const commit = () => {
    setFocused(false);
    const parsed = parseTimberMeasure(text, min, max, label.replace(/\(.*\)/, '').trim().toLowerCase());
    if (parsed.error || parsed.value == null) {
      setError(parsed.error ?? `Enter a ${label.toLowerCase()}.`);
      return;
    }
    setError(null);
    setText(String(parsed.value));
    if (parsed.value !== value) onValid(parsed.value);
  };
  return (
    <label className="block">
      <span className="text-[11px] text-stone-400 uppercase tracking-wider">{label}</span>
      <input
        type="text"
        inputMode="decimal"
        value={text}
        aria-invalid={error ? true : undefined}
        onFocus={() => setFocused(true)}
        onChange={(event) => {
          setText(event.target.value);
          setError(null);
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
        className={`mt-1.5 w-full bg-[#21252D] border rounded-xl px-3 py-2.5 text-sm ${error ? 'border-red-500' : 'border-white/10'}`}
      />
      {error && <span className="mt-1 block text-[11px] text-red-300">{error}</span>}
    </label>
  );
};

const NumberField: React.FC<{ label: string; value: number; min: number; max: number; onChange: (value: number) => void }> = ({ label, value, min, max, onChange }) => {
  const [text, setText] = useState(String(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(String(value));
  }, [value, focused]);
  const commit = () => {
    const next = commitCustomMeasure(text, min, max);
    setFocused(false);
    if (next == null) {
      setText(String(value));
      return;
    }
    setText(String(next));
    if (next !== value) onChange(next);
  };
  return (
    <label className="block">
      <span className="text-[11px] text-stone-400 uppercase tracking-wider">{label}</span>
      <input
        type="text"
        inputMode="numeric"
        value={text}
        onFocus={() => setFocused(true)}
        onChange={(event) => {
          const next = event.target.value;
          if (next === '' || /^\d+$/.test(next)) setText(next);
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
        className="mt-1.5 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-2.5 text-sm"
      />
    </label>
  );
};

const FinishLater: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const sendEmail = async () => {
    if (!validContactEmail(email)) {
      setNote('Enter a valid email.');
      return;
    }
    setSending(true);
    setNote(null);
    const source = currentBriefSource();
    saveBriefDraft({ name: '', email, summary: 'Asked for a link to finish later.', lastStepKey: 'saved_for_later' });
    recordBriefStep('saved_for_later');
    try {
      await requestFinishLaterEmail({
        email,
        utmSource: source.utm_source,
        utmMedium: source.utm_medium,
        utmCampaign: source.utm_campaign,
      });
      setSent(true);
      setNote("Sent. Open it when you're home.");
    } catch (err) {
      setNote(err instanceof Error ? err.message : "We couldn't send that. Try again.");
    } finally {
      setSending(false);
    }
  };

  const share = async () => {
    if (!navigator.share) return;
    try {
      const source = currentBriefSource();
      await navigator.share({ title: 'Finish your design', url: finishLaterUrl(PUBLISHED_SITE_ORIGIN, source) });
      recordBriefStep('saved_for_later');
    } catch { /* the share sheet was dismissed */ }
  };

  return (
    <div data-testid="finish-later" className="space-y-2">
      {!open && !sent && (
        <button type="button" onClick={() => setOpen(true)}
          className="w-full min-h-12 py-4 rounded-2xl border border-white/15 bg-[#1C1F25] text-stone-100 font-semibold text-sm">
          Not at home? Send me a link to finish later
        </button>
      )}
      {open && !sent && (
        <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); void sendEmail(); }}>
          <label className="block text-sm leading-relaxed text-stone-300">
            Not at home right now? We can send you a link to finish later.
            <input value={email} onChange={(event) => setEmail(event.target.value)} type="email" autoComplete="email" inputMode="email" placeholder="Your email"
              className="mt-1 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-base" />
          </label>
          <button type="submit" disabled={sending} className="w-full min-h-11 rounded-xl border border-white/15 text-sm font-semibold text-stone-100 disabled:opacity-50">
            {sending ? 'Sending…' : 'Email me the link'}
          </button>
          {canShare && (
            <button type="button" onClick={() => void share()} className="w-full min-h-11 rounded-xl border border-white/10 text-sm text-stone-300">
              Send to myself
            </button>
          )}
        </form>
      )}
      {note && <p className="text-sm text-stone-300">{note}</p>}
    </div>
  );
};

const ExampleShot: React.FC<{ src: string; label: string; alt: string }> = ({ src, label, alt }) => (
  <div className="relative aspect-[4/3] overflow-hidden rounded-lg border border-white/10">
    <img src={src} alt={alt} className="h-full w-full object-cover" />
    <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1.5 py-0.5 text-[11px] font-medium leading-none text-stone-100">{label}</span>
  </div>
);

const Section: React.FC<{ title: string; icon: React.ReactNode; children: React.ReactNode; aside?: React.ReactNode; step?: string }> = ({ title, icon, children, aside, step }) => (
  <div data-brief-step={step} className="bg-[#121316] rounded-3xl p-4 sm:p-6 border border-white/10 space-y-3 sm:space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <h3 className="text-lg font-semibold text-stone-100 flex items-center gap-2">{icon}{title}</h3>
      {aside}
    </div>
    {children}
  </div>
);

const FeatureCounter: React.FC<{ count: string }> = ({ count }) => (
  <span aria-live="polite" data-testid="feature-counter" className="shrink-0 rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-1 text-[10px] font-semibold text-amber-300">
    {count}
  </span>
);

const FeatureLimitNote: React.FC<{ text: string }> = ({ text }) => (
  <p data-testid="feature-limit-message" className="rounded-xl border border-amber-500/30 bg-amber-950/30 px-3 py-2 text-[11px] leading-relaxed text-amber-100">{text}</p>
);

const ChoiceTile: React.FC<{ selected: boolean; title: string; detail?: string; image?: string; plain?: boolean; onClick: () => void }> = ({ selected, title, detail, image, plain = false, onClick }) => (
  <button type="button" onClick={onClick}
    className={`flex w-full min-h-12 items-center gap-3 rounded-2xl border p-2 text-left ${selected ? 'border-amber-500 bg-amber-600/15' : 'border-white/10 bg-[#1C1F25]'}`}>
    {!plain && (image ? <img src={image} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover" /> : <span className="h-16 w-16 shrink-0 rounded-xl bg-[#2a2e36]" aria-hidden />)}
    <span className="min-w-0">
      <span className={`block text-base font-semibold leading-snug ${selected ? 'text-amber-100' : 'text-stone-100'}`}>{title}</span>
      {detail && <span className="mt-0.5 block text-sm leading-snug text-stone-300">{detail}</span>}
    </span>
  </button>
);

const Trust: React.FC<{ label: string }> = ({ label }) => (
  <div className="flex min-h-12 items-center justify-center bg-[#121316] border border-white/10 rounded-2xl py-3 px-2 text-center text-sm font-medium leading-snug text-stone-200">{label}</div>
);
