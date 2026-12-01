import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  Flame,
  Hammer,
  Upload,
  CheckCircle2,
  MapPin,
  Phone,
  Clock,
  ShieldCheck,
  ChevronRight,
  ArrowRight,
  Sparkles,
  TrendingUp,
  LogOut,
  Calendar,
  X,
  Image as ImageIcon,
  Sliders,
  Rocket,
  Loader2,
  Hammer as HammerIcon,
  Palette,
  AlertCircle,
  Mountain,
  TreePine,
  Sprout,
  Check,
  Calculator,
  Route,
  Layers,
  Fence,
  Armchair,
  Ruler,
} from 'lucide-react';
import {
  type Lead,
  type CraftMode,
  type DesignMode,
  type JobType,
  type StoneJob,
  type TimberAccent,
  type StoneType,
  type KitchenLayout,
  type CountertopType,
  type MantelType,
  type HearthType,
  type TimberType,
  type TimberTone,
  type LeadStatus,
  type Estimate,
  type VerificationResult,
  type MasonBid,
  type CrossCraftAddOn,
  calculateEstimate,
  budgetTierForRange,
  leadBudgetWindow,
  formatRange,
  ESTIMATE_DISCLAIMER,
  calculateClientTotal,
  commissionForQuote,
  STONE_JOBS,
  TIMBER_ACCENTS,
  stonesForJob,
  stoneRate,
  MANTEL_OPTIONS,
  HEARTH_OPTIONS,
  KITCHEN_LAYOUT_OPTIONS,
  COUNTERTOP_OPTIONS,
  TIMBER_OPTIONS,
  OFFERED_CRAFT_MODES,
  defaultSqftFor,
  isTimberAccent,
  projectTypeLabel,
  jobTypeLabel,
  budgetTierLabel,
  craftModeLabel,
  craftModeToBalance,
  craftModeToCraft,
} from '@/lib/pricing';
import { loadLeads, addLead, updateLeadInStorage } from '@/lib/storage';
import { transformRoomImage } from '@/services/geminiImage';
import { BrandLogo, STMonogram } from '@/components/BrandLogo';
import { isContactReady } from '@/lib/validation';
import { isStaffRole, isSupabaseConfigured, supabase } from '@/lib/supabase';
import { submitLeadToServer } from '@/services/submitLead';
import { fetchPartnerLeads, updatePartnerLead } from '@/services/partnerLeads';
import { formatCadFromCents } from '@/lib/commissionMath';

const LOCATION_OPTIONS = [
  'Victoria / Oak Bay',
  'Saanich / Peninsula',
  'Westshore / Langford',
  'Cowichan / Duncan',
  'Nanaimo',
];

const MASON = {
  name: 'Your Island master mason',
  company: 'Stone & Timber',
};

function buildLoaderMessages(designMode: DesignMode, jobLabel: string): string[] {
  return [
    designMode === 'custom' ? 'Reading the layout you described...' : 'Reading the yard in your photo...',
    `Placing the ${jobLabel}...`,
    'Keeping the stonework to the size you asked for...',
    'Leaving the rest of the yard as it is...',
    'Preparing your design concept...',
  ];
}

function jobIcon(job: JobType): React.ReactNode {
  switch (job) {
    case 'fireplace':
    case 'firepit':
    case 'outdoor_kitchen':
      return <Flame size={16} />;
    case 'patio':
      return <Mountain size={16} />;
    case 'pathway':
      return <Route size={16} />;
    case 'retaining_wall':
      return <Hammer size={16} />;
    case 'stone_steps':
    case 'timber_steps':
      return <Layers size={16} />;
    case 'garden_beds':
      return <Sprout size={16} />;
    case 'pergola':
    case 'gazebo':
      return <TreePine size={16} />;
    case 'privacy_screen':
      return <Fence size={16} />;
    case 'timber_bench':
      return <Armchair size={16} />;
    default:
      return <Hammer size={16} />;
  }
}

type HomeownerStep = 'form' | 'generating' | 'concept' | 'submitted';

