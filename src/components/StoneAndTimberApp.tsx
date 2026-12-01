import React, { useState, useRef, useEffect, useCallback } from 'react';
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
  Wand2,
  ScanLine,
  Sprout,
  Check,
  Eye,
  Calculator,
} from 'lucide-react';
import {
  type Lead,
  type Craft,
  type CraftMode,
  type DesignMode,
  type JobType,
  type ProjectType,
  type StoneType,
  type PavingType,
  type KitchenLayout,
  type CountertopType,
  type MantelType,
  type HearthType,
  type TimberType,
  type ColorProfile,
  type StoneProfilePreference,
  type TimberTone,
  type BudgetTier,
  type CrossCraftAddOn,
  type LeadStatus,
  type Estimate,
  type VerificationResult,
  type MasonBid,
  calculateEstimate,
  buildAuditedEstimate,
  constrainEstimateToBudget,
  autoSelectMaterials,
  calculateClientTotal,
  dynamicBudgetRange,
  getDynamicBudgetTiers,
  commissionForQuote,
  STONE_OPTIONS,
  PAVING_OPTIONS,
  MANTEL_OPTIONS,
  HEARTH_OPTIONS,
  normalizeBudgetTier,
  JOB_TYPES,
  TIMBER_OPTIONS,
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

// ============================================================ //
// CONSTANTS                                                   //
// ============================================================ //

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

function buildLoaderMessages(designMode: DesignMode, jobs: JobType[], tier: BudgetTier): string[] {
  const tierLabel = tier === 'tier1' ? 'Essential' : tier === 'tier2' ? 'Complete' : 'Luxury';
  const jobLabel = jobs.length > 0 ? jobs.map((j) => jobTypeLabel(j)).join(' + ') : 'your space';
  return [
    designMode === 'auto' ? 'AI analyzing your space & curating materials...' : 'Analyzing photo perspective & lighting...',
    `Stage 1 — Building ${jobLabel}...`,
    `Scaling to ${tierLabel} tier scope...`,
    'Stage 2 — Vision auditor verifying build size & spatial layout...',
    'Stage 2 — Quantity surveyor measuring visible elements...',
    'Stage 3 — Synchronizing concept render with audited estimate...',
  ];
}

function jobIcon(job: JobType): React.ReactNode {
  switch (job) {
    case 'fireplace': return <Flame size={16} />;
    case 'patio': return <Mountain size={16} />;
    case 'outdoor_kitchen': return <Flame size={16} />;
    case 'pergola': return <TreePine size={16} />;
    case 'retaining_wall': return <Hammer size={16} />;
    case 'garden_beds': return <Sprout size={16} />;
    default: return <Hammer size={16} />;
  }
}

// ============================================================ //
// MAIN COMPONENT                                              //
// ============================================================ //

type HomeownerStep = 'form' | 'generating' | 'concept' | 'submitted';

export const StoneAndTimberApp: React.FC = () => {
  const [activePortal, setActivePortal] = useState<'homeowner' | 'mason'>('homeowner');

  // Design mode: auto or custom
  const [designMode, setDesignMode] = useState<DesignMode>('auto');
  const [craftMode, setCraftMode] = useState<CraftMode>('harmony');

  // Multi-select jobs
  const [selectedJobs, setSelectedJobs] = useState<JobType[]>(['patio']);

  // Primary craft + project type (derived from first job for legacy compat)
  const [craft, setCraft] = useState<Craft>('stone');
  const [projectType, setProjectType] = useState<ProjectType>('patio');

  // Materials
  const [stone, setStone] = useState<StoneType>('Modern Basalt Ledgestone');
  const [pavingType, setPavingType] = useState<PavingType>('Charcoal Riven Slate');
  const [kitchenLayout, setKitchenLayout] = useState<KitchenLayout>('8ft Straight Stone Island with Built-in Grill');
  const [countertopType, setCountertopType] = useState<CountertopType>('Flamed Black Granite');
  const [mantel, setMantel] = useState<MantelType>('Rough-Sawn Douglas Fir (6x8)');
  const [hearth, setHearth] = useState<HearthType>('Flamed Black Basalt Slab');
  const [timberType, setTimberType] = useState<TimberType>('Rough-Sawn Douglas Fir');
  const [colorProfile, setColorProfile] = useState<ColorProfile>('Coastal Charcoal / Basalt');
  const [stoneProfile, setStoneProfile] = useState<StoneProfilePreference>('Open to Trades Recommendation');
  const [timberTone, setTimberTone] = useState<TimberTone>('Natural Cedar');
  const [crossCraftAddOn, setCrossCraftAddOn] = useState<CrossCraftAddOn>('none');

  // Other form state
  const [location, setLocation] = useState<string>('Victoria / Oak Bay');
  const [budget, setBudget] = useState<BudgetTier>('tier2');
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [imageAspectRatio, setImageAspectRatio] = useState<number | null>(null);
  const [notes, setNotes] = useState('');

  // Flow state
  const [step, setStep] = useState<HomeownerStep>('form');
  const [loaderMsgIndex, setLoaderMsgIndex] = useState(0);
  const [loaderMessages, setLoaderMessages] = useState<string[]>([]);
  const [sliderPos, setSliderPos] = useState(50);
  const [submittedLead, setSubmittedLead] = useState<Lead | null>(null);
  const [transformedImage, setTransformedImage] = useState<string | null>(null);
  const [genError, setGenError] = useState<string | null>(null);
  const [verification, setVerification] = useState<VerificationResult | null>(null);
  const [auditedEstimate, setAuditedEstimate] = useState<Estimate | null>(null);

  // Trades portal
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

  useEffect(() => {
    void loadLeads().then(setLeads);
  }, []);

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
      const updated = leads.find((l) => l.id === submittedLead.id);
      if (updated && updated.status !== submittedLead.status) setSubmittedLead(updated);
    }
  }, [leads, submittedLead]);

  useEffect(() => {
    return () => { if (loaderTimerRef.current) clearInterval(loaderTimerRef.current); };
  }, []);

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

  const estimate = constrainEstimateToBudget(calculateEstimate({
    craft, projectType, selectedJobs, stone, pavingType, kitchenLayout, countertopType,
    mantel, hearth, timberType, budget, crossCraftAddOn,
  }), budget, selectedJobs);

  const applyAutoSelection = (mode: CraftMode, tier: BudgetTier) => {
    const detectedPt: ProjectType = mode === 'timber' ? 'pergola' : 'patio';
    const auto = autoSelectMaterials(mode, tier, detectedPt);
    setCraft(auto.craft);
    setProjectType(auto.projectType);
    setStone(auto.stone);
    setPavingType(auto.pavingType);
    setKitchenLayout(auto.kitchenLayout);
    setCountertopType(auto.countertopType);
    setMantel(auto.mantel);
    setHearth(auto.hearth);
    setTimberType(auto.timberType);
    setColorProfile(auto.colorProfile);
    setCrossCraftAddOn(auto.crossCraftAddOn);
  };

  const toggleJob = (job: JobType) => {
    setSelectedJobs((prev) => {
      const nextJobs = prev.includes(job) ? prev.filter((j) => j !== job) : [...prev, job];
      setBudget((currentTier) => normalizeBudgetTier(currentTier, nextJobs));
      return nextJobs;
    });
  };

  const handleGenerate = async () => {
    if (!photo) return;
    setStep('generating');
    setLoaderMsgIndex(0);
    setSliderPos(50);
    setGenError(null);
    setTransformedImage(null);
    setVerification(null);
    setAuditedEstimate(null);

    const messages = buildLoaderMessages(designMode, selectedJobs, budget);
    setLoaderMessages(messages);

    loaderTimerRef.current = setInterval(() => setLoaderMsgIndex((prev) => prev + 1), 2500);

    try {
      const result = await transformRoomImage({
        originalImageBase64: photo,
        designMode,
        craftMode,
        craftBalance: craftModeToBalance(craftMode),
        craft,
        projectType,
        selectedJobs,
        stoneType: stone,
        pavingType,
        kitchenLayout,
        countertopType,
        mantelType: mantel,
        hearthType: hearth,
        timberType,
        colorPalette: colorProfile,
        stoneProfile,
        timberTone,
        budgetTier: budget,
        crossCraftAddOn,
        notes,
      });
      if (loaderTimerRef.current) clearInterval(loaderTimerRef.current);
      setTransformedImage(result.transformedImageBase64);
      setVerification(result.verification);

      // Build audited estimate from critic line items
      if (result.verification.lineItems.length > 0) {
        const audited = constrainEstimateToBudget(buildAuditedEstimate(result.verification), budget, selectedJobs);
        setAuditedEstimate(audited);
      }
      setStep('concept');
    } catch (err) {
      if (loaderTimerRef.current) clearInterval(loaderTimerRef.current);
      setGenError(err instanceof Error ? err.message : 'Failed to generate concept render');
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
    const finalEstimate = auditedEstimate ?? estimate;
    const [estimateLow, estimateHigh] = dynamicBudgetRange(budget, selectedJobs);
    const newLead: Lead = {
      id: `ST-${Date.now().toString().slice(-6)}`,
      clientName: clientName.trim(),
      email: clientEmail.trim(),
      phone, location,
      designMode, craftMode,
      craftBalance: craftModeToBalance(craftMode),
      craft, projectType, selectedJobs,
      stoneStyle: stone, pavingType, kitchenLayout, countertopType,
      mantelType: mantel, hearthType: hearth, timberType, colorProfile, stoneProfile, timberTone, budget, crossCraftAddOn,
      photo, transformedImageBase64: transformedImage ?? '',
      estimate: finalEstimate,
      verification: verification ?? undefined,
      notes,
      status: 'pending_mason', submittedAt: Date.now(),
    };
    setSubmitBusy(true);
    setSubmitError(null);
    try {
      const result = await submitLeadToServer({
        lead: newLead,
        clientEmail: clientEmail.trim(),
        estimateLowCents: estimateLow * 100,
        estimateHighCents: estimateHigh * 100,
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
    setAuditedEstimate(null);
    setClientName('');
    setClientEmail('');
    setPhone('');
    setSubmitError(null);
    setCraftMode('harmony');
    setSelectedJobs(['patio']);
    setCraft('stone');
    setProjectType('patio');
    setStone('Modern Basalt Ledgestone');
    setPavingType('Charcoal Riven Slate');
    setKitchenLayout('8ft Straight Stone Island with Built-in Grill');
    setCountertopType('Flamed Black Granite');
    setMantel('Rough-Sawn Douglas Fir (6x8)');
    setHearth('Flamed Black Basalt Slab');
    setTimberType('Rough-Sawn Douglas Fir');
    setColorProfile('Coastal Charcoal / Basalt');
    setStoneProfile('Open to Trades Recommendation');
    setTimberTone('Natural Cedar');
    setCrossCraftAddOn('none');
    setLocation('Victoria / Oak Bay');
    setBudget('tier2');
    setNotes('');
  };

  const handleMasonClaim = async (leadId: string, bid: MasonBid) => {
    const lead = leads.find((l) => l.id === leadId);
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

  const refreshLeads = useCallback(() => {
    void refreshPartnerLeads();
  }, [refreshPartnerLeads]);

  useEffect(() => {
    if (isStaff) void refreshPartnerLeads();
  }, [isStaff, refreshPartnerLeads]);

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

      {/* HOMEOWNER PORTAL */}
      {activePortal === 'homeowner' && path !== '/trades' && (
        <main className="max-w-xl mx-auto px-4 pt-6 space-y-5">
          {step === 'form' && (
            <HomeownerForm
              designMode={designMode} setDesignMode={setDesignMode}
              craftMode={craftMode} setCraftMode={(m) => { setCraftMode(m); setCraft(craftModeToCraft(m)); if (designMode === 'auto') applyAutoSelection(m, budget); }}
              selectedJobs={selectedJobs} toggleJob={toggleJob}
              onAutoSelect={applyAutoSelection}
              craft={craft} setCraft={(c) => { setCraft(c); setCrossCraftAddOn('none'); if (c === 'stone') setProjectType('fireplace'); else setProjectType('pergola'); }}
              projectType={projectType} setProjectType={(pt) => { setProjectType(pt); setCrossCraftAddOn('none'); }}
              stone={stone} setStone={setStone}
              pavingType={pavingType} setPavingType={setPavingType}
              kitchenLayout={kitchenLayout} setKitchenLayout={setKitchenLayout}
              countertopType={countertopType} setCountertopType={setCountertopType}
              mantel={mantel} setMantel={setMantel}
              hearth={hearth} setHearth={setHearth}
              timberType={timberType} setTimberType={setTimberType}
              colorProfile={colorProfile} setColorProfile={setColorProfile}
              stoneProfile={stoneProfile} setStoneProfile={setStoneProfile}
              timberTone={timberTone} setTimberTone={setTimberTone}
              crossCraftAddOn={crossCraftAddOn} setCrossCraftAddOn={setCrossCraftAddOn}
              location={location} setLocation={setLocation}
              budget={budget} setBudget={(b) => { setBudget(b); if (designMode === 'auto') applyAutoSelection(craftMode, b); }}
              clientName={clientName} setClientName={setClientName}
              clientEmail={clientEmail} setClientEmail={setClientEmail}
              phone={phone} setPhone={setPhone}
              photo={photo} setPhoto={setPhoto}
              imageAspectRatio={imageAspectRatio}
              fileInputRef={fileInputRef}
              handlePhotoSelect={handlePhotoSelect} handleDrop={handleDrop}
              notes={notes} setNotes={setNotes}
              onGenerate={handleGenerate} genError={genError}
              onBack={() => setStep('form')}
            />
          )}
          {step === 'generating' && (
            <GeneratingLoader messageIndex={loaderMsgIndex} messages={loaderMessages} />
          )}
          {step === 'concept' && (
            <ConceptReveal
              photo={photo} transformedImage={transformedImage}
              imageAspectRatio={imageAspectRatio}
              sliderPos={sliderPos} setSliderPos={setSliderPos}
              verification={verification}
              craftMode={craftMode}
              craft={craft} projectType={projectType}
              selectedJobs={selectedJobs}
              stone={stone} pavingType={pavingType} kitchenLayout={kitchenLayout} countertopType={countertopType}
              mantel={mantel} hearth={hearth}
              timberType={timberType} colorProfile={colorProfile}
              crossCraftAddOn={crossCraftAddOn}
              budget={budget}
              stoneProfile={stoneProfile}
              timberTone={timberTone}
              onSubmit={handleSubmit}
              canSubmit={isContactReady(clientName, clientEmail)}
              submitBusy={submitBusy}
              submitError={submitError}
              clientName={clientName} setClientName={setClientName}
              clientEmail={clientEmail} setClientEmail={setClientEmail}
            />
          )}
          {step === 'submitted' && submittedLead && (
            <SubmittedStatusCard lead={submittedLead} onAccept={handleClientAccept} onNewProject={resetForm} />
          )}
        </main>
      )}

      {/* TRADES PORTAL */}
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

// ============================================================ //
// HOMEOWNER FORM                                              //
// ============================================================ //

interface HomeownerFormProps {
  designMode: DesignMode; setDesignMode: (m: DesignMode) => void;
  craftMode: CraftMode; setCraftMode: (m: CraftMode) => void;
  selectedJobs: JobType[]; toggleJob: (j: JobType) => void;
  onAutoSelect: (mode: CraftMode, tier: BudgetTier) => void;
  craft: Craft; setCraft: (c: Craft) => void;
  projectType: ProjectType; setProjectType: (pt: ProjectType) => void;
  stone: StoneType; setStone: (s: StoneType) => void;
  pavingType: PavingType; setPavingType: (p: PavingType) => void;
  kitchenLayout: KitchenLayout; setKitchenLayout: (k: KitchenLayout) => void;
  countertopType: CountertopType; setCountertopType: (c: CountertopType) => void;
  mantel: MantelType; setMantel: (m: MantelType) => void;
  hearth: HearthType; setHearth: (h: HearthType) => void;
  timberType: TimberType; setTimberType: (t: TimberType) => void;
  colorProfile: ColorProfile; setColorProfile: (c: ColorProfile) => void;
  stoneProfile: StoneProfilePreference; setStoneProfile: (p: StoneProfilePreference) => void;
  timberTone: TimberTone; setTimberTone: (t: TimberTone) => void;
  crossCraftAddOn: CrossCraftAddOn; setCrossCraftAddOn: (a: CrossCraftAddOn) => void;
  location: string; setLocation: (l: string) => void;
  budget: BudgetTier; setBudget: (b: BudgetTier) => void;
  clientName: string; setClientName: (n: string) => void;
  clientEmail: string; setClientEmail: (e: string) => void;
  phone: string; setPhone: (p: string) => void;
  photo: string | null; setPhoto: (p: string | null) => void;
  imageAspectRatio: number | null;
  fileInputRef: React.RefObject<HTMLInputElement>;
  handlePhotoSelect: (f: File) => void;
  handleDrop: (e: React.DragEvent) => void;
  notes: string; setNotes: (n: string) => void;
  onGenerate: () => void;
  genError: string | null;
  onBack: () => void;
}

const HomeownerForm: React.FC<HomeownerFormProps> = (props) => {
  const {
    designMode, setDesignMode, craftMode, setCraftMode, selectedJobs, toggleJob, onAutoSelect,
    stone, setStone, pavingType, setPavingType,
    mantel, setMantel, hearth, setHearth,
    timberType, setTimberType,
    stoneProfile, setStoneProfile, timberTone, setTimberTone,
    location, setLocation, budget, setBudget,
    clientName, setClientName, clientEmail, setClientEmail, phone, setPhone,
    photo, setPhoto,
    fileInputRef, handlePhotoSelect, handleDrop, notes, setNotes, onGenerate, genError, onBack,
  } = props;

  const isAuto = designMode === 'auto';
  const availableBudgetTiers = getDynamicBudgetTiers(selectedJobs);
  const canGenerate = photo !== null && selectedJobs.length > 0 && isContactReady(clientName, clientEmail);
  const hasStoneFeature = selectedJobs.some((job) => job !== 'pergola');
  const hasTimberFeature = selectedJobs.includes('pergola');

  const handleModeChange = (mode: CraftMode) => {
    setCraftMode(mode);
    if (isAuto) onAutoSelect(mode, budget);
  };

  const handleTierChange = (tier: BudgetTier) => {
    setBudget(tier);
    if (isAuto) onAutoSelect(craftMode, tier);
  };

  return (
    <>
      <div className="flex items-center gap-2 -mb-1 flex-wrap">
        <button onClick={onBack} className="flex items-center gap-1 text-[11px] text-stone-400 hover:text-white transition">
          <ChevronRight size={14} className="rotate-180" /> Back
        </button>
        <div className="ml-auto flex bg-[#20242B] p-0.5 rounded-full border border-white/10">
          <button type="button" onClick={() => { setDesignMode('auto'); onAutoSelect(craftMode, budget); }}
            className={`px-3 py-1 rounded-full text-[10px] font-medium transition ${isAuto ? 'bg-amber-600 text-white' : 'text-stone-400 hover:text-white'}`}>
            <span className="inline-flex items-center gap-1"><Wand2 size={10} /> Design For Me</span>
          </button>
          <button type="button" onClick={() => setDesignMode('custom')}
            className={`px-3 py-1 rounded-full text-[10px] font-medium transition ${!isAuto ? 'bg-stone-600 text-white' : 'text-stone-400 hover:text-white'}`}>
            Design Myself
          </button>
        </div>
      </div>

      <div className="text-center pb-1">
        <h2 className="font-serif text-xl font-bold text-stone-100 leading-tight">{isAuto ? 'AI-Curated Design' : 'Design Your Build'}</h2>
        <p className="text-xs text-stone-400 mt-1 leading-relaxed">{isAuto ? 'Upload your space, choose the features, and let AI handle the design.' : 'Upload your space, choose the features, and pick your materials yourself.'}</p>
      </div>

      {genError && (
        <div className="bg-red-950/40 border border-red-600/30 rounded-2xl p-4 flex items-start gap-3">
          <AlertCircle className="text-red-400 shrink-0 mt-0.5" size={20} />
          <div>
            <h4 className="text-sm font-semibold text-red-200">Generation Failed</h4>
            <p className="text-xs text-stone-300 mt-1 leading-relaxed">{genError}</p>
          </div>
        </div>
      )}

      {/* Step 1: Photo Upload */}
      <Section title="1. Upload Your Space" icon={<Upload size={14} className="text-amber-500" />}>
        <input ref={fileInputRef} type="file" accept="image/*" className="hidden"
          onChange={(e) => { const file = e.target.files?.[0]; if (file) handlePhotoSelect(file); }} />
        {!photo ? (
          <button onClick={() => fileInputRef.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={handleDrop}
            className="w-full border-2 border-dashed border-white/15 rounded-2xl py-10 flex flex-col items-center gap-2.5 text-stone-400 hover:border-amber-500/40 hover:text-amber-300 transition bg-[#1C1F25]">
            <Upload size={26} />
            <span className="text-sm font-medium">Tap to upload or drag a photo here</span>
            <span className="text-[10px] text-stone-500">JPG or PNG • Show us the space you want transformed</span>
          </button>
        ) : (
          <div className="relative rounded-2xl overflow-hidden border border-white/10">
            <img src={photo} alt="Your space" className="w-full max-h-72 object-contain bg-[#0B0C0E]" />
            <button onClick={() => { setPhoto(null); }}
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

      {/* Step 2: Multi-Select Job Pills */}
      <Section title="2. Select Jobs (one or more)" icon={<Hammer size={14} className="text-amber-500" />}>
        <p className="text-[11px] text-stone-500 leading-relaxed -mt-1">Tap to select one or multiple project types for your space.</p>
        <div className="flex flex-wrap gap-2">
          {JOB_TYPES.map((job) => {
            const isActive = selectedJobs.includes(job.id);
            return (
              <button key={job.id} onClick={() => toggleJob(job.id)}
                className={`py-2.5 px-3 rounded-2xl border transition flex items-center gap-1.5 text-xs font-medium ${isActive ? 'bg-amber-600/20 border-amber-500 text-amber-300' : 'bg-[#21252D] border-white/5 text-stone-400 hover:text-white'}`}>
                {jobIcon(job.id)}
                <span>{job.label}</span>
                {isActive && <Check size={12} className="text-amber-400" />}
              </button>
            );
          })}
        </div>
        {selectedJobs.length > 0 && (
          <p className="text-[10px] text-amber-400/70 flex items-center gap-1"><CheckCircle2 size={11} /> {selectedJobs.length} job{selectedJobs.length > 1 ? 's' : ''} selected</p>
        )}
        <div className="pt-2 space-y-2">
          <label className="text-[11px] text-stone-400 uppercase tracking-wider block">Craft mix</label>
          <div className="grid grid-cols-3 gap-2">
            {([
              ['stone', 'Just Stone'],
              ['timber', 'Just Timber'],
              ['harmony', 'Harmonized Mix'],
            ] as const).map(([mode, label]) => (
              <button key={mode} type="button" onClick={() => handleModeChange(mode)}
                className={`py-2 px-2 rounded-xl border text-[11px] font-medium ${craftMode === mode ? 'bg-amber-600/20 border-amber-500 text-amber-300' : 'bg-[#21252D] border-white/5 text-stone-400'}`}>
                {label}
              </button>
            ))}
          </div>
        </div>
      </Section>

      {/* Step 3: Budget Tier */}
      <Section title="3. Budget Tier" icon={<TrendingUp size={14} className="text-amber-500" />}>
        <div className="space-y-2">
          {availableBudgetTiers.map((t) => (
            <button key={t.id} onClick={() => isAuto ? handleTierChange(t.id) : setBudget(t.id)}
              className={`w-full py-3.5 px-4 rounded-2xl border transition text-left ${budget === t.id ? 'bg-amber-600/20 border-amber-500 text-amber-300' : 'bg-[#21252D] border-white/5 text-stone-400 hover:text-white'}`}>
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">{t.label}</span>
                {budget === t.id && <CheckCircle2 size={16} />}
              </div>
              <span className="text-xs opacity-80 block mt-0.5">{t.range}</span>
              <span className="text-[10px] opacity-60 block mt-0.5 leading-relaxed">{t.blurb}</span>
            </button>
          ))}
        </div>
      </Section>

      {!isAuto && (
        <Section title="4. Materials" icon={<Palette size={14} className="text-amber-500" />}>
          {hasStoneFeature && selectedJobs.includes('fireplace') && (
            <div className="space-y-2">
              <label className="text-[11px] text-stone-400 uppercase tracking-wider block">Fireplace stone</label>
              <div className="grid grid-cols-2 gap-2">
                {STONE_OPTIONS.map((opt) => (
                  <button key={opt.label} type="button" onClick={() => setStone(opt.label)}
                    className={`rounded-xl border overflow-hidden text-left ${stone === opt.label ? 'border-amber-500' : 'border-white/10'}`}>
                    <img src={opt.thumbnail} alt="" className="h-16 w-full object-cover" />
                    <span className="block px-2 py-1.5 text-[11px] text-stone-200">{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {hasStoneFeature && selectedJobs.includes('patio') && (
            <div className="space-y-2">
              <label className="text-[11px] text-stone-400 uppercase tracking-wider block">Paving</label>
              <div className="grid grid-cols-2 gap-2">
                {PAVING_OPTIONS.map((opt) => (
                  <button key={opt.label} type="button" onClick={() => setPavingType(opt.label)}
                    className={`rounded-xl border overflow-hidden text-left ${pavingType === opt.label ? 'border-amber-500' : 'border-white/10'}`}>
                    <img src={opt.thumbnail} alt="" className="h-16 w-full object-cover" />
                    <span className="block px-2 py-1.5 text-[11px] text-stone-200">{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {hasStoneFeature && selectedJobs.includes('fireplace') && (
            <div className="space-y-2">
              <label className="text-[11px] text-stone-400 uppercase tracking-wider block">Mantel & hearth</label>
              <select value={mantel} onChange={(e) => setMantel(e.target.value as typeof mantel)} className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-2.5 text-sm">
                {MANTEL_OPTIONS.map((opt) => <option key={opt.label}>{opt.label}</option>)}
              </select>
              <select value={hearth} onChange={(e) => setHearth(e.target.value as typeof hearth)} className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-2.5 text-sm">
                {HEARTH_OPTIONS.map((opt) => <option key={opt.label}>{opt.label}</option>)}
              </select>
            </div>
          )}
          {hasTimberFeature && (
            <div className="space-y-2">
              <label className="text-[11px] text-stone-400 uppercase tracking-wider block">Timber</label>
              <select value={timberType} onChange={(e) => setTimberType(e.target.value as typeof timberType)} className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-2.5 text-sm">
                {TIMBER_OPTIONS.map((opt) => <option key={opt.label}>{opt.label}</option>)}
              </select>
            </div>
          )}
        </Section>
      )}

      {/* Notes */}
      <Section title={`${isAuto ? '4' : '5'}. Custom Notes, Dimensions & Style Details (Optional)`} icon={<Hammer size={14} className="text-amber-500" />}>
        <textarea
          value={notes} onChange={(e) => setNotes(e.target.value)}
          className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-2.5 text-sm text-stone-100 focus:border-amber-500/50 focus:outline-none transition resize-y"
          rows={4}
          placeholder="e.g., approx 250 sq ft patio, rustic square-cut layout, low-profile hearth, match existing exterior stucco..."
        />
      </Section>

      {(hasStoneFeature || hasTimberFeature) && (
        <Section title={`${isAuto ? '5' : '6'}. Material & Color Preferences`} icon={<Palette size={14} className="text-amber-500" />}>
          <div className="space-y-4">
            {hasStoneFeature && (
              <div>
                <label className="text-[11px] text-stone-400 uppercase tracking-wider mb-2 block">Stone Profile & Color Preference</label>
                <select value={stoneProfile} onChange={(e) => setStoneProfile(e.target.value as StoneProfilePreference)} className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm text-stone-100 focus:border-amber-500/50 focus:outline-none">
                  <option>Charcoal Riven Slate (Dark Charcoal / Black)</option>
                  <option>Vancouver Island Basalt (Deep Grey with Earth Tones)</option>
                  <option>Warm Sandstone / Buff Quartzite (Gold, Tan & Cream)</option>
                  <option>Blue-Grey Granite Ledgestone</option>
                  <option>Open to Trades Recommendation</option>
                </select>
              </div>
            )}
            {hasTimberFeature && (
              <div>
                <label className="text-[11px] text-stone-400 uppercase tracking-wider mb-2 block">Timber Stain & Wood Tone</label>
                <select value={timberTone} onChange={(e) => setTimberTone(e.target.value as TimberTone)} className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm text-stone-100 focus:border-amber-500/50 focus:outline-none">
                  <option>Natural Cedar</option>
                  <option>Deep Espresso Fir</option>
                  <option>Weathered Driftwood Grey</option>
                  <option>Clear Coat Douglas Fir</option>
                </select>
              </div>
            )}
          </div>
        </Section>
      )}

      {/* Location + Contact */}
      <Section title={`${(hasStoneFeature || hasTimberFeature) ? (isAuto ? '6' : '7') : (isAuto ? '5' : '6')}. Location & Contact`} icon={<MapPin size={14} className="text-amber-500" />}>
        <div className="space-y-3">
          <div>
            <label className="text-[11px] text-stone-400 uppercase tracking-wider">Service Area</label>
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

      {/* Generate — no pre-render estimate shown */}

      {/* Generate */}
      <button onClick={onGenerate} disabled={!canGenerate}
        className={`w-full py-4 rounded-2xl font-semibold text-sm flex items-center justify-center gap-2 transition ${canGenerate ? 'bg-amber-600 text-white hover:bg-amber-500 shadow-lg shadow-amber-600/20' : 'bg-[#21252D] text-stone-500 cursor-not-allowed border border-white/5'}`}>
        <><Wand2 size={18} /> Create Design</> <ArrowRight size={16} />
      </button>
      {!canGenerate && <p className="text-center text-[11px] text-stone-500 -mt-3">Upload a photo of your space, select a job, and enter your name and email to continue</p>}

      <div className="grid grid-cols-3 gap-2 pt-1">
        <TrustBadge icon={<MapPin size={16} />} label="Vancouver Island" />
        <TrustBadge icon={<ShieldCheck size={16} />} label="Your brief, reviewed by a mason" />
        <TrustBadge icon={<ImageIcon size={16} />} label="Your space photo kept as reference" />
      </div>
    </>
  );
};

// ============================================================ //
// GENERATING LOADER                                           //
// ============================================================ //

const GeneratingLoader: React.FC<{ messageIndex: number; messages: string[] }> = ({ messageIndex, messages }) => {
  const msg = messages[Math.min(messageIndex, messages.length - 1)] ?? 'Processing...';
  const isAudit = messageIndex >= 3;
  return (
    <div className="fixed inset-0 z-[60] flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#0B0C0E]/98 px-6 text-center backdrop-blur-xl">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(217,119,6,0.08),transparent_38%)]" />
      <div className="relative z-10 flex flex-col items-center">
        <div className="relative mb-8 flex h-20 w-20 items-center justify-center rounded-full border-2 border-amber-500/40 bg-black/60 shadow-[0_0_25px_rgba(217,119,6,0.2)] [perspective:900px]">
          <div className="brand-spinner flex h-10 w-10 items-center justify-center text-white">
            <STMonogram className="h-10 w-10" />
          </div>
        </div>
        <BrandLogo centered />
        <p className="brand-loading-copy mt-7 font-serif text-lg text-stone-200">{isAudit ? 'Auditing project specs...' : 'Forging 3D materials...'}</p>
        <p className="mt-2 max-w-xs text-xs leading-relaxed text-[#A0A5B1]">{msg}</p>
        <div className="mt-8 h-1.5 w-56 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-gradient-to-r from-amber-600 to-amber-400 transition-all duration-1000" style={{ width: `${Math.min((messageIndex + 1) / messages.length * 100, 95)}%` }} />
        </div>
        <p className="mt-4 text-[10px] uppercase tracking-[0.22em] text-stone-600">Stone &amp; Timber verification desk</p>
      </div>
    </div>
  );
};

// ============================================================ //
// CONCEPT REVEAL — Synchronized delivery                       //
// ============================================================ //

interface ConceptRevealProps {
  photo: string | null; transformedImage: string | null; imageAspectRatio: number | null;
  sliderPos: number; setSliderPos: (n: number) => void;
  verification: VerificationResult | null;
  craftMode: CraftMode;
  craft: Craft; projectType: ProjectType;
  selectedJobs: JobType[];
  stone: StoneType; pavingType: PavingType; kitchenLayout: KitchenLayout; countertopType: CountertopType;
  mantel: MantelType; hearth: HearthType; timberType: TimberType; colorProfile: ColorProfile;
  crossCraftAddOn: CrossCraftAddOn; budget: BudgetTier;
  stoneProfile: StoneProfilePreference; timberTone: TimberTone;
  onSubmit: () => void;
  canSubmit: boolean;
  submitBusy: boolean;
  submitError: string | null;
  clientName: string; setClientName: (n: string) => void;
  clientEmail: string; setClientEmail: (e: string) => void;
}

const ConceptReveal: React.FC<ConceptRevealProps> = ({
  photo, transformedImage, imageAspectRatio, sliderPos, setSliderPos,
  verification, craftMode,
  craft, selectedJobs,
  stone, pavingType, countertopType, mantel, hearth, timberType, crossCraftAddOn, budget, stoneProfile, timberTone, onSubmit,
  canSubmit, submitBusy, submitError, clientName, setClientName, clientEmail, setClientEmail,
}) => {
  const chips: string[] = [craftModeLabel(craftMode), budgetTierLabel(budget), ...selectedJobs.map((j) => jobTypeLabel(j))];
  if (selectedJobs.some((job) => job !== 'pergola')) chips.push(stoneProfile);
  if (selectedJobs.includes('pergola')) chips.push(timberTone);
  if (craft === 'stone') {
    if (selectedJobs.includes('patio')) chips.push(pavingType);
    if (selectedJobs.includes('outdoor_kitchen')) { chips.push(stone); chips.push(countertopType); }
    if (selectedJobs.includes('fireplace')) { chips.push(stone); chips.push(mantel); chips.push(hearth); }
    if (crossCraftAddOn === 'timber_pergola') chips.push(`${timberType} Pergola`);
  } else {
    chips.push(timberType);
    if (crossCraftAddOn === 'stone_wraps') chips.push(`${stone} Post Wraps`);
  }

  const tierInfo = getDynamicBudgetTiers(selectedJobs).find((t) => t.id === budget);

  return (
    <>
      <div className="flex items-center gap-2 text-center justify-center pt-2">
        <CheckCircle2 size={18} className="text-emerald-400" />
        <h2 className="font-serif text-xl font-bold text-stone-100">Your 3D Concept Is Ready</h2>
      </div>
      <p className="text-center text-xs text-stone-400 -mt-2">Verified by AI Critic • Drag the slider to compare</p>

      {/* Verification badge */}
      {verification && (
        <div className={`rounded-2xl p-3.5 border flex items-start gap-2.5 ${verification.passed ? 'bg-emerald-950/30 border-emerald-600/30' : 'bg-amber-950/30 border-amber-600/30'}`}>
          {verification.passed ? <ShieldCheck size={18} className="text-emerald-400 shrink-0 mt-0.5" /> : <AlertCircle size={18} className="text-amber-400 shrink-0 mt-0.5" />}
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${verification.passed ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'}`}>
                {verification.passed ? 'Critic Passed' : 'Auto-Corrected'}
              </span>
              {verification.regenerated && <span className="text-[10px] bg-amber-500/15 text-amber-300 px-2 py-0.5 rounded-full font-medium flex items-center gap-0.5"><ScanLine size={9} /> Re-generated</span>}
            </div>
            <p className="text-[11px] text-stone-300 mt-1.5 leading-relaxed">{verification.critique}</p>
            {verification.lineItems.length > 0 && (
              <div className="mt-2 flex items-center gap-1 text-[10px] text-emerald-300">
                <Eye size={11} /> Image-audited: {verification.lineItems.length} line items measured from render
              </div>
            )}
          </div>
        </div>
      )}

      {/* Before/After slider */}
      <div className="bg-[#121316] rounded-3xl p-4 border border-white/10 shadow-xl space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-stone-200 flex items-center gap-1.5"><Sparkles size={16} className="text-amber-500" /> Before / After Transformation</h3>
            <p className="text-[11px] text-stone-400">Drag the center handle to compare</p>
          </div>
          <span className="text-[10px] bg-white/5 border border-white/10 text-stone-300 px-2 py-1 rounded-full">AI Rendered</span>
        </div>
        <BeforeAfterSlider originalPhoto={photo ?? ''} transformedImage={transformedImage ?? ''} sliderPos={sliderPos} setSliderPos={setSliderPos} aspectRatio={imageAspectRatio} />
      </div>

      {/* Design spec chips */}
      <div className="bg-[#121316] rounded-2xl p-4 border border-white/10 space-y-2">
        <h4 className="text-[11px] text-stone-400 uppercase tracking-wider">Design Spec</h4>
        <div className="flex flex-wrap gap-1.5">
          {chips.map((c, i) => (<Chip key={i} label={c} icon={i === 0 ? <HammerIcon size={10} /> : undefined} />))}
        </div>
      </div>

      {/* Scope Confirmation Card — NO algorithm estimate shown to homeowner */}
      <div className="bg-gradient-to-br from-emerald-950/30 to-[#121316] rounded-3xl p-1 border border-emerald-500/20">
        <div className="bg-[#121316] rounded-[20px] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck size={20} className="text-emerald-400" />
            <span className="text-[10px] bg-emerald-500/20 text-emerald-300 font-bold uppercase tracking-wider px-2.5 py-1 rounded-full">Verified Architectural Scope</span>
          </div>
          <div>
            <h3 className="font-serif text-lg font-bold text-stone-100">Concept Generated Within Your Selected Budget Tier</h3>
            <p className="text-xs text-stone-400 mt-2 leading-relaxed">
              This 3D design has been optimized for your space within your{' '}
              <span className="text-emerald-300 font-medium">{tierInfo ? `${tierInfo.label} (${tierInfo.range})` : 'selected tier'}</span>{' '}
              scope. Submit your concept to receive an itemized, confirmed bid from verified local trades professionals.
            </p>
          </div>
        </div>
      </div>

      <div className="bg-[#121316] rounded-2xl p-4 border border-white/10 space-y-3">
        <h4 className="text-[11px] text-stone-400 uppercase tracking-wider">Confirm your contact</h4>
        <input value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Your full name"
          className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-2.5 text-sm text-stone-100 focus:border-amber-500/50 focus:outline-none" />
        <input value={clientEmail} onChange={(e) => setClientEmail(e.target.value)} type="email" placeholder="you@email.com"
          className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-2.5 text-sm text-stone-100 focus:border-amber-500/50 focus:outline-none" />
        <p className="text-[11px] text-stone-500">A phone number is optional until a deposit is paid. Your uploaded photo of the space is kept as the reference for this brief.</p>
      </div>

      {/* Request Verified Trades Bid */}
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
        Start Over with New Design
      </button>
    </>
  );
};

// ============================================================ //
// SUBMITTED STATUS CARD                                       //
// ============================================================ //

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
      <h4 className="text-sm font-semibold text-stone-200 mb-1">Project Specs</h4>
      <SpecRow label="Design Mode" value="Design For Me" />
      <SpecRow label="Craft Mode" value={craftModeLabel(lead.craftMode)} />
      {lead.selectedJobs && lead.selectedJobs.length > 0 && <SpecRow label="Jobs" value={lead.selectedJobs.map((j) => jobTypeLabel(j)).join(', ')} />}
      <SpecRow label="Craft" value={lead.craft === 'stone' ? 'Stone Craft' : 'Timber Craft'} />
      <SpecRow label="Project Type" value={projectTypeLabel(lead.projectType)} />
      {lead.projectType === 'patio' && <SpecRow label="Paving Stone" value={lead.pavingType} />}
      {lead.projectType === 'outdoor_kitchen' && <SpecRow label="Stone Veneer" value={lead.stoneStyle} />}
      {lead.projectType === 'outdoor_kitchen' && <SpecRow label="Kitchen Layout" value={lead.kitchenLayout} />}
      {lead.projectType === 'outdoor_kitchen' && <SpecRow label="Countertop" value={lead.countertopType} />}
      {(lead.projectType === 'fireplace' || lead.projectType === 'retaining_wall') && <SpecRow label="Stone" value={lead.stoneStyle} />}
      {lead.projectType === 'fireplace' && <SpecRow label="Mantel" value={lead.mantelType} />}
      {lead.projectType === 'fireplace' && <SpecRow label="Hearth" value={lead.hearthType} />}
      {lead.craft === 'timber' && <SpecRow label="Timber" value={lead.timberType} />}
      {lead.crossCraftAddOn !== 'none' && <SpecRow label="Cross-Craft Add-On" value={crossCraftLabel(lead.crossCraftAddOn)} />}
      {(lead.projectType !== 'patio' && lead.projectType !== 'outdoor_kitchen') && <SpecRow label="Color Profile" value={lead.colorProfile} />}
      <SpecRow label="Location" value={lead.location} />
      <SpecRow label="Budget Tier" value={budgetTierLabel(lead.budget)} />
      {lead.verification && <SpecRow label="AI Verification" value={lead.verification.passed ? 'Passed' : 'Auto-corrected'} />}
      {lead.estimate.audited && <SpecRow label="Estimate Type" value="Image-Audited" />}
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

// ============================================================ //
// BEFORE / AFTER SLIDER (aspect-ratio aware)                 //
// ============================================================ //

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
        <img src={transformedImage} alt="AI transformed" className="absolute inset-0 w-full h-full object-contain" />
        <img src={originalPhoto} alt="Original" className="absolute inset-0 w-full h-full object-contain"
          style={{ clipPath: `polygon(0 0, ${pos}% 0, ${pos}% 100%, 0 100%)`, WebkitClipPath: `polygon(0 0, ${pos}% 0, ${pos}% 100%, 0 100%)` }} />
        <div className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_10px_rgba(255,255,255,0.8)] pointer-events-none" style={{ left: `${pos}%` }}>
          <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-8 rounded-full bg-stone-900 border-2 border-white flex items-center justify-center shadow-lg"><Sliders size={14} className="text-white" /></div>
        </div>
        <input type="range" min="0" max="100" value={pos} onChange={(e) => setPos(Number(e.target.value))} className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize z-10" />
        <span className="absolute bottom-2 left-2 text-[10px] bg-black/60 backdrop-blur-md px-2 py-0.5 rounded text-stone-300 pointer-events-none">Original</span>
        <span className="absolute bottom-2 right-2 text-[10px] bg-black/60 backdrop-blur-md px-2 py-0.5 rounded text-amber-300 pointer-events-none">AI Transform</span>
      </div>
    </div>
  );
};

// ============================================================ //
// TRADES LEAD CARD                                             //
// ============================================================ //

// ============================================================ //
// TRADES ESTIMATING DESK — Pre-filled interactive bid calculator //
// ============================================================ //

const MasonLeadCard: React.FC<{ lead: Lead; onClaim: (id: string, bid: MasonBid) => void }> = ({ lead, onClaim }) => {
  const [expanded, setExpanded] = useState(lead.status === 'pending_mason');
  const [crewDayRate, setCrewDayRate] = useState(lead.masonBid?.crewDayRate ?? 1000);
  const [estimatedDays, setEstimatedDays] = useState(lead.masonBid?.estimatedDays ?? 5);
  const [rawMaterialCosts, setRawMaterialCosts] = useState(lead.masonBid?.rawMaterialCosts ?? lead.estimate.materials);
  const [equipmentDisposal, setEquipmentDisposal] = useState(lead.masonBid?.equipmentDisposal ?? 0);

  const contractorNet = Math.max(0, Math.round(crewDayRate * estimatedDays + rawMaterialCosts + equipmentDisposal));
  const clientTotal = calculateClientTotal(contractorNet);
  const [budgetMinimum, budgetMaximum] = dynamicBudgetRange(lead.budget, lead.selectedJobs ?? []);
  const budgetValid = clientTotal >= budgetMinimum && clientTotal <= budgetMaximum;
  const tierInfo = getDynamicBudgetTiers(lead.selectedJobs ?? []).find((t) => t.id === lead.budget);

  const resetToAI = () => {
    setCrewDayRate(1000);
    setEstimatedDays(5);
    setRawMaterialCosts(Math.round(lead.estimate.materials));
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

  const craftLabel = lead.craft === 'stone' ? 'Stone Craft' : 'Timber Craft';
  const craftColor = lead.craft === 'stone' ? 'text-amber-400 bg-amber-600/15' : 'text-emerald-400 bg-emerald-600/15';

  return (
    <div className="bg-[#121316] rounded-3xl border border-white/10 overflow-hidden">
      <div className="bg-[#21252D] px-4 py-2.5 flex items-center gap-2 border-b border-white/5">
        <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium flex items-center gap-1 ${craftColor}`}>
          {lead.craft === 'stone' ? <Mountain size={11} /> : <TreePine size={11} />} {craftLabel}
        </span>
        <span className="text-[10px] text-stone-500">{projectTypeLabel(lead.projectType)}</span>
        {lead.designMode === 'auto' && <span className="text-[10px] bg-amber-500/15 text-amber-300 px-1.5 py-0.5 rounded-full font-medium flex items-center gap-0.5"><Wand2 size={9} /> Auto</span>}
        {lead.estimate.audited && <span className="text-[10px] bg-emerald-500/15 text-emerald-300 px-1.5 py-0.5 rounded-full font-medium flex items-center gap-0.5"><ScanLine size={9} /> Audited</span>}
        <span className="ml-auto text-[10px] text-stone-500">{budgetTierLabel(lead.budget)}</span>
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
          <SpecRow label="Project Type" value={projectTypeLabel(lead.projectType)} />
          {lead.selectedJobs && lead.selectedJobs.length > 0 && <SpecRow label="Jobs" value={lead.selectedJobs.map((j) => jobTypeLabel(j)).join(', ')} />}
          {lead.projectType === 'patio' && <SpecRow label="Paving" value={lead.pavingType} />}
          {lead.projectType === 'outdoor_kitchen' && <SpecRow label="Stone" value={lead.stoneStyle} />}
          {(lead.projectType === 'fireplace' || lead.projectType === 'retaining_wall') && <SpecRow label="Stone" value={lead.stoneStyle} />}
          {lead.projectType === 'fireplace' && <SpecRow label="Mantel" value={lead.mantelType} />}
          {lead.craft === 'timber' && <SpecRow label="Timber" value={lead.timberType} />}
          {lead.crossCraftAddOn !== 'none' && <SpecRow label="Add-On" value={crossCraftLabel(lead.crossCraftAddOn)} />}
          {tierInfo && <SpecRow label="Budget Tier" value={`${tierInfo.label} (${tierInfo.range})`} />}
          {lead.notes && <SpecRow label="Client Notes" value={lead.notes} />}
          {lead.verification && <SpecRow label="AI Verification" value={lead.verification.passed ? 'Passed' : 'Auto-corrected'} />}
        </div>

        {expanded && lead.status === 'pending_mason' && (
          <div className="bg-gradient-to-br from-amber-950/20 to-[#121316] rounded-2xl p-1 border border-amber-500/20">
            <div className="bg-[#121316] rounded-[16px] p-4 space-y-4">
              {/* Header */}
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-stone-200 flex items-center gap-1.5"><Calculator size={16} className="text-amber-500" /> Smart Estimate Calculator</h4>
                <button onClick={resetToAI} className="text-[10px] bg-amber-500/15 text-amber-300 px-2.5 py-1 rounded-lg font-medium flex items-center gap-1 hover:bg-amber-500/25 transition">
                  <Sparkles size={10} /> Reset to AI
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <EstimatorInput label="Crew Day Rate ($)" value={crewDayRate} min={0} onChange={setCrewDayRate} hint="2-person crew rate" />
                <EstimatorInput label="Estimated Days to Complete" value={estimatedDays} min={1} onChange={setEstimatedDays} hint="Working days" />
                <EstimatorInput label="Raw Material Costs ($)" value={rawMaterialCosts} min={0} onChange={setRawMaterialCosts} hint="Pavers, veneer, caps, BBQ unit" />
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

              {!budgetValid && <p className="text-xs text-red-300 bg-red-950/40 border border-red-500/30 rounded-xl p-3">Customer bid must remain between ${budgetMinimum.toLocaleString()} and ${budgetMaximum.toLocaleString()} for this budget tier.</p>}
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

// ============================================================ //
// SHARED UI COMPONENTS                                        //
// ============================================================ //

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
  <div className="flex justify-between items-center text-[11px]">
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

// ============================================================ //
// HELPERS                                                     //
// ============================================================ //

function crossCraftLabel(addOn: CrossCraftAddOn): string {
  switch (addOn) {
    case 'timber_mantel': return 'Timber Mantel';
    case 'timber_pergola': return 'Timber Pergola';
    case 'stone_wraps': return 'Stone Post Wraps';
    default: return 'None';
  }
}