export const StoneAndTimberApp: React.FC = () => {
  const [activePortal, setActivePortal] = useState<'homeowner' | 'mason'>('homeowner');
  const [designMode, setDesignMode] = useState<DesignMode>('auto');
  const [craftMode, setCraftMode] = useState<Exclude<CraftMode, 'timber'>>('stone');
  const [primaryJob, setPrimaryJob] = useState<StoneJob>('patio');
  const [timberAccents, setTimberAccents] = useState<TimberAccent[]>([]);
  const [projectSqft, setProjectSqft] = useState(250);
  const [privacyScreenLf, setPrivacyScreenLf] = useState(16);
  const [timberStepCount, setTimberStepCount] = useState(4);

  const [stone, setStone] = useState<StoneType>('BC Basalt');
  const [kitchenLayout, setKitchenLayout] = useState<KitchenLayout>('8ft Straight Stone Island with Built-in Grill');
  const [countertopType, setCountertopType] = useState<CountertopType>('Flamed Black Granite');
  const [mantel, setMantel] = useState<MantelType>('Live-Edge Western Red Cedar');
  const [hearth, setHearth] = useState<HearthType>('Flamed Black Basalt Slab');
  const [timberType, setTimberType] = useState<TimberType>('Live-Edge Western Red Cedar');
  const [timberTone, setTimberTone] = useState<TimberTone>('Natural Cedar');

  const [location, setLocation] = useState('Victoria / Oak Bay');
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [imageAspectRatio, setImageAspectRatio] = useState<number | null>(null);
  const [notes, setNotes] = useState('');

  const [step, setStep] = useState<HomeownerStep>('form');
  const [loaderMsgIndex, setLoaderMsgIndex] = useState(0);
  const [loaderMessages, setLoaderMessages] = useState<string[]>([]);
  const [sliderPos, setSliderPos] = useState(50);
  const [submittedLead, setSubmittedLead] = useState<Lead | null>(null);
  const [transformedImage, setTransformedImage] = useState<string | null>(null);
  const [genError, setGenError] = useState<string | null>(null);
  const [verification, setVerification] = useState<VerificationResult | null>(null);

  const [leads, setLeads] = useState<Lead[]>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitBusy, setSubmitBusy] = useState(false);
  const [isStaff, setIsStaff] = useState(false);
  const [staffEmail, setStaffEmail] = useState<string | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [magicLinkEmail, setMagicLinkEmail] = useState('');
  const [magicLinkMessage, setMagicLinkMessage] = useState<string | null>(null);
  const [path, setPath] = useState(() => (typeof window !== 'undefined' ? window.location.pathname : '/'));

  const fileInputRef = useRef<HTMLInputElement>(null);
  const loaderTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const selectedJobs: JobType[] = craftMode === 'harmony' ? [primaryJob, ...timberAccents] : [primaryJob];
  const crossCraftAddOn: CrossCraftAddOn = timberAccents.includes('pergola') ? 'timber_pergola' : 'none';

  const estimate = useMemo(() => calculateEstimate({
    craft: 'stone',
    projectType: primaryJob,
    selectedJobs,
    stone,
    pavingType: stone,
    kitchenLayout,
    countertopType,
    mantel,
    hearth,
    timberType,
    budget: 'tier2',
    crossCraftAddOn,
    projectSqft,
    timberAccents: craftMode === 'harmony' ? timberAccents : [],
    privacyScreenLf,
    timberStepCount,
  }), [primaryJob, selectedJobs, stone, kitchenLayout, countertopType, mantel, hearth, timberType, crossCraftAddOn, projectSqft, timberAccents, craftMode, privacyScreenLf, timberStepCount]);

  useEffect(() => { void loadLeads().then(setLeads); }, []);

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    if (!supabase) {
      setAuthChecking(false);
      return;
    }
    const client = supabase;
    const sync = async () => {
      const { data } = await client.auth.getSession();
      const role = data.session?.user.app_metadata?.role;
      setIsStaff(isStaffRole(role));
      setStaffEmail(data.session?.user.email ?? null);
      setAuthChecking(false);
    };
    void sync();
    const { data } = client.auth.onAuthStateChange(() => { void sync(); });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (submittedLead) {
      const updated = leads.find((lead) => lead.id === submittedLead.id);
      if (updated && updated.status !== submittedLead.status) setSubmittedLead(updated);
    }
  }, [leads, submittedLead]);

  useEffect(() => () => { if (loaderTimerRef.current) clearInterval(loaderTimerRef.current); }, []);

  const handlePhotoSelect = (file: File) => {
    if (!file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      setPhoto(dataUrl);
      const img = new Image();
      img.onload = () => setImageAspectRatio(img.naturalWidth / img.naturalHeight);
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) handlePhotoSelect(file);
  };

  const chooseJob = (job: StoneJob) => {
    setPrimaryJob(job);
    setProjectSqft(defaultSqftFor(job));
    if (!stonesForJob(job).some((option) => option.id === stone)) setStone('BC Basalt');
  };

  const toggleAccent = (accent: TimberAccent) => {
    setTimberAccents((prev) => prev.includes(accent) ? prev.filter((item) => item !== accent) : [...prev, accent]);
  };

  const handleGenerate = async () => {
    if (!photo) return;
    setStep('generating');
    setLoaderMsgIndex(0);
    setSliderPos(50);
    setGenError(null);
    setTransformedImage(null);
    setVerification(null);
    const messages = buildLoaderMessages(designMode, projectTypeLabel(primaryJob).toLowerCase());
    setLoaderMessages(messages);
    loaderTimerRef.current = setInterval(() => setLoaderMsgIndex((prev) => prev + 1), 2500);

    try {
      const result = await transformRoomImage({
        originalImageBase64: photo,
        designMode,
        craftMode,
        craftBalance: craftModeToBalance(craftMode),
        craft: 'stone',
        projectType: primaryJob,
        selectedJobs,
        projectSqft: estimate.sqft,
        timberAccents: craftMode === 'harmony' ? timberAccents : [],
        privacyScreenLf,
        timberStepCount,
        estimateLow: estimate.low,
        estimateHigh: estimate.high,
        stoneType: stone,
        pavingType: stone,
        kitchenLayout,
        countertopType,
        mantelType: mantel,
        hearthType: hearth,
        timberType,
        colorPalette: 'Coastal Charcoal / Basalt',
        stoneProfile: stone,
        timberTone,
        budgetTier: budgetTierForRange(estimate.high),
        crossCraftAddOn,
        notes,
      });
      if (loaderTimerRef.current) clearInterval(loaderTimerRef.current);
      setTransformedImage(result.transformedImageBase64);
      setVerification(result.verification);
      setStep('concept');
    } catch (err) {
      if (loaderTimerRef.current) clearInterval(loaderTimerRef.current);
      setGenError(err instanceof Error ? err.message : 'The design could not be prepared.');
      setStep('form');
    }
  };

  const handleSubmit = async () => {
    if (!isContactReady(clientName, clientEmail)) {
      setSubmitError('Please enter your name and a valid email so we can reach you.');
      return;
    }
    if (!photo) {
      setSubmitError('A photo of your space is required as the reference for this brief.');
      return;
    }
    const newLead: Lead = {
      id: `ST-${Date.now().toString().slice(-6)}`,
      clientName: clientName.trim(),
      email: clientEmail.trim(),
      phone,
      location,
      designMode,
      craftMode,
      craftBalance: craftModeToBalance(craftMode),
      craft: craftModeToCraft(craftMode),
      projectType: primaryJob,
      selectedJobs,
      projectSqft: estimate.sqft,
      timberAccents: craftMode === 'harmony' ? timberAccents : [],
      privacyScreenLf,
      timberStepCount,
      stoneStyle: stone,
      pavingType: stone,
      kitchenLayout,
      countertopType,
      mantelType: mantel,
      hearthType: hearth,
      timberType,
      colorProfile: 'Coastal Charcoal / Basalt',
      stoneProfile: stone,
      timberTone,
      budget: budgetTierForRange(estimate.high),
      crossCraftAddOn,
      photo,
      transformedImageBase64: transformedImage ?? '',
      estimate,
      verification: verification ?? undefined,
      notes,
      status: 'pending_mason',
      submittedAt: Date.now(),
    };
    setSubmitBusy(true);
    setSubmitError(null);
    try {
      const result = await submitLeadToServer({
        lead: newLead,
        clientEmail: clientEmail.trim(),
        estimateLowCents: estimate.low * 100,
        estimateHighCents: estimate.high * 100,
        beforeImageBase64: photo,
        conceptImageBase64: transformedImage ?? '',
      });
      const saved: Lead = { ...newLead, id: result.id, serverId: result.id, accessToken: result.accessToken };
      const updated = await addLead(saved);
      setLeads(updated);
      setSubmittedLead(saved);
      setStep('submitted');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not send your brief. Please try again.');
    } finally {
      setSubmitBusy(false);
    }
  };

  const resetForm = () => {
    setStep('form');
    setSubmittedLead(null);
    setPhoto(null);
    setImageAspectRatio(null);
    setTransformedImage(null);
    setGenError(null);
    setVerification(null);
    setClientName('');
    setClientEmail('');
    setPhone('');
    setSubmitError(null);
    setDesignMode('auto');
    setCraftMode('stone');
    setPrimaryJob('patio');
    setTimberAccents([]);
    setProjectSqft(250);
    setPrivacyScreenLf(16);
    setTimberStepCount(4);
    setStone('BC Basalt');
    setKitchenLayout('8ft Straight Stone Island with Built-in Grill');
    setCountertopType('Flamed Black Granite');
    setMantel('Live-Edge Western Red Cedar');
    setHearth('Flamed Black Basalt Slab');
    setTimberType('Live-Edge Western Red Cedar');
    setTimberTone('Natural Cedar');
    setLocation('Victoria / Oak Bay');
    setNotes('');
  };

  const handleMasonClaim = async (leadId: string, bid: MasonBid) => {
    const lead = leads.find((item) => item.id === leadId);
    if (!lead) return;
    const claimingMason = { name: MASON.name, company: MASON.company };
    const updatedLead: Lead = { ...lead, status: 'approved_by_mason' as LeadStatus, claimingMason, masonBid: bid };
    if (lead.serverId || (lead.id && lead.id.length > 20)) {
      try {
        await updatePartnerLead(lead.serverId ?? lead.id, 'approved_by_mason', { masonBid: bid, claimingMason });
      } catch (err) {
        console.error(err);
      }
    }
    const updated = await updateLeadInStorage(updatedLead);
    setLeads(updated);
  };

  const refreshPartnerLeads = useCallback(async () => {
    if (!isStaff) {
      void loadLeads().then(setLeads);
      return;
    }
    try {
      const remote = await fetchPartnerLeads();
      setLeads(remote);
    } catch {
      void loadLeads().then(setLeads);
    }
  }, [isStaff]);

  const sendMagicLink = async () => {
    if (!supabase) {
      setMagicLinkMessage('Supabase is not configured yet.');
      return;
    }
    setMagicLinkMessage(null);
    const { error } = await supabase.auth.signInWithOtp({
      email: magicLinkEmail.trim(),
      options: { emailRedirectTo: `${window.location.origin}/trades` },
    });
    setMagicLinkMessage(error ? error.message : 'Check your email for a sign-in link.');
  };

  const signOutStaff = async () => {
    await supabase?.auth.signOut();
    setActivePortal('homeowner');
    if (window.location.pathname === '/trades') {
      window.history.pushState({}, '', '/');
      setPath('/');
    }
  };

  const handleClientAccept = async () => {
    if (!submittedLead) return;
    const updatedLead: Lead = { ...submittedLead, status: 'accepted_by_client' as LeadStatus };
    setLeads(await updateLeadInStorage(updatedLead));
    setSubmittedLead(updatedLead);
  };

  const refreshLeads = useCallback(() => { void refreshPartnerLeads(); }, [refreshPartnerLeads]);

  useEffect(() => {
    if (isStaff) void refreshPartnerLeads();
  }, [isStaff, refreshPartnerLeads]);

  const jobInfo = STONE_JOBS.find((job) => job.id === primaryJob) ?? STONE_JOBS[0];

  return (
    <div className="min-h-screen bg-[#0B0C0E] text-stone-100 font-sans pb-16">
      <header className="sticky top-0 z-50 bg-[#121316]/95 backdrop-blur-md border-b border-white/10 px-4 py-3 flex items-center justify-between">
        <BrandLogo compact />
        {isStaff && (
          <div className="flex items-center gap-2">
            <div className="flex bg-[#20242B] p-0.5 rounded-full border border-white/10">
              <button onClick={() => { setActivePortal('homeowner'); if (path === '/trades') { window.history.pushState({}, '', '/'); setPath('/'); } }}
                className={`px-3 py-1 rounded-full text-xs font-medium transition ${activePortal === 'homeowner' && path !== '/trades' ? 'bg-amber-600 text-white' : 'text-stone-400 hover:text-white'}`}>
                Homeowner
              </button>
              <button onClick={() => { setActivePortal('mason'); refreshLeads(); if (path !== '/trades') { window.history.pushState({}, '', '/trades'); setPath('/trades'); } }}
                className={`px-3 py-1 rounded-full text-xs font-medium transition ${activePortal === 'mason' || path === '/trades' ? 'bg-stone-700 text-amber-300' : 'text-stone-400 hover:text-white'}`}>
                Trades Portal
              </button>
            </div>
            <button onClick={() => void signOutStaff()} className="text-stone-500 hover:text-white" aria-label="Sign out"><LogOut size={14} /></button>
          </div>
        )}
      </header>

      {path === '/trades' && !isStaff && (
        <main className="max-w-xl mx-auto px-4 pt-10 space-y-5">
          <div className="bg-[#121316] rounded-3xl p-6 border border-white/10 space-y-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-amber-300">Trades sign-in</p>
            <h2 className="font-serif text-2xl font-bold text-stone-100">Master mason desk</h2>
            <p className="text-sm text-stone-400 leading-relaxed">Sign in with a magic link. Access is limited to authorized partners.</p>
            {!isSupabaseConfigured && <p className="text-xs text-amber-300">Supabase is not configured in this environment yet.</p>}
            <label className="block">
              <span className="text-[11px] text-stone-400 uppercase tracking-wider">Email</span>
              <input value={magicLinkEmail} onChange={(e) => setMagicLinkEmail(e.target.value)} type="email" autoComplete="email"
                className="mt-1.5 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-2.5 text-sm text-stone-100 focus:border-amber-500/50 focus:outline-none" placeholder="you@company.com" />
            </label>
            <button onClick={() => void sendMagicLink()} disabled={!isSupabaseConfigured}
              className="w-full py-3 rounded-2xl bg-amber-600 text-white font-semibold text-sm hover:bg-amber-500 transition disabled:opacity-40">Email me a sign-in link</button>
            {magicLinkMessage && <p className="text-xs text-stone-300">{magicLinkMessage}</p>}
            {authChecking && <p className="text-[11px] text-stone-500">Checking session…</p>}
          </div>
        </main>
      )}

      {activePortal === 'homeowner' && path !== '/trades' && (
        <main className="max-w-xl mx-auto px-4 pt-6 space-y-5">
          {step === 'form' && (
            <HomeownerForm
              designMode={designMode}
              setDesignMode={setDesignMode}
              craftMode={craftMode}
              setCraftMode={(mode) => { setCraftMode(mode); if (mode === 'stone') setTimberAccents([]); }}
              primaryJob={primaryJob}
              chooseJob={chooseJob}
              jobInfo={jobInfo}
              timberAccents={timberAccents}
              toggleAccent={toggleAccent}
              projectSqft={projectSqft}
              setProjectSqft={setProjectSqft}
              privacyScreenLf={privacyScreenLf}
              setPrivacyScreenLf={setPrivacyScreenLf}
              timberStepCount={timberStepCount}
              setTimberStepCount={setTimberStepCount}
              stone={stone}
              setStone={setStone}
              kitchenLayout={kitchenLayout}
              setKitchenLayout={setKitchenLayout}
              countertopType={countertopType}
              setCountertopType={setCountertopType}
              mantel={mantel}
              setMantel={setMantel}
              hearth={hearth}
              setHearth={setHearth}
              timberType={timberType}
              setTimberType={setTimberType}
              timberTone={timberTone}
              setTimberTone={setTimberTone}
              location={location}
              setLocation={setLocation}
              clientName={clientName}
              setClientName={setClientName}
              clientEmail={clientEmail}
              setClientEmail={setClientEmail}
              phone={phone}
              setPhone={setPhone}
              photo={photo}
              setPhoto={setPhoto}
              fileInputRef={fileInputRef}
              handlePhotoSelect={handlePhotoSelect}
              handleDrop={handleDrop}
              notes={notes}
              setNotes={setNotes}
              estimate={estimate}
              onGenerate={handleGenerate}
              genError={genError}
            />
          )}
          {step === 'generating' && <GeneratingLoader messageIndex={loaderMsgIndex} messages={loaderMessages} />}
          {step === 'concept' && (
            <ConceptReveal
              photo={photo}
              transformedImage={transformedImage}
              imageAspectRatio={imageAspectRatio}
              sliderPos={sliderPos}
              setSliderPos={setSliderPos}
              designMode={designMode}
              craftMode={craftMode}
              primaryJob={primaryJob}
              timberAccents={timberAccents}
              stone={stone}
              estimate={estimate}
              onSubmit={handleSubmit}
              canSubmit={isContactReady(clientName, clientEmail)}
              submitBusy={submitBusy}
              submitError={submitError}
              clientName={clientName}
              setClientName={setClientName}
              clientEmail={clientEmail}
              setClientEmail={setClientEmail}
            />
          )}
          {step === 'submitted' && submittedLead && (
            <SubmittedStatusCard lead={submittedLead} onAccept={handleClientAccept} onNewProject={resetForm} />
          )}
        </main>
      )}

      {(activePortal === 'mason' || (isStaff && path === '/trades')) && (
        <main className="max-w-xl mx-auto px-4 pt-6 space-y-5">
          <div className="bg-gradient-to-br from-[#1C1F25] to-[#121316] rounded-3xl p-5 border border-white/10 flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-amber-600/20 border border-amber-500/40 flex items-center justify-center shrink-0">
              <HammerIcon size={26} className="text-amber-400" />
            </div>
            <div className="flex-1">
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-amber-300">Trades Verification Desk</p>
              <h2 className="mt-1 font-serif text-lg font-bold text-stone-100">{MASON.name}</h2>
              <p className="text-xs text-stone-400">{MASON.company}</p>
              {staffEmail && <p className="text-[11px] text-stone-500 mt-1">{staffEmail}</p>}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <StatCard icon={<TrendingUp size={16} />} value={leads.filter((l) => l.status === 'pending_mason').length.toString()} label="New Leads" accent="amber" />
            <StatCard icon={<CheckCircle2 size={16} />} value={leads.filter((l) => l.status === 'approved_by_mason').length.toString()} label="Awaiting Client" accent="emerald" />
            <StatCard icon={<Calendar size={16} />} value={leads.filter((l) => l.status === 'accepted_by_client').length.toString()} label="Booked" accent="stone" />
          </div>
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <h3 className="font-serif text-lg font-bold text-stone-100">Incoming Trades Leads</h3>
              <span className="whitespace-nowrap rounded-full border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-300">{leads.length} Active Leads</span>
            </div>
            <button onClick={refreshLeads} className="shrink-0 text-[10px] bg-white/5 border border-white/10 text-stone-400 px-2.5 py-1 rounded-full hover:text-white transition">Refresh</button>
          </div>
          {leads.length === 0 ? (
            <div className="bg-[#121316] rounded-3xl border border-white/10 p-10 flex flex-col items-center text-center gap-3">
              <div className="w-14 h-14 rounded-2xl bg-stone-800/50 border border-white/5 flex items-center justify-center"><HammerIcon size={24} className="text-stone-500" /></div>
              <h4 className="text-sm font-semibold text-stone-300">No pending leads in your service radius</h4>
              <p className="text-xs text-stone-500 leading-relaxed max-w-xs">New homeowner submissions will appear here live.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {leads.map((lead) => (<MasonLeadCard key={lead.id} lead={lead} onClaim={handleMasonClaim} />))}
            </div>
          )}
        </main>
      )}
    </div>
  );
};

interface HomeownerFormProps {
  designMode: DesignMode;
  setDesignMode: (mode: DesignMode) => void;
  craftMode: Exclude<CraftMode, 'timber'>;
  setCraftMode: (mode: Exclude<CraftMode, 'timber'>) => void;
  primaryJob: StoneJob;
  chooseJob: (job: StoneJob) => void;
  jobInfo: (typeof STONE_JOBS)[number];
  timberAccents: TimberAccent[];
  toggleAccent: (accent: TimberAccent) => void;
  projectSqft: number;
  setProjectSqft: (value: number) => void;
  privacyScreenLf: number;
  setPrivacyScreenLf: (value: number) => void;
  timberStepCount: number;
  setTimberStepCount: (value: number) => void;
  stone: StoneType;
  setStone: (stone: StoneType) => void;
  kitchenLayout: KitchenLayout;
  setKitchenLayout: (layout: KitchenLayout) => void;
  countertopType: CountertopType;
  setCountertopType: (counter: CountertopType) => void;
  mantel: MantelType;
  setMantel: (mantel: MantelType) => void;
  hearth: HearthType;
  setHearth: (hearth: HearthType) => void;
  timberType: TimberType;
  setTimberType: (timber: TimberType) => void;
  timberTone: TimberTone;
  setTimberTone: (tone: TimberTone) => void;
  location: string;
  setLocation: (location: string) => void;
  clientName: string;
  setClientName: (name: string) => void;
  clientEmail: string;
  setClientEmail: (email: string) => void;
  phone: string;
  setPhone: (phone: string) => void;
  photo: string | null;
  setPhoto: (photo: string | null) => void;
  fileInputRef: React.RefObject<HTMLInputElement>;
  handlePhotoSelect: (file: File) => void;
  handleDrop: (event: React.DragEvent) => void;
  notes: string;
  setNotes: (notes: string) => void;
  estimate: Estimate;
  onGenerate: () => void;
  genError: string | null;
}

const HomeownerForm: React.FC<HomeownerFormProps> = (props) => {
  const {
    designMode, setDesignMode, craftMode, setCraftMode, primaryJob, chooseJob, jobInfo,
    timberAccents, toggleAccent, projectSqft, setProjectSqft, privacyScreenLf, setPrivacyScreenLf,
    timberStepCount, setTimberStepCount, stone, setStone, kitchenLayout, setKitchenLayout,
    countertopType, setCountertopType, mantel, setMantel, hearth, setHearth, timberType, setTimberType,
    timberTone, setTimberTone, location, setLocation, clientName, setClientName, clientEmail, setClientEmail,
    phone, setPhone, photo, setPhoto, fileInputRef, handlePhotoSelect, handleDrop, notes, setNotes,
    estimate, onGenerate, genError,
  } = props;

  const isCustom = designMode === 'custom';
  const stoneChoices = stonesForJob(primaryJob);
  const notesReady = !isCustom || notes.trim().length >= 12;
  const accentsReady = craftMode !== 'harmony' || timberAccents.length > 0;
  const canGenerate = photo !== null && notesReady && accentsReady && projectSqft >= 20 && isContactReady(clientName, clientEmail);
  const selectedStone = stoneRate(stone);

  return (
    <>
      <div className="flex justify-end">
        <div className="flex bg-[#20242B] p-0.5 rounded-full border border-white/10">
          <button type="button" onClick={() => setDesignMode('auto')}
            className={`px-3 py-1 rounded-full text-[10px] font-medium transition ${!isCustom ? 'bg-amber-600 text-white' : 'text-stone-400 hover:text-white'}`}>
            Design for me
          </button>
          <button type="button" onClick={() => setDesignMode('custom')}
            className={`px-3 py-1 rounded-full text-[10px] font-medium transition ${isCustom ? 'bg-stone-600 text-white' : 'text-stone-400 hover:text-white'}`}>
            Design myself
          </button>
        </div>
      </div>

      <div className="text-center pb-1">
        <h2 className="font-serif text-xl font-bold text-stone-100 leading-tight">Design your backyard</h2>
        <p className="text-xs text-stone-400 mt-1 leading-relaxed">
          {isCustom
            ? 'Upload your space, describe the layout you want, and pick the materials. The concept follows your notes.'
            : 'Upload your space and choose the stone work. We will propose a practical layout that fits the size.'}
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

      <Section title="Upload your space" icon={<Upload size={14} className="text-amber-500" />}>
        <input ref={fileInputRef} type="file" accept="image/*" className="hidden"
          onChange={(e) => { const file = e.target.files?.[0]; if (file) handlePhotoSelect(file); }} />
        {!photo ? (
          <button onClick={() => fileInputRef.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={handleDrop}
            className="w-full border-2 border-dashed border-white/15 rounded-2xl py-10 flex flex-col items-center gap-2.5 text-stone-400 hover:border-amber-500/40 hover:text-amber-300 transition bg-[#1C1F25]">
            <Upload size={26} />
            <span className="text-sm font-medium">Tap to upload or drag a photo here</span>
            <span className="text-[10px] text-stone-500">JPG or PNG · Show the fence, doors, and anything that gives the yard scale</span>
          </button>
        ) : (
          <div className="relative rounded-2xl overflow-hidden border border-white/10">
            <img src={photo} alt="Your space" className="w-full max-h-72 object-contain bg-[#0B0C0E]" />
            <button onClick={() => setPhoto(null)}
              className="absolute top-2 right-2 w-8 h-8 rounded-lg bg-black/70 backdrop-blur-md flex items-center justify-center text-stone-300 hover:text-white transition">
              <X size={16} />
            </button>
            <div className="absolute bottom-2 left-2 bg-black/70 backdrop-blur-md px-2.5 py-1 rounded-lg flex items-center gap-1.5">
              <ImageIcon size={12} className="text-amber-400" />
              <span className="text-[10px] text-stone-200 font-medium">Your uploaded photo</span>
            </div>
          </div>
        )}
      </Section>

      <Section title="Craft mix" icon={<Hammer size={14} className="text-amber-500" />}>
        <div className="grid grid-cols-2 gap-2">
          {OFFERED_CRAFT_MODES.map((mode) => (
            <button key={mode.id} type="button" onClick={() => setCraftMode(mode.id)}
              className={`py-3 px-3 rounded-2xl border text-left ${craftMode === mode.id ? 'bg-amber-600/20 border-amber-500 text-amber-300' : 'bg-[#21252D] border-white/5 text-stone-400'}`}>
              <span className="block text-xs font-semibold">{mode.label}</span>
              <span className="block text-[10px] mt-1 leading-relaxed opacity-80">{mode.blurb}</span>
            </button>
          ))}
        </div>
      </Section>

      <Section title="Stone project" icon={<Mountain size={14} className="text-amber-500" />}>
        <p className="text-[11px] text-stone-500 leading-relaxed -mt-1">One stone project. Pergolas, gazebos, and screens are timber accents, not the main job.</p>
        <div className="flex flex-wrap gap-2">
          {STONE_JOBS.map((job) => {
            const active = primaryJob === job.id;
            return (
              <button key={job.id} type="button" onClick={() => chooseJob(job.id)}
                className={`py-2.5 px-3 rounded-2xl border transition flex items-center gap-1.5 text-xs font-medium ${active ? 'bg-amber-600/20 border-amber-500 text-amber-300' : 'bg-[#21252D] border-white/5 text-stone-400 hover:text-white'}`}>
                {jobIcon(job.id)}
                <span>{job.label}</span>
                {active && <Check size={12} className="text-amber-400" />}
              </button>
            );
          })}
        </div>
      </Section>

      {craftMode === 'harmony' && (
        <Section title="Timber accents" icon={<TreePine size={14} className="text-amber-500" />}>
          <p className="text-[11px] text-stone-500 leading-relaxed -mt-1">Choose one or more. They are drawn with the stone, sized as accents, not as a second full project.</p>
          <div className="flex flex-wrap gap-2">
            {TIMBER_ACCENTS.map((accent) => {
              const active = timberAccents.includes(accent.id);
              return (
                <button key={accent.id} type="button" onClick={() => toggleAccent(accent.id)}
                  className={`py-2.5 px-3 rounded-2xl border transition flex items-center gap-1.5 text-xs font-medium ${active ? 'bg-amber-600/20 border-amber-500 text-amber-300' : 'bg-[#21252D] border-white/5 text-stone-400 hover:text-white'}`}>
                  {jobIcon(accent.id)}
                  <span>{accent.label}</span>
                  {active && <Check size={12} className="text-amber-400" />}
                </button>
              );
            })}
          </div>
          {timberAccents.includes('privacy_screen') && (
            <label className="block">
              <span className="text-[11px] text-stone-400 uppercase tracking-wider">Screen length (ft)</span>
              <input type="number" min={4} max={80} value={privacyScreenLf}
                onChange={(e) => setPrivacyScreenLf(Math.max(4, Math.round(Number(e.target.value) || 0)))}
                className="mt-1.5 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-2.5 text-sm" />
            </label>
          )}
          {timberAccents.includes('timber_steps') && (
            <label className="block">
              <span className="text-[11px] text-stone-400 uppercase tracking-wider">Number of timber steps</span>
              <input type="number" min={1} max={20} value={timberStepCount}
                onChange={(e) => setTimberStepCount(Math.max(1, Math.round(Number(e.target.value) || 0)))}
                className="mt-1.5 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-2.5 text-sm" />
            </label>
          )}
          {timberAccents.length === 0 && <p className="text-[11px] text-amber-300">Choose at least one timber accent, or switch to Stone only.</p>}
        </Section>
      )}

      <Section title="Project size" icon={<Ruler size={14} className="text-amber-500" />}>
        <label className="block">
          <span className="text-[11px] text-stone-400 uppercase tracking-wider">{jobInfo.sizeLabel} (sq ft)</span>
          <input type="number" min={20} max={2000} value={projectSqft}
            onChange={(e) => {
              const next = Math.round(Number(e.target.value));
              if (Number.isFinite(next)) setProjectSqft(Math.min(2000, Math.max(0, next)));
            }}
            onBlur={() => setProjectSqft(Math.min(2000, Math.max(20, projectSqft || jobInfo.defaultSqft)))}
            className="mt-1.5 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-2.5 text-sm" />
        </label>
        <p className="text-[11px] text-stone-500 leading-relaxed">{jobInfo.sizeHint}</p>
      </Section>

      <Section title="Stone" icon={<Palette size={14} className="text-amber-500" />}>
        <p className="text-[11px] text-stone-500 leading-relaxed -mt-1">Stones used on Victoria and Vancouver jobs. Haddington Island andesite is a specialty order.</p>
        <div className="grid grid-cols-2 gap-2">
          {stoneChoices.map((option) => (
            <button key={option.id} type="button" onClick={() => setStone(option.id)}
              className={`rounded-xl border overflow-hidden text-left ${stone === option.id ? 'border-amber-500' : 'border-white/10'}`}>
              <img src={option.thumbnail} alt="" className="h-16 w-full object-cover" />
              <span className="block px-2 py-1.5 text-[11px] text-stone-200">{option.id}</span>
            </button>
          ))}
        </div>
        <p className="text-[11px] text-stone-500 leading-relaxed">{selectedStone.note}</p>
        {primaryJob === 'fireplace' && (
          <div className="space-y-2">
            <label className="text-[11px] text-stone-400 uppercase tracking-wider block">Mantel and hearth</label>
            <select value={mantel} onChange={(e) => setMantel(e.target.value as MantelType)} className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-2.5 text-sm">
              {MANTEL_OPTIONS.map((opt) => <option key={opt.label}>{opt.label}</option>)}
            </select>
            <select value={hearth} onChange={(e) => setHearth(e.target.value as HearthType)} className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-2.5 text-sm">
              {HEARTH_OPTIONS.map((opt) => <option key={opt.label}>{opt.label}</option>)}
            </select>
          </div>
        )}
        {primaryJob === 'outdoor_kitchen' && (
          <div className="space-y-2">
            <label className="text-[11px] text-stone-400 uppercase tracking-wider block">Kitchen</label>
            <select value={kitchenLayout} onChange={(e) => setKitchenLayout(e.target.value as KitchenLayout)} className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-2.5 text-sm">
              {KITCHEN_LAYOUT_OPTIONS.map((opt) => <option key={opt.label}>{opt.label}</option>)}
            </select>
            <select value={countertopType} onChange={(e) => setCountertopType(e.target.value as CountertopType)} className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-2.5 text-sm">
              {COUNTERTOP_OPTIONS.map((opt) => <option key={opt.label}>{opt.label}</option>)}
            </select>
          </div>
        )}
        {craftMode === 'harmony' && timberAccents.length > 0 && (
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
      </Section>

      <Section title={isCustom ? 'Your layout' : 'Notes for the designer'} icon={<Hammer size={14} className="text-amber-500" />}>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-2.5 text-sm text-stone-100 focus:border-amber-500/50 focus:outline-none transition resize-y"
          rows={4}
          placeholder={isCustom
            ? 'Describe the layout. Example: only a 250 sq ft patio along the fence, chairs moved to the concrete, no stone on the rest of the yard.'
            : 'Optional. Example: keep the patio along the fence and leave the chairs where they are.'}
        />
        {isCustom && <p className="text-[11px] text-stone-500">Required. The concept follows this description.</p>}
      </Section>

      <Section title="Location and contact" icon={<MapPin size={14} className="text-amber-500" />}>
        <div className="space-y-3">
          <div>
            <label className="text-[11px] text-stone-400 uppercase tracking-wider">Service area</label>
            <div className="mt-1.5 relative">
              <MapPin size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-500 pointer-events-none" />
              <select value={location} onChange={(e) => setLocation(e.target.value)}
                className="w-full bg-[#21252D] border border-white/10 rounded-xl pl-9 pr-3 py-2.5 text-sm text-stone-100 focus:border-amber-500/50 focus:outline-none transition appearance-none cursor-pointer">
                {LOCATION_OPTIONS.map((loc) => (<option key={loc} value={loc} className="bg-[#21252D]">{loc}</option>))}
              </select>
              <ChevronRight size={14} className="absolute right-3 top-1/2 -translate-y-1/2 rotate-90 text-stone-500 pointer-events-none" />
            </div>
          </div>
          <div>
            <label className="text-[11px] text-stone-400 uppercase tracking-wider">Name</label>
            <input value={clientName} onChange={(e) => setClientName(e.target.value)} required
              className="mt-1.5 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-2.5 text-sm text-stone-100 focus:border-amber-500/50 focus:outline-none transition" placeholder="Your full name" />
          </div>
          <div>
            <label className="text-[11px] text-stone-400 uppercase tracking-wider">Email</label>
            <input value={clientEmail} onChange={(e) => setClientEmail(e.target.value)} type="email" autoComplete="email" required
              className="mt-1.5 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-2.5 text-sm text-stone-100 focus:border-amber-500/50 focus:outline-none transition" placeholder="you@email.com" />
          </div>
          <div>
            <label className="text-[11px] text-stone-400 uppercase tracking-wider">Phone (optional until deposit)</label>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel"
              className="mt-1.5 w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-2.5 text-sm text-stone-100 focus:border-amber-500/50 focus:outline-none transition" placeholder="Optional" />
          </div>
        </div>
      </Section>

      <Section title="Estimate" icon={<Calculator size={14} className="text-amber-500" />}>
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-stone-500">Installed range</p>
            <p className="font-serif text-2xl font-bold text-amber-300">{formatRange(estimate.low, estimate.high)}</p>
          </div>
          {estimate.high >= 50000 && <span className="text-[10px] bg-amber-500/15 text-amber-200 px-2 py-1 rounded-full">$50k+ · custom</span>}
        </div>
        <div className="space-y-1.5">
          {estimate.lineItems.map((item) => (
            <div key={item.label} className="flex justify-between gap-3 text-[11px]">
              <span className="text-stone-400">{item.label}</span>
              <span className="text-stone-200 whitespace-nowrap">{formatRange(item.low ?? item.amount, item.high ?? item.amount)}</span>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-stone-500 leading-relaxed">{ESTIMATE_DISCLAIMER}</p>
      </Section>

      <button onClick={onGenerate} disabled={!canGenerate}
        className={`w-full py-4 rounded-2xl font-semibold text-sm flex items-center justify-center gap-2 transition ${canGenerate ? 'bg-amber-600 text-white hover:bg-amber-500 shadow-lg shadow-amber-600/20' : 'bg-[#21252D] text-stone-500 cursor-not-allowed border border-white/5'}`}>
        Create my design <ArrowRight size={16} />
      </button>
      {!canGenerate && (
        <p className="text-center text-[11px] text-stone-500 -mt-3">
          {isCustom && !notesReady
            ? 'Describe your layout, then add a photo, a project, and your name and email.'
            : 'Upload a photo, choose the project, and enter your name and email to continue.'}
        </p>
      )}

      <div className="grid grid-cols-3 gap-2 pt-1">
        <TrustBadge icon={<MapPin size={16} />} label="Victoria & Vancouver" />
        <TrustBadge icon={<ShieldCheck size={16} />} label="Your brief, reviewed by a mason" />
        <TrustBadge icon={<ImageIcon size={16} />} label="Your space photo kept as reference" />
      </div>
    </>
  );
};

const GeneratingLoader: React.FC<{ messageIndex: number; messages: string[] }> = ({ messageIndex, messages }) => {
  const msg = messages[Math.min(messageIndex, messages.length - 1)] ?? 'Preparing your design...';
  return (
    <div className="fixed inset-0 z-[60] flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#0B0C0E]/98 px-6 text-center backdrop-blur-xl">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(217,119,6,0.08),transparent_38%)]" />
      <div className="relative z-10 flex flex-col items-center">
        <div className="relative mb-8 flex h-20 w-20 items-center justify-center rounded-full border-2 border-amber-500/40 bg-black/60 shadow-[0_0_25px_rgba(217,119,6,0.2)] [perspective:900px]">
          <div className="brand-spinner flex h-14 w-14 items-center justify-center">
            <STMonogram className="h-14 w-14" />
          </div>
        </div>
        <BrandLogo centered />
        <p className="brand-loading-copy mt-7 font-serif text-lg text-stone-200">Preparing your design</p>
        <p className="mt-2 max-w-xs text-xs leading-relaxed text-[#A0A5B1]">{msg}</p>
        <div className="mt-8 h-1.5 w-56 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-gradient-to-r from-amber-600 to-amber-400 transition-all duration-1000" style={{ width: `${Math.min((messageIndex + 1) / messages.length * 100, 95)}%` }} />
        </div>
        <p className="mt-4 text-[10px] uppercase tracking-[0.22em] text-stone-600">Stone &amp; Timber</p>
      </div>
    </div>
  );
};

interface ConceptRevealProps {
  photo: string | null;
  transformedImage: string | null;
  imageAspectRatio: number | null;
  sliderPos: number;
  setSliderPos: (n: number) => void;
  designMode: DesignMode;
  craftMode: CraftMode;
  primaryJob: StoneJob;
  timberAccents: TimberAccent[];
  stone: StoneType;
  estimate: Estimate;
  onSubmit: () => void;
  canSubmit: boolean;
  submitBusy: boolean;
  submitError: string | null;
  clientName: string;
  setClientName: (name: string) => void;
  clientEmail: string;
  setClientEmail: (email: string) => void;
}

const ConceptReveal: React.FC<ConceptRevealProps> = ({
  photo, transformedImage, imageAspectRatio, sliderPos, setSliderPos,
  designMode, craftMode, primaryJob, timberAccents, stone, estimate, onSubmit,
  canSubmit, submitBusy, submitError, clientName, setClientName, clientEmail, setClientEmail,
}) => {
  const chips = [
    craftModeLabel(craftMode),
    projectTypeLabel(primaryJob),
    `${estimate.sqft} sq ft`,
    stone,
    ...timberAccents.map((accent) => jobTypeLabel(accent)),
    designMode === 'custom' ? 'Your layout' : 'Designer layout',
  ];

  return (
    <>
      <div className="flex items-center gap-2 text-center justify-center pt-2">
        <CheckCircle2 size={18} className="text-emerald-400" />
        <h2 className="font-serif text-xl font-bold text-stone-100">Your design concept</h2>
      </div>
      <p className="text-center text-xs text-stone-400 -mt-2">Drag the slider to compare it with your photo</p>

      <div className="bg-[#121316] rounded-3xl p-4 border border-white/10 shadow-xl space-y-3">
        <div>
          <h3 className="text-sm font-semibold text-stone-200 flex items-center gap-1.5"><Sparkles size={16} className="text-amber-500" /> Before / after</h3>
          <p className="text-[11px] text-stone-400">Drag the center handle to compare</p>
        </div>
        <BeforeAfterSlider originalPhoto={photo ?? ''} transformedImage={transformedImage ?? ''} sliderPos={sliderPos} setSliderPos={setSliderPos} aspectRatio={imageAspectRatio} />
      </div>

      <div className="bg-[#121316] rounded-2xl p-4 border border-white/10 space-y-2">
        <h4 className="text-[11px] text-stone-400 uppercase tracking-wider">Design spec</h4>
        <div className="flex flex-wrap gap-1.5">
          {chips.map((chip) => (<Chip key={chip} label={chip} />))}
        </div>
      </div>

      <div className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-3">
        <div className="flex items-center gap-2">
          <Calculator size={18} className="text-amber-400" />
          <span className="text-[10px] bg-amber-500/15 text-amber-200 font-bold uppercase tracking-wider px-2.5 py-1 rounded-full">Estimate</span>
        </div>
        <h3 className="font-serif text-2xl font-bold text-amber-300">{formatRange(estimate.low, estimate.high)}</h3>
        <p className="text-xs text-stone-400 leading-relaxed">
          Sized to {estimate.sqft} sq ft of {projectTypeLabel(primaryJob).toLowerCase()}
          {timberAccents.length > 0 ? ` with ${timberAccents.map((accent) => jobTypeLabel(accent).toLowerCase()).join(', ')}` : ''}.
          {' '}{ESTIMATE_DISCLAIMER}
        </p>
      </div>

      <div className="bg-[#121316] rounded-2xl p-4 border border-white/10 space-y-3">
        <h4 className="text-[11px] text-stone-400 uppercase tracking-wider">Confirm your contact</h4>
        <input value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Your full name"
          className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-2.5 text-sm text-stone-100 focus:border-amber-500/50 focus:outline-none" />
        <input value={clientEmail} onChange={(e) => setClientEmail(e.target.value)} type="email" placeholder="you@email.com"
          className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-2.5 text-sm text-stone-100 focus:border-amber-500/50 focus:outline-none" />
        <p className="text-[11px] text-stone-500">A phone number is optional until a deposit is paid. Your uploaded photo of the space is kept as the reference for this brief.</p>
      </div>

      <div className="bg-gradient-to-br from-amber-950/30 to-[#121316] rounded-3xl p-5 border border-amber-500/20 space-y-3">
        <div className="flex items-start gap-3">
          <Rocket size={20} className="text-amber-400 shrink-0 mt-0.5" />
          <div>
            <h4 className="text-sm font-semibold text-amber-200">Request a verified trades bid</h4>
            <p className="text-[11px] text-stone-400 mt-1 leading-relaxed">We will send your concept, the photo of your space, and your brief to our master mason for review.</p>
          </div>
        </div>
        {submitError && (
          <div className="bg-red-950/40 border border-red-600/30 rounded-xl p-3">
            <p className="text-xs text-red-200">{submitError}</p>
          </div>
        )}
        <button onClick={onSubmit} disabled={!canSubmit || submitBusy}
          className={`w-full py-4 rounded-2xl font-semibold text-sm flex items-center justify-center gap-2 transition shadow-lg shadow-amber-600/20 ${canSubmit && !submitBusy ? 'bg-amber-600 text-white hover:bg-amber-500' : 'bg-[#21252D] text-stone-500 cursor-not-allowed border border-white/5'}`}>
          {submitBusy ? <Loader2 size={18} className="animate-spin" /> : <Rocket size={18} />}
          {submitBusy ? 'Sending your brief…' : submitError ? 'Try again' : 'Request a verified trades bid'}
          {!submitBusy && <ArrowRight size={16} />}
        </button>
        {!canSubmit && <p className="text-center text-[11px] text-stone-500">Enter your name and a valid email to send this brief.</p>}
      </div>

      <button onClick={() => window.location.reload()}
        className="w-full py-3 rounded-2xl bg-[#21252D] border border-white/10 text-stone-400 font-medium text-sm hover:text-white transition flex items-center justify-center gap-2">
        Start over
      </button>
    </>
  );
};

const SubmittedStatusCard: React.FC<{ lead: Lead; onAccept: () => void; onNewProject: () => void }> = ({ lead, onAccept, onNewProject }) => (
  <>
    <div className={`rounded-3xl p-5 border flex items-start gap-3 ${lead.status === 'pending_mason' ? 'bg-amber-950/40 border-amber-600/30' : lead.status === 'approved_by_mason' ? 'bg-emerald-950/40 border-emerald-500/40' : 'bg-emerald-950/50 border-emerald-500/50'}`}>
      {lead.status === 'pending_mason' ? <Clock className="text-amber-400 shrink-0 mt-0.5" size={22} /> : <ShieldCheck className="text-emerald-400 shrink-0 mt-0.5" size={22} />}
      <div className="flex-1">
        {lead.status === 'pending_mason' && (<>
          <span className="text-[10px] bg-amber-500/20 text-amber-300 font-bold uppercase tracking-wider px-2 py-0.5 rounded-full">Brief received</span>
          <h4 className="text-sm font-semibold text-amber-200 mt-2">Your brief is with our master mason</h4>
          <p className="text-xs text-stone-300 mt-1 leading-relaxed">We'll email you within 1 business day. Your original photo of the space is kept as the reference for this brief.</p>
        </>)}
        {lead.status === 'approved_by_mason' && (<>
          <span className="text-[10px] bg-emerald-500/20 text-emerald-300 font-bold uppercase tracking-wider px-2 py-0.5 rounded-full">Official Bid Approved</span>
          <h4 className="text-sm font-semibold text-emerald-200 mt-2">Reviewed by your Island master mason</h4>
          <p className="text-xs text-stone-300 mt-1 leading-relaxed">Your specs and schedule have been verified. Review the approved estimate below. A phone number is shared only after the design &amp; reservation deposit is paid.</p>
        </>)}
        {(lead.status === 'accepted_by_client' || lead.status === 'deposit_paid') && (<>
          <span className="text-[10px] bg-emerald-500/30 text-emerald-200 font-bold uppercase tracking-wider px-2 py-0.5 rounded-full">Project Booked</span>
          <h4 className="text-sm font-semibold text-emerald-200 mt-2">Bid accepted</h4>
          <p className="text-xs text-stone-300 mt-1 leading-relaxed">{lead.status === 'deposit_paid' ? 'Your design & reservation deposit is received. Your mason will be in touch to schedule a site visit.' : "We'll email you next steps. The mason's phone number is shared after the design & reservation deposit is paid."}</p>
        </>)}
      </div>
    </div>

    {lead.photo && lead.transformedImageBase64 && (<BeforeAfterSlider originalPhoto={lead.photo} transformedImage={lead.transformedImageBase64} />)}

    <div className={`bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-2.5 ${lead.status === 'pending_mason' ? '' : 'hidden'}`}>
      <h4 className="text-sm font-semibold text-stone-200 mb-1">Project specs</h4>
      <SpecRow label="Design" value={lead.designMode === 'custom' ? 'Design myself' : 'Design for me'} />
      <SpecRow label="Craft mix" value={craftModeLabel(lead.craftMode)} />
      <SpecRow label="Stone project" value={projectTypeLabel(lead.projectType)} />
      {lead.projectSqft > 0 && <SpecRow label="Size" value={`${lead.projectSqft} sq ft`} />}
      {lead.timberAccents?.length > 0 && <SpecRow label="Timber accents" value={lead.timberAccents.map((accent) => jobTypeLabel(accent)).join(', ')} />}
      <SpecRow label="Stone" value={lead.stoneStyle} />
      <SpecRow label="Estimate" value={lead.estimate?.low ? formatRange(lead.estimate.low, lead.estimate.high) : budgetTierLabel(lead.budget)} />
      <SpecRow label="Location" value={lead.location} />
      {lead.notes && <SpecRow label="Notes" value={lead.notes} />}
      <SpecRow label="Lead ID" value={lead.id} />
    </div>

    {(lead.status === 'approved_by_mason' || lead.status === 'accepted_by_client') && lead.masonBid && (
      <div className="bg-gradient-to-br from-emerald-950/60 to-[#121316] rounded-3xl p-5 border border-emerald-500/30 space-y-4">
        <div>
          <span className="text-[10px] bg-emerald-500/20 text-emerald-300 font-bold uppercase tracking-wider px-2 py-0.5 rounded-full">Official Bid Approved</span>
          <h3 className="font-serif text-lg font-bold text-emerald-100 mt-2">Approved by {lead.claimingMason?.company}</h3>
        </div>
        <div className="bg-black/30 rounded-2xl p-4 space-y-2.5">
          <div className="flex justify-between items-center">
            <span className="text-sm font-semibold text-stone-200">Estimated Duration</span>
            <span className="text-sm text-stone-300">{lead.masonBid.durationLabel ?? `${lead.masonBid.estimatedDays ?? 5} Working Days to Complete`}</span>
          </div>
          {(() => {
            const fees = commissionForQuote(lead.masonBid.contractorNet);
            return (
              <>
                <div className="border-t border-white/10 pt-2.5 flex justify-between items-center">
                  <span className="text-sm font-semibold text-stone-200">Project total</span>
                  <span className="text-sm font-bold text-emerald-300">{formatCadFromCents(fees.clientTotalCents)}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-stone-300">Design &amp; reservation deposit today</span>
                  <span className="text-sm font-semibold text-amber-300">{formatCadFromCents(fees.depositCents)}</span>
                </div>
                <p className="text-[11px] text-stone-500">Credited in full toward the project. {formatCadFromCents(fees.dueCents)} remains due at the studio.</p>
              </>
            );
          })()}
        </div>
        {lead.status === 'approved_by_mason' && (
          <button onClick={onAccept} className="w-full py-3.5 rounded-2xl bg-emerald-600 text-white font-semibold text-sm hover:bg-emerald-500 transition flex items-center justify-center gap-2"><CheckCircle2 size={18} /> Accept Bid & Schedule On-Site Walk</button>
        )}
        {lead.status === 'accepted_by_client' && (
          <div className="w-full py-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 font-semibold text-sm flex items-center justify-center gap-2"><CheckCircle2 size={18} /> Bid Accepted — Trades Professional Will Contact You</div>
        )}
      </div>
    )}

    <button onClick={onNewProject} className="w-full py-3 rounded-2xl bg-[#21252D] border border-white/10 text-stone-300 font-medium text-sm hover:text-white hover:border-white/20 transition flex items-center justify-center gap-2">Start a New Project <ArrowRight size={15} /></button>
  </>
);

const BeforeAfterSlider: React.FC<{ originalPhoto: string; transformedImage: string; sliderPos?: number; setSliderPos?: (n: number) => void; aspectRatio?: number | null }> = ({ originalPhoto, transformedImage, sliderPos: externalPos, setSliderPos: externalSetPos, aspectRatio }) => {
  const [internalPos, setInternalPos] = useState(50);
  const [naturalRatio, setNaturalRatio] = useState<number | null>(aspectRatio ?? null);
  const pos = externalPos ?? internalPos;
  const setPos = externalSetPos ?? setInternalPos;

  useEffect(() => {
    if (aspectRatio) { setNaturalRatio(aspectRatio); return; }
    if (!originalPhoto) return;
    const img = new Image();
    img.onload = () => setNaturalRatio(img.naturalWidth / img.naturalHeight);
    img.src = originalPhoto;
  }, [originalPhoto, aspectRatio]);

  const ratioStyle = naturalRatio ? { aspectRatio: `${naturalRatio}` } : { aspectRatio: '4/3' };

  return (
    <div className="bg-[#121316] rounded-3xl p-3 border border-white/10">
      <div className="relative w-full rounded-2xl overflow-hidden select-none touch-none border border-white/5 bg-[#0B0C0E]" style={ratioStyle}>
        <img src={transformedImage} alt="Design concept" className="absolute inset-0 w-full h-full object-contain" />
        <img src={originalPhoto} alt="Original" className="absolute inset-0 w-full h-full object-contain"
          style={{ clipPath: `polygon(0 0, ${pos}% 0, ${pos}% 100%, 0 100%)`, WebkitClipPath: `polygon(0 0, ${pos}% 0, ${pos}% 100%, 0 100%)` }} />
        <div className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_10px_rgba(255,255,255,0.8)] pointer-events-none" style={{ left: `${pos}%` }}>
          <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-8 rounded-full bg-stone-900 border-2 border-white flex items-center justify-center shadow-lg"><Sliders size={14} className="text-white" /></div>
        </div>
        <input type="range" min="0" max="100" value={pos} onChange={(e) => setPos(Number(e.target.value))} className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize z-10" />
        <span className="absolute bottom-2 left-2 text-[10px] bg-black/60 backdrop-blur-md px-2 py-0.5 rounded text-stone-300 pointer-events-none">Original</span>
        <span className="absolute bottom-2 right-2 text-[10px] bg-black/60 backdrop-blur-md px-2 py-0.5 rounded text-amber-300 pointer-events-none">Design</span>
      </div>
    </div>
  );
};

const MasonLeadCard: React.FC<{ lead: Lead; onClaim: (id: string, bid: MasonBid) => void }> = ({ lead, onClaim }) => {
  const [expanded, setExpanded] = useState(lead.status === 'pending_mason');
  const laborPool = (lead.estimate?.labor ?? 0) + (lead.estimate?.prep ?? 0);
  const [crewDayRate, setCrewDayRate] = useState(lead.masonBid?.crewDayRate ?? 1000);
  const [estimatedDays, setEstimatedDays] = useState(lead.masonBid?.estimatedDays ?? Math.max(1, Math.round(laborPool / 1000) || 5));
  const [rawMaterialCosts, setRawMaterialCosts] = useState(lead.masonBid?.rawMaterialCosts ?? lead.estimate?.materials ?? 0);
  const [equipmentDisposal, setEquipmentDisposal] = useState(lead.masonBid?.equipmentDisposal ?? 0);

  const contractorNet = Math.max(0, Math.round(crewDayRate * estimatedDays + rawMaterialCosts + equipmentDisposal));
  const clientTotal = calculateClientTotal(contractorNet);
  const [budgetMinimum, budgetMaximum] = leadBudgetWindow(lead);
  const budgetValid = contractorNet >= budgetMinimum && contractorNet <= budgetMaximum;

  const resetEstimate = () => {
    setCrewDayRate(1000);
    setEstimatedDays(Math.max(1, Math.round(laborPool / 1000) || 1));
    setRawMaterialCosts(Math.round(lead.estimate?.materials ?? 0));
    setEquipmentDisposal(0);
  };

  const handleApprove = () => {
    if (!budgetValid) return;
    const bid: MasonBid = {
      lineItems: [
        { id: 'crew', label: 'Crew Labor', detail: `${estimatedDays} days @ ${crewDayRate.toLocaleString()}/day`, amount: crewDayRate * estimatedDays },
        { id: 'materials', label: 'Raw Materials', detail: 'Trade materials and finish components', amount: rawMaterialCosts },
        { id: 'equipment', label: 'Equipment / Disposal', detail: 'Equipment, haul-away, and disposal', amount: equipmentDisposal },
      ],
      contractorNet,
      clientTotal,
      crewDayRate,
      estimatedDays,
      rawMaterialCosts,
      equipmentDisposal,
      durationLabel: `${estimatedDays} Working Days to Complete`,
      approvedAt: Date.now(),
    };
    onClaim(lead.id, bid);
  };

  const craftLabel = craftModeLabel(lead.craftMode);
  const accents = lead.timberAccents?.length ? lead.timberAccents : (lead.selectedJobs ?? []).filter((job) => isTimberAccent(job));

  return (
    <div className="bg-[#121316] rounded-3xl border border-white/10 overflow-hidden">
      <div className="bg-[#21252D] px-4 py-2.5 flex items-center gap-2 border-b border-white/5">
        <span className="text-[10px] px-2 py-0.5 rounded-full font-medium flex items-center gap-1 text-amber-400 bg-amber-600/15">
          <Mountain size={11} /> {craftLabel}
        </span>
        <span className="text-[10px] text-stone-500">{projectTypeLabel(lead.projectType)}</span>
        {lead.designMode === 'custom' && <span className="text-[10px] bg-stone-500/20 text-stone-300 px-1.5 py-0.5 rounded-full font-medium">Their layout</span>}
        <span className="ml-auto text-[10px] text-stone-500">{lead.estimate?.low ? formatRange(lead.estimate.low, lead.estimate.high) : budgetTierLabel(lead.budget)}</span>
      </div>

      {lead.photo && lead.transformedImageBase64 ? (
        <div className="p-3"><BeforeAfterSlider originalPhoto={lead.photo} transformedImage={lead.transformedImageBase64} /></div>
      ) : lead.photo ? (
        <div className="p-3"><img src={lead.photo} alt="Original space" className="w-full rounded-2xl object-contain" /></div>
      ) : null}

      <div className="p-4 space-y-3">
        <div className="flex items-start justify-between">
          <div>
            <h4 className="text-sm font-semibold text-stone-100">{lead.clientName}</h4>
            <p className="text-[11px] text-stone-400 flex items-center gap-1 mt-0.5"><MapPin size={11} />{lead.location}</p>
            {lead.phone && <p className="text-[11px] text-stone-400 flex items-center gap-1 mt-0.5"><Phone size={11} />{lead.phone}</p>}
          </div>
          <button onClick={() => setExpanded(!expanded)} className="text-[10px] bg-white/5 border border-white/10 text-stone-300 px-2.5 py-1.5 rounded-lg hover:text-white transition flex items-center gap-1">
            {expanded ? 'Collapse' : 'Open Desk'} <ChevronRight size={11} className={expanded ? 'rotate-90' : ''} />
          </button>
        </div>

        <div className="bg-black/20 rounded-xl p-3 space-y-1.5">
          <SpecRow label="Stone project" value={projectTypeLabel(lead.projectType)} />
          {lead.projectSqft > 0 && <SpecRow label="Size" value={`${lead.projectSqft} sq ft`} />}
          <SpecRow label="Stone" value={lead.stoneStyle} />
          {accents.length > 0 && <SpecRow label="Timber accents" value={accents.map((accent) => jobTypeLabel(accent)).join(', ')} />}
          {lead.estimate?.low > 0 && <SpecRow label="Estimate" value={formatRange(lead.estimate.low, lead.estimate.high)} />}
          {lead.notes && <SpecRow label="Client notes" value={lead.notes} />}
        </div>

        {expanded && lead.status === 'pending_mason' && (
          <div className="bg-gradient-to-br from-amber-950/20 to-[#121316] rounded-2xl p-1 border border-amber-500/20">
            <div className="bg-[#121316] rounded-[16px] p-4 space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-stone-200 flex items-center gap-1.5"><Calculator size={16} className="text-amber-500" /> Estimate calculator</h4>
                <button onClick={resetEstimate} className="text-[10px] bg-amber-500/15 text-amber-300 px-2.5 py-1 rounded-lg font-medium hover:bg-amber-500/25 transition">
                  Reset estimate
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <EstimatorInput label="Crew Day Rate ($)" value={crewDayRate} min={0} onChange={setCrewDayRate} hint="2-person crew rate" />
                <EstimatorInput label="Estimated Days to Complete" value={estimatedDays} min={1} onChange={setEstimatedDays} hint="Working days" />
                <EstimatorInput label="Raw Material Costs ($)" value={rawMaterialCosts} min={0} onChange={setRawMaterialCosts} hint="Stone, timber, and base" />
                <EstimatorInput label="Equipment / Disposal ($)" value={equipmentDisposal} min={0} onChange={setEquipmentDisposal} hint="Optional surcharge" />
              </div>

              <div className="bg-black/30 rounded-xl p-3 flex items-center justify-between">
                <span className="text-xs font-semibold text-stone-300">Your Crew Net</span>
                <span className="text-lg font-bold text-amber-300">${contractorNet.toLocaleString()}</span>
              </div>

              <div className="bg-amber-950/30 border border-amber-600/30 rounded-xl p-3 space-y-2">
                <div className="flex items-center gap-1.5">
                  <TrendingUp size={12} className="text-amber-400" />
                  <span className="text-[10px] text-amber-300 font-bold uppercase tracking-wider">6% + 6% after signing</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-stone-400">Your quoted price</span>
                  <span className="font-bold text-amber-300">${contractorNet.toLocaleString()}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-stone-400">Design &amp; reservation deposit (client, credited in full)</span>
                  <span className="text-stone-400">${(clientTotal - contractorNet).toLocaleString()}</span>
                </div>
                <div className="border-t border-amber-600/20 pt-2 flex justify-between items-center">
                  <span className="text-sm font-semibold text-stone-200">Customer bid</span>
                  <span className="font-serif text-2xl font-bold text-emerald-300">${clientTotal.toLocaleString()}</span>
                </div>
                <p className="text-[11px] text-stone-400 leading-relaxed">A 6% lead fee (${commissionForQuote(contractorNet).partnerFeeCents / 100}) is invoiced after signing. It is not taken from the client deposit.</p>
              </div>

              {!budgetValid && <p className="text-xs text-red-300 bg-red-950/40 border border-red-500/30 rounded-xl p-3">Your quoted price must stay between ${budgetMinimum.toLocaleString()} and ${budgetMaximum.toLocaleString()} for this estimate.</p>}
              <button onClick={handleApprove} disabled={!budgetValid} className="w-full py-3.5 rounded-2xl bg-emerald-600 text-white font-semibold text-sm hover:bg-emerald-500 transition flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 disabled:opacity-40 disabled:cursor-not-allowed">
                <CheckCircle2 size={18} /> Approve & Dispatch Official Bid to Client
              </button>
            </div>
          </div>
        )}

        {lead.status === 'approved_by_mason' && lead.masonBid && (
          <div className="bg-emerald-950/30 border border-emerald-600/30 rounded-xl p-3 space-y-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 size={16} className="text-emerald-400" />
              <span className="text-xs font-semibold text-emerald-200">Bid dispatched to client</span>
            </div>
            <div className="flex justify-between items-center text-[11px]">
              <span className="text-stone-400">Crew Net</span>
              <span className="text-amber-300 font-medium">${lead.masonBid.contractorNet.toLocaleString()}</span>
            </div>
            <div className="flex justify-between items-center text-[11px]">
              <span className="text-stone-400">Client Bid</span>
              <span className="text-emerald-300 font-medium">${lead.masonBid.clientTotal.toLocaleString()}</span>
            </div>
          </div>
        )}
        {lead.status === 'accepted_by_client' && (
          <div className="bg-emerald-950/40 border border-emerald-500/40 rounded-xl p-3 flex items-center gap-2">
            <Calendar size={16} className="text-emerald-400" />
            <div className="flex-1"><p className="text-xs font-semibold text-emerald-200">Client accepted — schedule site visit</p><p className="text-[10px] text-stone-400 mt-0.5">Contact {lead.clientName} within 48 hrs</p></div>
            <a href={`tel:${lead.phone}`} className="w-8 h-8 rounded-lg bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400"><Phone size={14} /></a>
          </div>
        )}
      </div>
    </div>
  );
};

const EstimatorInput: React.FC<{ label: string; value: number; min: number; hint: string; onChange: (value: number) => void }> = ({ label, value, min, hint, onChange }) => (
  <label className="bg-black/25 rounded-xl p-3 block">
    <span className="text-xs font-medium text-stone-200 block">{label}</span>
    <span className="text-[10px] text-stone-500 block mt-0.5">{hint}</span>
    <input type="number" min={min} value={value} onChange={(event) => onChange(Math.max(min, Math.round(Number(event.target.value) || 0)))} className="mt-2 w-full bg-[#21252D] border border-white/10 rounded-lg px-3 py-2 text-sm text-stone-100 font-medium focus:border-amber-500/50 focus:outline-none transition" />
  </label>
);

const Section: React.FC<{ title: string; icon: React.ReactNode; children: React.ReactNode }> = ({ title, icon, children }) => (
  <div className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-3">
    <h3 className="text-sm font-semibold text-stone-200 flex items-center gap-1.5">{icon}{title}</h3>
    {children}
  </div>
);

const SpecRow: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="flex justify-between items-center text-[11px] gap-3">
    <span className="text-stone-500">{label}</span>
    <span className="text-stone-300 text-right max-w-[65%]">{value}</span>
  </div>
);

const TrustBadge: React.FC<{ icon: React.ReactNode; label: string }> = ({ icon, label }) => (
  <div className="bg-[#121316] border border-white/5 rounded-2xl py-2.5 flex flex-col items-center gap-1"><span className="text-amber-500">{icon}</span><span className="text-[10px] text-stone-400 font-medium text-center">{label}</span></div>
);

const StatCard: React.FC<{ icon: React.ReactNode; value: string; label: string; accent: 'amber' | 'emerald' | 'stone' }> = ({ icon, value, label, accent }) => {
  const accents = { amber: 'text-amber-400 bg-amber-600/10 border-amber-500/20', emerald: 'text-emerald-400 bg-emerald-600/10 border-emerald-500/20', stone: 'text-stone-400 bg-stone-700/20 border-white/10' };
  return (
    <div className={`rounded-2xl p-3 border ${accents[accent]}`}>
      <div className="flex items-center gap-1.5">{icon}<span className="text-xl font-bold">{value}</span></div>
      <p className="text-[10px] text-stone-400 mt-0.5 uppercase tracking-wider">{label}</p>
    </div>
  );
};

const Chip: React.FC<{ label: string; icon?: React.ReactNode }> = ({ label, icon }) => (
  <span className="inline-flex items-center gap-1 bg-white/5 border border-white/10 rounded-full px-2.5 py-1 text-[10px] text-stone-300 font-medium">{icon}{label}</span>
);
