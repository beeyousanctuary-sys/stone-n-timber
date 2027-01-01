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
  type JobType,
  type StoneJob,
  type TimberAccent,
  type StoneType,
  type ProjectScope,
  type SizeBand,
  type PaletteId,
  type ComfortBudget,
  type KitchenLayout,
  type CountertopType,
  type MantelType,
  type HearthType,
  type TimberType,
  type TimberTone,
  type LeadStatus,
  type Estimate,
  type ProjectSetting,
  type CeilingHeight,
  type IndoorStoneStyle,
  type HearthKind,
  type FireboxKind,
  type MantelStyle,
  type VerificationResult,
  type MasonBid,
  type CrossCraftAddOn,
  calculateEstimate,
  budgetTierForRange,
  leadBudgetWindow,
  formatRange,
  formatClientEstimateRange,
  clientEstimateHigh,
  ESTIMATE_DISCLAIMER,
  ESTIMATE_DISCLAIMER_INDOOR,
  ESTIMATE_RANGE_NOTE,
  LAWN_ILLUSTRATION_NOTE,
  INDOOR_SCOPE_NOTE,
  INDOOR_CLEARANCE_NOTE,
  INDOOR_PREP_NOTE,
  stonesForIndoorStyle,
  tradeSplitLines,
  calculateClientTotal,
  commissionForQuote,
  STONE_JOBS,
  TIMBER_ACCENTS,
  SIZE_OPTIONS,
  stonesForJob,
  KITCHEN_INSERTS_NOTE,
  stoneRate,
  scopeFromBand,
  projectsForSetting,
  accentsForSetting,
  sqftForSteps,
  stepCountOf,
  sqftForWall,
  sqftForBeds,
  sqftForKitchen,
  PALETTES,
  COMFORT_BUDGETS,
  stoneForPalette,
  paletteLabel,
  colorProfileForPalette,
  comfortBudgetLabel,
  fitToBudget,
  shrinkToBudget,
  changesVersus,
  comfortBudgetCap,
  budgetThatCovers,
  MANTEL_OPTIONS,
  HEARTH_OPTIONS,
  kitchenLayoutForLength,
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
import { BUILDER_CONFIRMS_PRICE, HIGHER_COST_NOTE, ROUGH_CONCEPT_NOTE, notesNeedCustomReview } from '@/lib/customReview';
import { VENEER_WALL_PREP_NOTE } from '@/lib/houseVeneer';
import { ConceptDisclaimer } from './ConceptDisclaimer';
import { FeedbackPrompt } from './FeedbackPrompt';
import { defaultTimberSize, displayOutdoorTimber, isTimberItem, timberSizeSummary, type TimberItemId, type TimberSizeChoice } from '@/lib/timberSizes';
import { loadLeads, addLead, updateLeadInStorage } from '@/lib/storage';
import { featureLimitState } from '@/lib/featureLimits';
import { transformRoomImage } from '@/services/geminiImage';
import { BrandLogo, STMonogram } from '@/components/BrandLogo';
import { HomeownerForm } from '@/components/HomeownerForm';
import { AdminSourcesPage } from '@/components/AdminSourcesPage';
import { AdminHome, AdminLeadPage, CarpenterQuotePage, ConnectPage, ProjectPage, QuotePage } from '@/components/QuoteFlowPages';
import { quoteWorkflow } from '@/services/quoteApi';
import { designShareUrl, DESIGN_SHARE_TEXT } from '@/lib/shareDesign';
import { DIRECT_PAY_NOTE, isAdminEmail, PROJECT_DEPOSIT_LINE, validContactEmail } from '@/lib/quoteFlow';
import { clearAuthReturn, destinationAfterAuth, establishSession, hasAuthCallback, peekAuthReturn } from '@/lib/authCallback';
import type { Session } from '@supabase/supabase-js';
import { EmailSignIn } from '@/components/EmailSignIn';
import { clientDisplayName, designReadinessMessage, isContactReady, isValidEmail } from '@/lib/validation';
import { isStaffRole, isSupabaseConfigured, supabase } from '@/lib/supabase';
import { markInternalVisitor } from '@/lib/internalVisitor';
import { recordBriefStart, recordLandingVisit } from '@/lib/recordAdVisit';
import { designChoiceSummary, markBriefDraftSubmitted, saveBriefDraft } from '@/lib/briefDraft';
import { recordBriefStep } from '@/lib/briefSteps';
import { submitLeadToServer } from '@/services/submitLead';
import { fetchPartnerLeads, updatePartnerLead } from '@/services/partnerLeads';
import { formatCadFromCents } from '@/lib/commissionMath';
import { reviewPhoto, sharpnessScore } from '@/lib/photoCheck';
import { DAILY_DESIGN_LIMIT_COPY, isDailyDesignLimit, SOFT_NUDGE_AFTER, SOFT_NUDGE_COPY } from '@/lib/designLimit';
import { bumpDesignTotal, designTotalFor, isToday, loadTodaysDesigns, saveTodaysDesigns, DESIGNS_PER_DAY, type DesignEntry } from '@/lib/designGallery';
import { paletteMaterialCopy } from '../../supabase/functions/gemini-transform/stoneColour';
import { STEPS_OMITTED_CLIENT_NOTE, STEPS_OMITTED_TRADES_NOTE } from '../../supabase/functions/gemini-transform/stepPlacement';

const LOCATION_OPTIONS = [
  'Victoria / Oak Bay',
  'Saanich / Peninsula',
  'Westshore / Langford',
  'Sooke',
  'Cowichan / Duncan',
  'Nanaimo',
  'Other Vancouver Island',
];

const MASON = {
  name: 'Your mason',
  company: 'Stone & Timber',
};

function buildLoaderMessages(jobLabel: string, indoor: boolean): string[] {
  if (indoor) {
    return [
      'Reading the fireplace in your photo...',
      `Placing the ${jobLabel}...`,
      'Keeping the stone to the size and place you asked for...',
      'Leaving the room as it is...',
      'Preparing your design concept...',
    ];
  }
  return [
    'Reading the yard in your photo...',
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

type HomeownerStep = 'form' | 'generating' | 'concept' | 'walkthrough' | 'submitted';

export const StoneAndTimberApp: React.FC = () => {
  const [activePortal, setActivePortal] = useState<'homeowner' | 'mason'>('homeowner');
  const [craftMode, setCraftMode] = useState<Exclude<CraftMode, 'timber'>>('stone');
  const [setting, setSetting] = useState<ProjectSetting>('outdoor');
  const [palette, setPalette] = useState<PaletteId>('dark');
  const [comfortBudget, setComfortBudget] = useState<ComfortBudget>('to30');
  const [projects, setProjects] = useState<ProjectScope[]>(() => {
    const scope = scopeFromBand('patio', 'm');
    return [{ ...scope, stone: stoneForPalette('patio', 'dark', 'to30') }];
  });
  const [timberAccents, setTimberAccents] = useState<TimberAccent[]>([]);
  const [privacyScreenLf, setPrivacyScreenLf] = useState(16);
  const [timberStepCount, setTimberStepCount] = useState(4);
  const [timberSizes, setTimberSizes] = useState<Partial<Record<TimberItemId, TimberSizeChoice>>>({});
  const [ceiling, setCeiling] = useState<CeilingHeight>('9');
  const [stoneStyle, setStoneStyle] = useState<IndoorStoneStyle>('stacked');
  const [hearthKind, setHearthKind] = useState<HearthKind>('flush');
  const [firebox, setFirebox] = useState<FireboxKind>('unsure');
  const [existingFire, setExistingFire] = useState(true);
  const [mantelStyle, setMantelStyle] = useState<MantelStyle>('live_edge');
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoWarning, setPhotoWarning] = useState<string | null>(null);
  const [holdSelections, setHoldSelections] = useState(false);
  const [layoutPreview] = useState(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('preview') === 'concept');
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [sharedVisit] = useState(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('design') === 'yours');
  // The layout follows the kitchen island length picked in the size step.
  const kitchenLayout: KitchenLayout = kitchenLayoutForLength(projects.find((project) => project.job === 'outdoor_kitchen')?.lengthFt);
  const [countertopType, setCountertopType] = useState<CountertopType>('Flamed Black Granite');
  const [mantel, setMantel] = useState<MantelType>('Live-Edge Western Red Cedar');
  const [hearth, setHearth] = useState<HearthType>('Flamed Black Basalt Slab');
  const [timberType, setTimberType] = useState<TimberType>('Western Red Cedar');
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
  const [atDesignLimit, setAtDesignLimit] = useState(false);
  const [designs, setDesigns] = useState<DesignEntry[]>([]);
  const [activeDesignId, setActiveDesignId] = useState<string | null>(null);
  const [designTotal, setDesignTotal] = useState(0);
  const [submitBusy, setSubmitBusy] = useState(false);
  const [isStaff, setIsStaff] = useState(false);
  const [staffEmail, setStaffEmail] = useState<string | null>(null);
  const [staffRole, setStaffRole] = useState<string | null>(null);
  const [revisionToken] = useState(() => (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('revise') : null));
  const [revisionCap, setRevisionCap] = useState<number | null>(() => (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('revise') === 'preview' ? 32000 : null));
  const [revisionSent, setRevisionSent] = useState(false);
  const [authChecking, setAuthChecking] = useState(true);
  const [signingIn, setSigningIn] = useState(() => typeof window !== 'undefined' && hasAuthCallback(window.location.href));
  const arrivedWithCallback = useRef(typeof window !== 'undefined' && hasAuthCallback(window.location.href));
  const [path, setPath] = useState(() => (typeof window !== 'undefined' ? window.location.pathname : '/'));

  const fileInputRef = useRef<HTMLInputElement>(null);
  const loaderTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const pricedProjects = projectsForSetting(projects, setting);
  const pricedAccents = accentsForSetting(timberAccents, setting);
  const fallbackJob = setting === 'indoor' ? 'indoor_fireplace' : 'patio';
  const fallbackBudget = setting === 'outdoor' && comfortBudget === 'to10' ? 'to15' : comfortBudget;
  const activeProjects = pricedProjects.length > 0
    ? pricedProjects
    : [{ ...scopeFromBand(fallbackJob, 'm'), stone: stoneForPalette(fallbackJob, palette, fallbackBudget) }];
  const primary = activeProjects[0];
  const selectedJobs: JobType[] = craftMode === 'harmony'
    ? [...activeProjects.map((project) => project.job), ...pricedAccents]
    : activeProjects.map((project) => project.job);
  const crossCraftAddOn: CrossCraftAddOn = timberAccents.includes('pergola') ? 'timber_pergola' : 'none';
  const leadStone = primary?.stone ?? 'BC Basalt Flagstone';

  const estimate = useMemo(() => calculateEstimate({
    craft: 'stone',
    projectType: primary?.job ?? 'patio',
    selectedJobs,
    stone: leadStone,
    pavingType: leadStone,
    kitchenLayout,
    countertopType,
    mantel,
    hearth,
    timberType,
    budget: 'tier2',
    crossCraftAddOn,
    projectSqft: activeProjects.reduce((sum, project) => sum + project.sqft, 0),
    projects: activeProjects,
    timberAccents: craftMode === 'harmony' ? pricedAccents : [],
    privacyScreenLf,
    timberStepCount,
    timberSizes,
    indoorStyle: setting === 'indoor' ? stoneStyle : undefined,
    hearthKind: setting === 'indoor' ? hearthKind : undefined,
    mantelStyle: setting === 'indoor' ? mantelStyle : undefined,
  }), [primary, selectedJobs, leadStone, kitchenLayout, countertopType, mantel, hearth, timberType, crossCraftAddOn, activeProjects, pricedAccents, craftMode, privacyScreenLf, timberStepCount, timberSizes, setting, stoneStyle, hearthKind, mantelStyle]);

  useEffect(() => { void loadLeads().then(setLeads); }, []);
  useEffect(() => { void recordLandingVisit(); }, []);
  useEffect(() => {
    if (!path.startsWith('/admin')) return;
    if (isAdminEmail(staffEmail, import.meta.env.VITE_ADMIN_EMAILS ?? '', staffRole)) markInternalVisitor();
  }, [path, staffEmail, staffRole]);
  useEffect(() => { void loadTodaysDesigns().then((rows) => setDesigns((current) => (current.length > 0 ? current : rows))); }, []);
  useEffect(() => { setDesignTotal(designTotalFor(clientEmail)); }, [clientEmail]);

  useEffect(() => {
    setProjects((prev) => {
      const next = projectsForSetting(prev, setting);
      if (next.length === 0) {
        const job = setting === 'indoor' ? 'indoor_fireplace' : 'patio';
        const budget = setting === 'outdoor' && comfortBudget === 'to10' ? 'to15' : comfortBudget;
        return [{ ...scopeFromBand(job, 'm'), stone: stoneForPalette(job, palette, budget) }];
      }
      return next.length === prev.length ? prev : next;
    });
    setTimberAccents((prev) => {
      const next = accentsForSetting(prev, setting);
      return next.length === prev.length ? prev : next;
    });
  }, [setting, palette, comfortBudget]);

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    if (!supabase) {
      setAuthChecking(false);
      setSigningIn(false);
      return;
    }
    const client = supabase;
    let cancel = false;
    const apply = (session: Session | null) => {
      const role = session?.user.app_metadata?.role;
      setIsStaff(isStaffRole(role));
      setStaffRole(typeof role === 'string' ? role : null);
      setStaffEmail(session?.user.email ?? null);
    };
    void (async () => {
      const { session } = await establishSession(client);
      if (cancel) return;
      apply(session);
      const role = typeof session?.user.app_metadata?.role === 'string' ? session.user.app_metadata.role : null;
      const next = destinationAfterAuth({
        path: window.location.pathname,
        hadCallback: arrivedWithCallback.current,
        isAdmin: isAdminEmail(session?.user.email, import.meta.env.VITE_ADMIN_EMAILS ?? '', role),
        isStaff: isStaffRole(role),
        remembered: peekAuthReturn(),
      });
      clearAuthReturn();
      if (next && next !== window.location.pathname) {
        window.location.replace(next);
        return;
      }
      if (!cancel) {
        setAuthChecking(false);
        setSigningIn(false);
      }
    })();
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      if (!cancel) apply(session);
    });
    return () => {
      cancel = true;
      data.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!revisionToken || revisionToken === 'preview') return;
    void quoteWorkflow<{ lead: { quoteCents?: number }; brief?: { projects?: ProjectScope[]; timberAccents?: TimberAccent[]; palette?: PaletteId; comfortBudget?: ComfortBudget; setting?: ProjectSetting; notes?: string } }>('projectGet', { token: revisionToken }).then((payload) => {
      if (payload.lead.quoteCents) setRevisionCap(payload.lead.quoteCents / 100);
      const brief = payload.brief;
      if (!brief) return;
      if (Array.isArray(brief.projects) && brief.projects.length > 0) setProjects(brief.projects);
      if (Array.isArray(brief.timberAccents)) setTimberAccents(brief.timberAccents);
      if (brief.palette) setPalette(brief.palette);
      if (brief.comfortBudget) setComfortBudget(brief.comfortBudget);
      if (brief.setting) setSetting(brief.setting);
      if (typeof brief.notes === 'string') setNotes(brief.notes);
    }).catch(() => undefined);
  }, [revisionToken]);

  useEffect(() => {
    if (submittedLead) {
      const updated = leads.find((lead) => lead.id === submittedLead.id);
      if (updated && updated.status !== submittedLead.status) setSubmittedLead(updated);
    }
  }, [leads, submittedLead]);

  useEffect(() => () => { if (loaderTimerRef.current) clearInterval(loaderTimerRef.current); }, []);

  useEffect(() => {
    if (holdSelections) return;
    setProjects((prev) => prev.map((project) => {
      if (project.stoneLocked) return project;
      if (project.job === 'indoor_fireplace') {
        const allowed = stonesForIndoorStyle(stoneStyle);
        return { ...project, stone: allowed.includes(project.stone) ? project.stone : allowed[0] };
      }
      return { ...project, stone: stoneForPalette(project.job, palette, comfortBudget) };
    }));
  }, [palette, comfortBudget, holdSelections, stoneStyle]);

  const handlePhotoSelect = (file: File) => {
    if (!file.type.startsWith('image/')) return;
    setPhotoError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const sampleW = 48;
        const sampleH = 32;
        canvas.width = sampleW;
        canvas.height = sampleH;
        const ctx = canvas.getContext('2d');
        let sharpness = 20;
        if (ctx) {
          ctx.drawImage(img, 0, 0, sampleW, sampleH);
          const data = ctx.getImageData(0, 0, sampleW, sampleH).data;
          sharpness = sharpnessScore(data, sampleW, sampleH);
        }
        const review = reviewPhoto(img.naturalWidth, img.naturalHeight, sharpness);
        if (review.blocked) {
          setPhoto(null);
          setPhotoError(review.blocked);
          setPhotoWarning(null);
          return;
        }
        setPhoto(dataUrl);
        setPhotoError(null);
        setPhotoWarning(review.warning);
        setImageAspectRatio(img.naturalWidth / img.naturalHeight);
        recordBriefStep('photo_uploaded');
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) handlePhotoSelect(file);
  };

  const chooseSetting = (next: ProjectSetting) => {
    if (next === setting) return;
    setHoldSelections(false);
    setSetting(next);
    setTimberAccents([]);
    const nextBudget = next === 'outdoor' && comfortBudget === 'to10' ? 'to15' as const : comfortBudget;
    if (nextBudget !== comfortBudget) setComfortBudget(nextBudget);
    const job = next === 'indoor' ? 'indoor_fireplace' as const : 'patio' as const;
    setProjects([{ ...scopeFromBand(job, 'm'), stone: stoneForPalette(job, palette, nextBudget) }]);
    recordBriefStep('project_picked');
  };

  const toggleProject = (job: StoneJob) => {
    setHoldSelections(false);
    const selected = projects.some((project) => project.job === job);
    const blocked = !selected && featureLimitState(projects.length, craftMode === 'harmony' ? pricedAccents.length : 0).blockStone;
    if (!selected && !blocked) recordBriefStep('project_picked');
    setProjects((prev) => {
      if (prev.some((project) => project.job === job)) return prev.filter((project) => project.job !== job);
      if (featureLimitState(prev.length, craftMode === 'harmony' ? pricedAccents.length : 0).blockStone) return prev;
      const scope = scopeFromBand(job, 'm');
      return [...prev, { ...scope, stone: stoneForPalette(job, palette, comfortBudget) }];
    });
  };

  const updateProject = (job: StoneJob, patch: Partial<ProjectScope>) => {
    setHoldSelections(false);
    recordBriefStep('project_picked');
    setProjects((prev) => prev.map((project) => project.job === job ? { ...project, ...patch } : project));
  };

  const setTimberSize = (id: TimberItemId, size: TimberSizeChoice) => {
    setHoldSelections(false);
    setTimberSizes((prev) => ({ ...prev, [id]: size }));
    if (id === 'privacy_screen' && size.lengthFt) setPrivacyScreenLf(size.lengthFt);
    if (id === 'timber_steps' && size.count) setTimberStepCount(size.count);
  };

  const toggleAccent = (accent: TimberAccent) => {
    setHoldSelections(false);
    setTimberAccents((prev) => {
      if (prev.includes(accent)) return prev.filter((item) => item !== accent);
      if (featureLimitState(projects.length, accentsForSetting(prev, setting).length).blockTimber) return prev;
      return [...prev, accent];
    });
    if (isTimberItem(accent)) {
      setTimberSizes((prev) => prev[accent] ? prev : { ...prev, [accent]: defaultTimberSize(accent) });
      const size = defaultTimberSize(accent);
      if (accent === 'privacy_screen' && size.lengthFt) setPrivacyScreenLf(size.lengthFt);
      if (accent === 'timber_steps' && size.count) setTimberStepCount(size.count);
    }
  };

  const activeAccents = craftMode === 'harmony' ? pricedAccents : [];
  const fit = useMemo(() => fitToBudget({
    craft: 'stone',
    projectType: primary?.job ?? 'patio',
    selectedJobs: projects.map((project) => project.job),
    stone: leadStone,
    pavingType: leadStone,
    kitchenLayout,
    countertopType,
    mantel,
    hearth,
    timberType,
    budget: 'tier2',
    crossCraftAddOn,
    projectSqft: activeProjects.reduce((sum, project) => sum + project.sqft, 0),
    projects: activeProjects,
    timberAccents: activeAccents,
    privacyScreenLf,
    timberStepCount,
    timberSizes,
    indoorStyle: setting === 'indoor' ? stoneStyle : undefined,
    hearthKind: setting === 'indoor' ? hearthKind : undefined,
    mantelStyle: setting === 'indoor' ? mantelStyle : undefined,
  }, palette, comfortBudget), [primary, leadStone, activeProjects, kitchenLayout, countertopType, mantel, hearth, timberType, crossCraftAddOn, activeAccents, privacyScreenLf, timberStepCount, timberSizes, palette, comfortBudget, setting, stoneStyle, hearthKind, mantelStyle]);

  const shrink = useMemo(() => shrinkToBudget({
    craft: 'stone',
    projectType: primary?.job ?? 'patio',
    selectedJobs: activeProjects.map((project) => project.job),
    stone: leadStone,
    pavingType: leadStone,
    kitchenLayout,
    countertopType,
    mantel,
    hearth,
    timberType,
    budget: 'tier2',
    crossCraftAddOn,
    projectSqft: activeProjects.reduce((sum, project) => sum + project.sqft, 0),
    projects: activeProjects,
    timberAccents: activeAccents,
    privacyScreenLf,
    timberStepCount,
    timberSizes,
    indoorStyle: setting === 'indoor' ? stoneStyle : undefined,
    hearthKind: setting === 'indoor' ? hearthKind : undefined,
    mantelStyle: setting === 'indoor' ? mantelStyle : undefined,
  }, palette, comfortBudget), [primary, leadStone, activeProjects, kitchenLayout, countertopType, mantel, hearth, timberType, crossCraftAddOn, activeAccents, privacyScreenLf, timberStepCount, timberSizes, palette, comfortBudget, setting, stoneStyle, hearthKind, mantelStyle]);

  const comfortCap = comfortBudgetCap(comfortBudget);
  const cap = revisionCap ?? comfortCap;
  const overBudget = estimate.high > cap;
  const useShrink = overBudget && !holdSelections && !revisionCap && shrink.changed;
  const designProjects = useShrink ? shrink.projects : activeProjects;
  const designAccents = activeAccents;
  const designEstimate = useShrink ? shrink.estimate : estimate;
  const designCraft: Exclude<CraftMode, 'timber'> = designAccents.length > 0 ? 'harmony' : 'stone';
  const planFits = revisionCap ? designEstimate.high <= revisionCap : true;
  const missingForDesign = designReadinessMessage({
    hasPhoto: photo !== null,
    hasProject: projects.length > 0,
    needsTimberAccent: craftMode === 'harmony' && timberAccents.length === 0,
    planFits,
  });
  const draftSummary = designChoiceSummary({
    setting,
    craftMode,
    projects: activeProjects,
    timberAccents: craftMode === 'harmony' ? pricedAccents : [],
    palette,
    comfortBudget,
  });
  useEffect(() => {
    if (!validContactEmail(clientEmail)) return;
    const timer = window.setTimeout(() => {
      saveBriefDraft({ name: clientName, email: clientEmail, summary: draftSummary, lastStepKey: 'send' });
    }, 700);
    return () => window.clearTimeout(timer);
  }, [clientEmail, clientName, draftSummary]);
  const fitDeltas = changesVersus(
    { projects: designProjects, timberAccents: designAccents },
    fit,
  );
  const fitNote = revisionCap
    ? `Approved price $${revisionCap.toLocaleString('en-CA')}. ${designEstimate.high > revisionCap ? 'Reduce the design until the estimate fits that price.' : 'This design fits. Send it back to our team.'}`
    : !holdSelections && designEstimate.high > cap && clientEstimateHigh(estimate) > cap
    ? `Your selections run ${formatClientEstimateRange(estimate)}, which is above your ${comfortBudgetLabel(comfortBudget)} budget. Everything you chose is still in your design.${fitDeltas.length ? ` Fit to my budget: ${fitDeltas.join('. ')}.` : ''}`
    : !holdSelections && useShrink
    ? `To keep every piece you chose, the design uses ${shrink.changes.join(', ')}.`
    : null;

  const makeLead = (leadPhoto: string, leadImage: string, leadVerification: VerificationResult | null, leadEstimate: Estimate, stepsOmitted = false): Lead => ({
      id: `ST-${Date.now().toString().slice(-6)}`,
      clientName: clientName.trim(),
      email: clientEmail.trim(),
      phone,
      location,
      designMode: 'auto',
      setting,
      craftMode: designCraft,
      craftBalance: craftModeToBalance(designCraft),
      craft: 'stone',
      projectType: designProjects[0]?.job ?? 'patio',
      selectedJobs: [...designProjects.map((project) => project.job), ...designAccents],
      projectSqft: leadEstimate.sqft,
      projects: designProjects,
      timberAccents: designAccents,
      privacyScreenLf,
      timberStepCount,
      timberSizes,
      needsCustomReview: notesNeedCustomReview(notes) || designProjects.some((project) => project.job === 'house_veneer' && project.band === 'custom'),
      stepsOmitted,
      clientRequestedChanges: false,
      stoneStyle: designProjects[0]?.stone ?? leadStone,
      pavingType: designProjects[0]?.stone ?? leadStone,
      kitchenLayout,
      countertopType,
      mantelType: mantel,
      hearthType: hearth,
      timberType,
      colorProfile: colorProfileForPalette(palette),
      stoneProfile: leadStone,
      timberTone,
      palette,
      comfortBudget,
      budget: budgetTierForRange(leadEstimate.high),
      crossCraftAddOn,
      photo: leadPhoto,
      transformedImageBase64: leadImage,
      estimate: leadEstimate,
      verification: leadVerification ?? undefined,
      notes,
      coverage: designProjects.find((project) => project.job === 'indoor_fireplace')?.band,
      ceiling,
      indoorStyle: setting === 'indoor' ? stoneStyle : undefined,
      hearthKind: setting === 'indoor' ? hearthKind : undefined,
      firebox: setting === 'indoor' ? firebox : undefined,
      existingFire: setting === 'indoor' ? existingFire : undefined,
      mantelStyle: setting === 'indoor' ? mantelStyle : undefined,
      status: 'pending_mason',
      submittedAt: Date.now(),
    });

  const viewDesign = designs.find((item) => item.id === activeDesignId) ?? null;

  const handleGenerate = async () => {
    if (!photo) return;
    setStep('generating');
    setLoaderMsgIndex(0);
    setSliderPos(50);
    setGenError(null);
    setTransformedImage(null);
    setVerification(null);
    if (!planFits) return;
    void recordBriefStart();
    const messages = buildLoaderMessages(designProjects.map((project) => projectTypeLabel(project.job).toLowerCase()).join(' and ') || 'stonework', setting === 'indoor');
    setLoaderMessages(messages);
    loaderTimerRef.current = setInterval(() => setLoaderMsgIndex((prev) => prev + 1), 2500);

    try {
      const result = await transformRoomImage({
        originalImageBase64: photo,
        designMode: 'auto',
        setting,
        craftMode: designCraft,
        craftBalance: craftModeToBalance(designCraft),
        craft: 'stone',
        projectType: designProjects[0]?.job ?? 'patio',
        selectedJobs: [...designProjects.map((project) => project.job), ...designAccents],
        projectSqft: designEstimate.sqft,
        projects: designProjects,
        timberAccents: designAccents,
        privacyScreenLf,
        timberStepCount,
        timberSizes,
        estimateLow: designEstimate.low,
        estimateHigh: designEstimate.high,
        stoneType: designProjects[0]?.stone ?? leadStone,
        pavingType: designProjects[0]?.stone ?? leadStone,
        palette,
        kitchenLayout,
        countertopType,
        mantelType: mantel,
        hearthType: hearth,
        timberType,
        colorPalette: colorProfileForPalette(palette),
        stoneProfile: leadStone,
        timberTone,
        budgetTier: budgetTierForRange(designEstimate.high),
        crossCraftAddOn,
        notes,
        coverage: designProjects.find((project) => project.job === 'indoor_fireplace')?.band === 's' ? 'surround' : designProjects.find((project) => project.job === 'indoor_fireplace')?.band === 'l' ? 'full' : designProjects.find((project) => project.job === 'indoor_fireplace')?.band === 'custom' ? 'custom' : setting === 'indoor' ? 'half' : undefined,
        ceiling,
        indoorStyle: setting === 'indoor' ? stoneStyle : undefined,
        hearthKind: setting === 'indoor' ? hearthKind : undefined,
        mantelStyle: setting === 'indoor' ? mantelStyle : undefined,
        firebox: setting === 'indoor' ? firebox : undefined,
        existingFire: setting === 'indoor' ? existingFire : undefined,
      });
      if (loaderTimerRef.current) clearInterval(loaderTimerRef.current);
      setTransformedImage(result.transformedImageBase64);
      setVerification(result.verification);
      const entry: DesignEntry = {
        id: `D-${Date.now()}`,
        createdAt: Date.now(),
        image: result.transformedImageBase64,
        estimate: designEstimate,
        snapshot: makeLead(photo, result.transformedImageBase64, result.verification, designEstimate, result.stepsOmitted === true),
      };
      setDesigns((current) => {
        const nextDesigns = [...current.filter((item) => isToday(item.createdAt)), entry].slice(-DESIGNS_PER_DAY);
        void saveTodaysDesigns(nextDesigns);
        return nextDesigns;
      });
      setActiveDesignId(entry.id);
      setDesignTotal(bumpDesignTotal(clientEmail));
      setStep('concept');
      recordBriefStep('design_created');
    } catch (err) {
      if (loaderTimerRef.current) clearInterval(loaderTimerRef.current);
      setGenError(err instanceof Error ? err.message : 'The design could not be prepared.');
      setStep('form');
    }
  };

  const handleSubmit = async () => {
    if (!isContactReady(clientEmail)) {
      setSubmitError(clientEmail.trim() ? 'Please enter a valid email so we can reach you.' : 'Please enter your email so we can reach you.');
      return;
    }
    if (clientName.trim().length > 120) {
      setSubmitError('Please shorten your name to 120 characters.');
      return;
    }
    const walkthroughOnly = step === 'walkthrough' && !photo;
    if (!photo && !walkthroughOnly) {
      setSubmitError('A photo of your space is required as the reference for this brief.');
      return;
    }
    const picked = designs.find((item) => item.id === activeDesignId);
    const walkthroughNote = 'Requested a free site walkthrough. No space photo yet.';
    const leadNotes = walkthroughOnly && !notes.includes(walkthroughNote)
      ? [notes.trim(), walkthroughNote].filter(Boolean).join('\n')
      : notes;
    const base = picked
      ? picked.snapshot
      : { ...makeLead(photo ?? '', transformedImage ?? '', verification, designEstimate), notes: leadNotes };
    const newLead: Lead = {
      ...base,
      id: `ST-${Date.now().toString().slice(-6)}`,
      clientName: clientName.trim(),
      email: clientEmail.trim(),
      phone,
      location,
      status: 'pending_mason',
      submittedAt: Date.now(),
    };
    setSubmitBusy(true);
    setSubmitError(null);
    try {
      if (revisionToken) {
        await quoteWorkflow('revise', {
          token: revisionToken,
          notes: leadNotes,
          design: { projects: base.projects, timberAccents: base.timberAccents, palette: base.palette, comfortBudget: base.comfortBudget, setting: base.setting, notes: base.notes },
        });
        markBriefDraftSubmitted();
        recordBriefStep('quote_requested');
        setRevisionSent(true);
        setSubmitBusy(false);
        return;
      }
      const result = await submitLeadToServer({
        lead: newLead,
        clientEmail: clientEmail.trim(),
        estimateLowCents: base.estimate.low * 100,
        estimateHighCents: base.estimate.high * 100,
        beforeImageBase64: base.photo || photo || '',
        conceptImageBase64: base.transformedImageBase64 ?? '',
      });
      markBriefDraftSubmitted();
      recordBriefStep('quote_requested');
      const saved: Lead = { ...newLead, id: result.id, serverId: result.id, accessToken: result.accessToken };
      const updated = await addLead(saved);
      setLeads(updated);
      setSubmittedLead(saved);
      setStep('submitted');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not send your brief. Please try again.';
      if (isDailyDesignLimit(message)) {
        setAtDesignLimit(true);
        setSubmitError(null);
      } else {
        setSubmitError(message);
      }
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
    setAtDesignLimit(false);
    setPhotoError(null);
    setPhotoWarning(null);
    setHoldSelections(false);
    setCraftMode('stone');
    setPalette('dark');
    setComfortBudget('to30');
    setSetting('outdoor');
    setProjects([{ ...scopeFromBand('patio', 'm'), stone: stoneForPalette('patio', 'dark', 'to30') }]);
    setTimberAccents([]);
    setStoneStyle('stacked');
    setHearthKind('flush');
    setFirebox('unsure');
    setExistingFire(true);
    setMantelStyle('live_edge');
    setCeiling('9');
    setPrivacyScreenLf(16);
    setTimberStepCount(4);
    setCountertopType('Flamed Black Granite');
    setMantel('Live-Edge Western Red Cedar');
    setHearth('Flamed Black Basalt Slab');
    setTimberType('Western Red Cedar');
    setTimberSizes({});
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

  if (authChecking && signingIn) {
    return (
      <div className="min-h-screen bg-[#0B0C0E] text-stone-100 flex items-center justify-center px-6">
        <p className="text-sm text-stone-200">Signing you in…</p>
      </div>
    );
  }

  if (path === '/admin/sources') {
    return <AdminSourcesPage email={staffEmail} role={staffRole} authChecking={authChecking} />;
  }
  if (path === '/admin') {
    return <AdminHome email={staffEmail} role={staffRole} authChecking={authChecking} />;
  }
  const adminMatch = path.match(/^\/admin\/leads\/([^/]+)$/);
  const quoteMatch = path.match(/^\/quote\/([^/]+)$/);
  const carpenterMatch = path.match(/^\/carpenter\/([^/]+)$/);
  const projectMatch = path.match(/^\/project\/([^/]+)$/);
  const connectMatch = path.match(/^\/connect\/([^/]+)$/);
  if (connectMatch) return <ConnectPage token={decodeURIComponent(connectMatch[1])} />;
  if (adminMatch) {
    return <AdminLeadPage leadId={decodeURIComponent(adminMatch[1])} email={staffEmail} role={staffRole} authChecking={authChecking} />;
  }
  if (carpenterMatch) return <CarpenterQuotePage token={decodeURIComponent(carpenterMatch[1])} />;
  if (quoteMatch) return <QuotePage token={decodeURIComponent(quoteMatch[1])} />;
  if (projectMatch) return <ProjectPage token={decodeURIComponent(projectMatch[1])} />;

  if (revisionSent) {
    return (
      <div className="min-h-screen bg-[#0B0C0E] text-stone-100 font-sans">
        <header className="sticky top-0 z-50 bg-[#0B0C0E] border-b border-white/10 px-4 py-3 sm:py-6"><div className="flex justify-center"><BrandLogo prominent centered header /></div></header>
        <main className="max-w-xl mx-auto px-4 pt-10">
          <p className="text-sm text-stone-200 leading-relaxed">Your change was sent back to our team. We'll update the quote if the price needs to move.</p>
        </main>
      </div>
    );
  }

  if (layoutPreview && path !== '/trades') {
    const sampleProjects = [
      { ...scopeFromBand('patio', 's', 'BC Basalt Flagstone'), stone: 'BC Basalt Flagstone' as const },
      { ...scopeFromBand('firepit', 's', 'BC Basalt Flagstone'), stone: 'BC Basalt Flagstone' as const },
    ];
    const sampleEstimate = calculateEstimate({
      craft: 'stone', projectType: 'patio', selectedJobs: ['patio', 'firepit', 'pergola'],
      stone: 'BC Basalt Flagstone', pavingType: 'BC Basalt Flagstone',
      kitchenLayout, countertopType, mantel, hearth, timberType, budget: 'tier2', crossCraftAddOn: 'timber_pergola',
      projectSqft: 160, projects: sampleProjects, timberAccents: ['pergola'], privacyScreenLf, timberStepCount,
    });
    return (
      <div className="min-h-screen bg-[#0B0C0E] text-stone-100 font-sans pb-16">
        <header className="sticky top-0 z-50 bg-[#0B0C0E] border-b border-white/10 px-4 py-3 sm:py-6">
          <div className="flex justify-center"><BrandLogo prominent centered header /></div>
        </header>
        <main className="max-w-xl mx-auto px-4 pt-6 space-y-5">
          <ConceptReveal
            designs={[]}
            activeDesignId={null}
            onSelectDesign={() => undefined}
            softNudge={false}
            photo="/builders/rockstar-masonry/stone-steps.webp"
            transformedImage="/builders/rockstar-masonry/patio.webp"
            imageAspectRatio={1}
            sliderPos={sliderPos}
            setSliderPos={setSliderPos}
            craftMode="harmony"
            projects={sampleProjects}
            timberAccents={['pergola']}
            timberSizes={{ pergola: defaultTimberSize('pergola') }}
            timberType="Western Red Cedar"
            palette="dark"
            comfortBudget="to50"
            estimate={sampleEstimate}
            shareNote={shareNote}
            onShare={() => { void shareConcept('/stones/basalt-flagstone.jpg', setShareNote); }}
            onSubmit={() => undefined}
            submitBusy={false}
            submitError={null}
            clientName=""
            setClientName={() => undefined}
            clientEmail=""
            setClientEmail={() => undefined}
            phone=""
            setPhone={() => undefined}
            location="Victoria / Oak Bay"
            setLocation={() => undefined}
            locations={LOCATION_OPTIONS}
            canSubmit={false}
          />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0C0E] text-stone-100 font-sans pb-28">
      <header className="sticky top-0 z-50 bg-[#0B0C0E] border-b border-white/10 px-4 py-3 sm:py-6">
        <div className="mx-auto flex max-w-xl flex-col items-center gap-3">
          <BrandLogo prominent centered header />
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
        </div>
      </header>

      {path === '/trades' && authChecking && (
        <main className="max-w-xl mx-auto px-4 pt-10"><p className="text-sm text-stone-200">Signing you in…</p></main>
      )}
      {path === '/trades' && !authChecking && staffEmail && !isStaff && (
        <main className="max-w-xl mx-auto px-4 pt-10">
          <div className="bg-[#121316] rounded-3xl p-6 border border-white/10 space-y-3">
            <h2 className="font-serif text-2xl font-bold text-stone-100">This email isn't on the trades desk</h2>
            <p className="text-sm text-stone-300 leading-relaxed">Signed in as {staffEmail}.</p>
            <button type="button" onClick={() => void signOutStaff()} className="w-full min-h-11 rounded-xl border border-white/10 text-sm">Sign out</button>
          </div>
        </main>
      )}
      {path === '/trades' && !authChecking && !staffEmail && !isStaff && (
        <main className="max-w-xl mx-auto px-4 pt-10 space-y-5">
          <div className="bg-[#121316] rounded-3xl p-6 border border-white/10 space-y-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-amber-300">Trades sign-in</p>
            <h2 className="font-serif text-2xl font-bold text-stone-100">Mason desk</h2>
            <p className="text-sm text-stone-400 leading-relaxed">Sign in with a magic link. Access is limited to authorized partners.</p>
            {!isSupabaseConfigured && <p className="text-xs text-amber-300">Supabase is not configured in this environment yet.</p>}
            <EmailSignIn returnPath="/trades" />
          </div>
        </main>
      )}

      {activePortal === 'homeowner' && path !== '/trades' && (
        <main className="max-w-xl mx-auto px-4 pt-3 space-y-3 pb-28">
          {step === 'form' && (
            <>
            {designs.length > 0 && (
              <button type="button" onClick={() => { setStep('concept'); setShareNote(null); }}
                className="w-full min-h-11 rounded-2xl border border-amber-500/30 bg-amber-950/30 text-amber-200 text-sm font-medium">
                Review today's designs ({designs.length})
              </button>
            )}
            <HomeownerForm
              setting={setting}
              setSetting={chooseSetting}
              craftMode={craftMode}
              setCraftMode={(mode) => { setCraftMode(mode); if (mode === 'stone') setTimberAccents([]); }}
              projects={activeProjects}
              toggleProject={toggleProject}
              updateProject={updateProject}
              palette={palette}
              setPalette={(value) => { setHoldSelections(false); setPalette(value); recordBriefStep('colour_picked'); }}
              comfortBudget={comfortBudget}
              setComfortBudget={(value) => { setHoldSelections(false); setComfortBudget(value); }}
              timberAccents={pricedAccents}
              toggleAccent={toggleAccent}
              privacyScreenLf={privacyScreenLf}
              setPrivacyScreenLf={setPrivacyScreenLf}
              timberStepCount={timberStepCount}
              setTimberStepCount={setTimberStepCount}
              timberSizes={timberSizes}
              setTimberSize={setTimberSize}
              mantel={mantel}
              setMantel={setMantel}
              hearth={hearth}
              setHearth={setHearth}
              kitchenLayout={kitchenLayout}
              countertopType={countertopType}
              setCountertopType={setCountertopType}
              timberType={timberType}
              setTimberType={setTimberType}
              timberTone={timberTone}
              setTimberTone={setTimberTone}
              ceiling={ceiling}
              setCeiling={setCeiling}
              stoneStyle={stoneStyle}
              setStoneStyle={setStoneStyle}
              hearthKind={hearthKind}
              setHearthKind={setHearthKind}
              firebox={firebox}
              setFirebox={setFirebox}
              existingFire={existingFire}
              setExistingFire={setExistingFire}
              mantelStyle={mantelStyle}
              setMantelStyle={setMantelStyle}
              photo={photo}
              setPhoto={setPhoto}
              photoError={photoError}
              photoWarning={photoWarning}
              fileInputRef={fileInputRef}
              handlePhotoSelect={handlePhotoSelect}
              handleDrop={handleDrop}
              notes={notes}
              setNotes={setNotes}
              onGenerate={handleGenerate}
              canGenerate={missingForDesign === null}
              missingForDesign={missingForDesign}
              estimate={designEstimate}
              onWalkthrough={() => {
                if (projects.length === 0) return;
                setSubmitError(null);
                void recordBriefStart();
                setStep('walkthrough');
                window.scrollTo(0, 0);
              }}
              fitNote={fitNote}
              onFitToBudget={designEstimate.high > cap && clientEstimateHigh(designEstimate) > cap && !holdSelections && !revisionCap && fitDeltas.length > 0 ? () => {
                setProjects(fit.projects);
                setTimberAccents(fit.timberAccents);
                if (fit.timberAccents.length === 0) setCraftMode('stone');
                setHoldSelections(true);
              } : undefined}
              onKeepSelections={() => { setHoldSelections(true); setComfortBudget(budgetThatCovers(estimate.high)); }}
              genError={genError}
              sharedVisit={sharedVisit}
            />
            </>
          )}
          {step === 'generating' && <GeneratingLoader messageIndex={loaderMsgIndex} messages={loaderMessages} />}
          {step === 'walkthrough' && (
            <WalkthroughRequest
              estimate={designEstimate}
              setting={setting}
              projects={designProjects}
              timberAccents={designAccents}
              palette={palette}
              comfortBudget={comfortBudget}
              clientName={clientName}
              setClientName={setClientName}
              clientEmail={clientEmail}
              setClientEmail={setClientEmail}
              phone={phone}
              setPhone={setPhone}
              location={location}
              setLocation={setLocation}
              locations={LOCATION_OPTIONS}
              notes={notes}
              setNotes={setNotes}
              onSubmit={handleSubmit}
              canSubmit={isContactReady(clientEmail)}
              submitBusy={submitBusy}
              submitError={submitError}
              onBack={() => { setStep('form'); setSubmitError(null); window.scrollTo(0, 0); }}
            />
          )}
          {step === 'concept' && (
            <ConceptReveal
              photo={viewDesign?.snapshot.photo ?? photo}
              transformedImage={viewDesign?.image ?? transformedImage}
              designs={designs}
              activeDesignId={viewDesign?.id ?? null}
              onSelectDesign={(id) => { setActiveDesignId(id); setSliderPos(50); setShareNote(null); }}
              softNudge={designTotal >= SOFT_NUDGE_AFTER}
              imageAspectRatio={imageAspectRatio}
              sliderPos={sliderPos}
              setSliderPos={setSliderPos}
              craftMode={designCraft}
              setting={setting}
              projects={viewDesign?.snapshot.projects ?? designProjects}
              timberAccents={viewDesign?.snapshot.timberAccents ?? designAccents}
              timberSizes={viewDesign?.snapshot.timberSizes ?? timberSizes}
              timberType={viewDesign?.snapshot.timberType ?? timberType}
              customReview={viewDesign ? Boolean(viewDesign.snapshot.needsCustomReview) : notesNeedCustomReview(notes) || designProjects.some((project) => project.job === 'house_veneer' && project.band === 'custom')}
              palette={(viewDesign?.snapshot.palette as PaletteId | undefined) ?? palette}
              comfortBudget={(viewDesign?.snapshot.comfortBudget as ComfortBudget | undefined) ?? comfortBudget}
              estimate={viewDesign?.estimate ?? designEstimate}
              shareNote={shareNote}
              onShare={() => { void shareConcept(viewDesign?.image ?? transformedImage ?? '', setShareNote); }}
              onSubmit={handleSubmit}
              canSubmit={isContactReady(clientEmail)}
              submitBusy={submitBusy}
              submitError={submitError}
              atDesignLimit={atDesignLimit}
              clientName={clientName}
              setClientName={setClientName}
              clientEmail={clientEmail}
              setClientEmail={setClientEmail}
              phone={phone}
              setPhone={setPhone}
              location={location}
              setLocation={setLocation}
              locations={LOCATION_OPTIONS}
              onCreateAnother={() => { setStep('form'); setGenError(null); setShareNote(null); }}
              stepsOmitted={viewDesign?.snapshot.stepsOmitted === true}
              roughConcept={viewDesign?.snapshot.verification ? viewDesign.snapshot.verification.checked === false || viewDesign.snapshot.verification.passed === false : false}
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
              {leads.map((lead) => (
                <MasonLeadCard
                  key={lead.id}
                  lead={lead}
                  onClaim={handleMasonClaim}
                  onRequestedChange={(value) => {
                    const next = { ...lead, clientRequestedChanges: value };
                    setLeads((current) => current.map((item) => item.id === lead.id ? next : item));
                    if (lead.serverId) {
                      void updatePartnerLead(lead.serverId, lead.status, { clientRequestedChanges: value }).catch(() => undefined);
                    }
                  }}
                />
              ))}
            </div>
          )}
        </main>
      )}
    </div>
  );
};

const GeneratingLoader: React.FC<{ messageIndex: number; messages: string[] }> = ({ messageIndex, messages }) => {
  const msg = messages[Math.min(messageIndex, messages.length - 1)] ?? 'Preparing your design...';
  return (
    <div className="brand-loader fixed inset-0 z-[60] flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#0B0C0E]/98 px-6 text-center backdrop-blur-xl">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(217,119,6,0.08),transparent_38%)]" />
      <div className="relative z-10 flex flex-col items-center">
        <div className="relative mb-6 flex h-20 w-20 items-center justify-center rounded-full border-2 border-amber-500/40 bg-black/60 shadow-[0_0_25px_rgba(217,119,6,0.2)] [perspective:900px]">
          <div className="brand-spinner flex h-14 w-14 items-center justify-center">
            <STMonogram className="h-14 w-14" />
          </div>
        </div>
        <div className="w-full max-w-[22rem] sm:max-w-[26rem]">
          <BrandLogo prominent centered />
        </div>
        <p className="brand-loading-copy mt-6 font-serif text-3xl text-stone-100">Preparing your design</p>
        <p className="mt-3 max-w-sm text-lg leading-relaxed text-stone-100">{msg}</p>
        <div className="mt-8 h-1.5 w-56 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-gradient-to-r from-amber-600 to-amber-400 transition-all duration-1000" style={{ width: `${Math.min((messageIndex + 1) / messages.length * 100, 95)}%` }} />
        </div>
        <p className="mt-5 text-base uppercase tracking-[0.18em] text-stone-200">Stone &amp; Timber</p>
      </div>
    </div>
  );
};

async function shareConcept(imageUrl: string, setNote: (note: string | null) => void) {
  const url = designShareUrl(window.location.origin);
  const payload = { title: 'Stone & Timber', text: DESIGN_SHARE_TEXT, url };
  try {
    if (navigator.share) {
      if (imageUrl.startsWith('data:') && navigator.canShare) {
        const blob = await (await fetch(imageUrl)).blob();
        const file = new File([blob], 'stone-and-timber-design.jpg', { type: blob.type || 'image/jpeg' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ ...payload, files: [file] });
          return;
        }
      }
      await navigator.share(payload);
      return;
    }
    await navigator.clipboard.writeText(`${DESIGN_SHARE_TEXT} ${url}`);
    setNote('Link copied. It opens the designer, not your private brief.');
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') return;
    setNote(url);
  }
}

const WalkthroughRequest: React.FC<{
  estimate: Estimate;
  setting: ProjectSetting;
  projects: ProjectScope[];
  timberAccents: TimberAccent[];
  palette: PaletteId;
  comfortBudget: ComfortBudget;
  clientName: string;
  setClientName: (name: string) => void;
  clientEmail: string;
  setClientEmail: (email: string) => void;
  phone: string;
  setPhone: (phone: string) => void;
  location: string;
  setLocation: (location: string) => void;
  locations: string[];
  notes: string;
  setNotes: (notes: string) => void;
  onSubmit: () => void;
  canSubmit: boolean;
  submitBusy: boolean;
  submitError: string | null;
  onBack: () => void;
}> = ({
  estimate, setting, projects, timberAccents, palette, comfortBudget,
  clientName, setClientName, clientEmail, setClientEmail, phone, setPhone,
  location, setLocation, locations, notes, setNotes, onSubmit, canSubmit, submitBusy, submitError, onBack,
}) => (
  <>
    <div className="text-center pt-2">
      <h2 className="font-serif text-3xl font-semibold text-stone-50">Request a free site walkthrough</h2>
      <p className="mx-auto mt-3 max-w-md text-base leading-relaxed text-stone-200">Send your project, colour, and ballpark range. Our team will follow up to book a visit.</p>
    </div>
    <div className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-3">
      <div className="flex items-center gap-2">
        <Calculator size={18} className="text-amber-400" />
        <span className="text-[10px] bg-amber-500/15 text-amber-200 font-bold uppercase tracking-wider px-2.5 py-1 rounded-full">Ballpark</span>
      </div>
      <h3 className="font-serif text-2xl font-bold text-amber-300">{formatClientEstimateRange(estimate)}</h3>
      <p className="text-xs text-stone-400 leading-relaxed">{ESTIMATE_RANGE_NOTE}</p>
      <p className="text-sm text-stone-200">{projects.map((project) => projectTypeLabel(project.job)).join(', ')}{timberAccents.length ? ` · ${timberAccents.map((accent) => jobTypeLabel(accent)).join(', ')}` : ''}</p>
      <p className="text-sm text-stone-300">{paletteLabel(palette)} · {comfortBudgetLabel(comfortBudget)}</p>
      {setting === 'indoor' && <p className="text-xs text-stone-300 leading-relaxed">{INDOOR_SCOPE_NOTE}</p>}
    </div>
    <div className="bg-gradient-to-br from-amber-950/30 to-[#121316] rounded-3xl p-5 border border-amber-500/20 space-y-3">
      <h3 className="text-base font-semibold text-stone-100">Send this request to our team</h3>
      <div className="relative">
        <MapPin size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-500 pointer-events-none" />
        <select value={location} onChange={(e) => setLocation(e.target.value)}
          className="w-full bg-[#21252D] border border-white/10 rounded-xl pl-9 pr-3 py-3 text-sm appearance-none">
          {locations.map((loc) => <option key={loc}>{loc}</option>)}
        </select>
        <ChevronRight size={14} className="absolute right-3 top-1/2 -translate-y-1/2 rotate-90 text-stone-500 pointer-events-none" />
      </div>
      <input value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Your name (optional)" autoComplete="name"
        className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm text-stone-100 focus:border-amber-500/50 focus:outline-none" />
      <input value={clientEmail} onChange={(e) => setClientEmail(e.target.value)} type="email" autoComplete="email" placeholder="Email"
        className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm text-stone-100 focus:border-amber-500/50 focus:outline-none" />
      <input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" autoComplete="tel" placeholder="Phone (optional)"
        className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm text-stone-100 focus:border-amber-500/50 focus:outline-none" />
      <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3}
        className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-2.5 text-sm text-stone-100 focus:border-amber-500/50 focus:outline-none resize-y"
        placeholder="Anything our team should know (optional)" />
      {submitError && (
        <div className="bg-red-950/40 border border-red-600/30 rounded-xl p-3">
          <p className="text-xs text-red-200">{submitError}</p>
        </div>
      )}
      <button type="button" onClick={onSubmit} disabled={!canSubmit || submitBusy}
        className={`w-full py-4 rounded-2xl font-semibold text-sm flex items-center justify-center gap-2 transition shadow-lg shadow-amber-600/20 ${canSubmit && !submitBusy ? 'bg-amber-600 text-white hover:bg-amber-500' : 'bg-[#21252D] text-stone-500 cursor-not-allowed border border-white/5'}`}>
        {submitBusy ? <Loader2 size={18} className="animate-spin" /> : <Rocket size={18} />}
        {submitBusy ? 'Sending your request…' : submitError ? 'Try again' : 'Request a free site walkthrough'}
        {!submitBusy && <ArrowRight size={16} />}
      </button>
      {!canSubmit && (
        <p className="text-center text-sm leading-relaxed text-stone-200">
          {clientEmail.trim() && !isValidEmail(clientEmail) ? 'Enter a valid email to send this request.' : 'Enter your email to send this request.'}
        </p>
      )}
    </div>
    <button type="button" onClick={onBack}
      className="w-full py-3 rounded-2xl bg-[#21252D] border border-white/10 text-stone-200 font-medium text-sm hover:text-white transition">
      Back to photo upload
    </button>
  </>
);

interface ConceptRevealProps {
  designs: DesignEntry[];
  activeDesignId: string | null;
  onSelectDesign: (id: string) => void;
  softNudge: boolean;
  photo: string | null;
  transformedImage: string | null;
  imageAspectRatio: number | null;
  sliderPos: number;
  setSliderPos: (n: number) => void;
  craftMode: CraftMode;
  setting?: ProjectSetting;
  projects: ProjectScope[];
  timberAccents: TimberAccent[];
  timberSizes?: Partial<Record<TimberItemId, TimberSizeChoice>>;
  timberType?: string;
  customReview?: boolean;
  palette: PaletteId;
  comfortBudget: ComfortBudget;
  estimate: Estimate;
  shareNote: string | null;
  onShare: () => void;
  onSubmit: () => void;
  canSubmit: boolean;
  submitBusy: boolean;
  submitError: string | null;
  atDesignLimit?: boolean;
  clientName: string;
  setClientName: (name: string) => void;
  clientEmail: string;
  setClientEmail: (email: string) => void;
  phone: string;
  setPhone: (phone: string) => void;
  location: string;
  setLocation: (location: string) => void;
  locations: string[];
  onCreateAnother?: () => void;
  stepsOmitted?: boolean;
  roughConcept?: boolean;
}

const ConceptReveal: React.FC<ConceptRevealProps> = ({
  designs, activeDesignId, onSelectDesign, softNudge, photo, transformedImage, imageAspectRatio, sliderPos, setSliderPos,
  craftMode, setting = 'outdoor', projects, timberAccents, timberSizes, timberType, customReview = false, palette, comfortBudget, estimate, shareNote, onShare, onSubmit,
  canSubmit, submitBusy, submitError, atDesignLimit = false, clientName, setClientName, clientEmail, setClientEmail,
  phone, setPhone, location, setLocation, locations,
  onCreateAnother, stepsOmitted = false, roughConcept = false,
}) => {
  const comfortHigh = COMFORT_BUDGETS.find((item) => item.id === comfortBudget)?.high ?? 30000;
  // Compare against the top of the range the homeowner actually sees (low to mid).
  const overBudget = clientEstimateHigh(estimate) > comfortHigh;

  return (
    <>
      <div className="flex items-center gap-2 text-center justify-center pt-2">
        <CheckCircle2 size={18} className="text-emerald-400" />
        <h2 className="font-serif text-3xl font-semibold text-stone-50">Your design concept</h2>
      </div>
      <p className="text-center text-base text-stone-200 -mt-2">Drag the slider to compare it with your photo</p>

      <div className="bg-[#121316] rounded-3xl p-4 border border-white/10 shadow-xl space-y-3">
        <div>
          <h3 className="text-lg font-semibold text-stone-100 flex items-center gap-2"><Sparkles size={18} className="text-amber-500" /> Before / after</h3>
        </div>
        {designs.length > 1 && (
          <div className="grid grid-cols-3 gap-1.5" role="tablist" aria-label="Your designs today">
            {designs.map((item, index) => (
              <button key={item.id} type="button" role="tab" aria-selected={item.id === activeDesignId} onClick={() => onSelectDesign(item.id)}
                className={`min-h-11 rounded-xl border px-1 py-2 text-[11px] font-medium ${item.id === activeDesignId ? 'border-amber-500 bg-amber-600/15 text-amber-300' : 'border-white/10 text-stone-400'}`}>
                <span className="block">Design {index + 1}</span>
                <span className="block text-[10px] opacity-80">{formatClientEstimateRange(item.estimate)}</span>
              </button>
            ))}
          </div>
        )}
        <div id="your-designs">
          <BeforeAfterSlider originalPhoto={photo ?? ''} transformedImage={transformedImage ?? ''} sliderPos={sliderPos} setSliderPos={setSliderPos} aspectRatio={imageAspectRatio} />
        </div>
        <ConceptDisclaimer />
        {roughConcept && <p className="text-xs text-stone-300 leading-relaxed">{ROUGH_CONCEPT_NOTE}</p>}
        {stepsOmitted && <p className="text-xs text-stone-200 leading-relaxed rounded-xl border border-amber-500/30 bg-amber-950/40 p-3">{STEPS_OMITTED_CLIENT_NOTE}</p>}
      </div>

      {transformedImage && <FeedbackPrompt />}

      <div className="bg-[#121316] rounded-2xl p-4 border border-white/10 space-y-3">
        <h4 className="text-[11px] text-stone-400 uppercase tracking-wider">Stone for this design · {paletteLabel(palette)}</h4>
        {projects.map((project) => {
          const rate = stoneRate(project.stone);
          const look = paletteMaterialCopy(palette, project.stone);
          const thumbnail = look.thumbnail || rate.thumbnail;
          return (
            <div key={project.job} className="flex items-center gap-3">
              <img src={thumbnail} alt="" className="h-12 w-12 rounded-lg object-cover" />
              <div>
                <p className="text-sm text-stone-100">{projectTypeLabel(project.job)}{project.job === 'indoor_hearth' ? '' : project.job === 'stone_steps' ? ` · ${stepCountOf(project)} steps` : ` · ${project.sqft} sq ft`}</p>
              </div>
            </div>
          );
        })}
        {timberAccents.length > 0 && (
          <div className="space-y-1">
            {timberAccents.map((accent) => (
              <p key={accent} className="text-[11px] text-stone-300">
                {jobTypeLabel(accent)}
                {isTimberItem(accent) ? ` · ${timberSizeSummary(accent, timberSizes?.[accent])}` : ''}
                {isTimberItem(accent) && timberType ? ` · ${displayOutdoorTimber(timberType)}` : ''}
              </p>
            ))}
            <p className="text-[11px] text-stone-500">{craftModeLabel(craftMode)}</p>
          </div>
        )}
      </div>

      <div className="bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-3">
        <div className="flex items-center gap-2">
          <Calculator size={18} className="text-amber-400" />
          <span className="text-[10px] bg-amber-500/15 text-amber-200 font-bold uppercase tracking-wider px-2.5 py-1 rounded-full">Estimate</span>
        </div>
        <h3 className="font-serif text-2xl font-bold text-amber-300">{formatClientEstimateRange(estimate)}</h3>
        <p className="text-xs text-stone-400 leading-relaxed">{ESTIMATE_RANGE_NOTE}</p>
        {projects.some((project) => project.job === 'outdoor_kitchen') && <p className="text-xs text-stone-300 leading-relaxed">{KITCHEN_INSERTS_NOTE}</p>}
        {projects.some((project) => project.job === 'house_veneer') && <p className="text-xs text-amber-200 leading-relaxed">{VENEER_WALL_PREP_NOTE}</p>}
        {customReview && <HigherCostNote />}
        {overBudget && <p className="text-[11px] text-amber-200 leading-relaxed">This estimate is above your {comfortBudgetLabel(comfortBudget)} budget. Everything you chose is still in your design.</p>}
        {setting === 'indoor' && (
          <>
            <p className="text-xs text-stone-300 leading-relaxed">{INDOOR_CLEARANCE_NOTE}</p>
            <p className="text-xs text-stone-300 leading-relaxed">{INDOOR_SCOPE_NOTE}</p>
            <p className="text-xs text-stone-300 leading-relaxed">{INDOOR_PREP_NOTE}</p>
          </>
        )}
        {setting !== 'indoor' && <p className="text-xs text-stone-300 leading-relaxed">{LAWN_ILLUSTRATION_NOTE}</p>}
      </div>

      <button type="button" onClick={onShare}
        className="w-full py-3 rounded-2xl bg-[#21252D] border border-white/10 text-stone-200 font-medium text-sm hover:text-white transition">
        Share this design
      </button>
      {shareNote && <p className="text-center text-[11px] text-stone-400 -mt-3 break-all">{shareNote}</p>}

      <div className="bg-gradient-to-br from-amber-950/30 to-[#121316] rounded-3xl p-5 border border-amber-500/20 space-y-3">
        <h3 className="text-base font-semibold text-stone-100">Send this design to our team for a free quote</h3>
        <div className="relative">
          <MapPin size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-500 pointer-events-none" />
          <select value={location} onChange={(e) => setLocation(e.target.value)}
            className="w-full bg-[#21252D] border border-white/10 rounded-xl pl-9 pr-3 py-3 text-sm appearance-none">
            {locations.map((loc) => <option key={loc}>{loc}</option>)}
          </select>
          <ChevronRight size={14} className="absolute right-3 top-1/2 -translate-y-1/2 rotate-90 text-stone-500 pointer-events-none" />
        </div>
        <input value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Your name (optional)" autoComplete="name"
          className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm text-stone-100 focus:border-amber-500/50 focus:outline-none" />
        <input value={clientEmail} onChange={(e) => setClientEmail(e.target.value)} type="email" autoComplete="email" placeholder="Email"
          className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm text-stone-100 focus:border-amber-500/50 focus:outline-none" />
        <input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" autoComplete="tel" placeholder="Phone (optional)"
          className="w-full bg-[#21252D] border border-white/10 rounded-xl px-3 py-3 text-sm text-stone-100 focus:border-amber-500/50 focus:outline-none" />
        {softNudge && !atDesignLimit && <p className="rounded-xl border border-amber-500/30 bg-amber-950/40 p-3 text-sm text-amber-100 leading-relaxed">{SOFT_NUDGE_COPY}</p>}
        {designs.length > 1 && <p className="text-[11px] text-stone-400">Sending Design {Math.max(1, designs.findIndex((item) => item.id === activeDesignId) + 1)}. Flip between your designs above and send the one you like best.</p>}
        {atDesignLimit && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-950/40 p-3 space-y-3">
            <p className="text-sm text-amber-100 leading-relaxed">{DAILY_DESIGN_LIMIT_COPY}</p>
            <button type="button" onClick={() => {
              document.getElementById('your-designs')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              document.getElementById('send-step')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }} className="w-full min-h-11 rounded-xl bg-amber-600 text-white text-sm font-semibold">Review my designs</button>
          </div>
        )}
        {submitError && !atDesignLimit && (
          <div className="bg-red-950/40 border border-red-600/30 rounded-xl p-3">
            <p className="text-xs text-red-200">{submitError}</p>
          </div>
        )}
        <button id="send-step" onClick={onSubmit} disabled={!canSubmit || submitBusy}
          className={`w-full py-4 rounded-2xl font-semibold text-sm flex items-center justify-center gap-2 transition shadow-lg shadow-amber-600/20 ${canSubmit && !submitBusy ? 'bg-amber-600 text-white hover:bg-amber-500' : 'bg-[#21252D] text-stone-500 cursor-not-allowed border border-white/5'}`}>
          {submitBusy ? <Loader2 size={18} className="animate-spin" /> : <Rocket size={18} />}
          {submitBusy ? 'Sending your design…' : submitError ? 'Try again' : 'Send design to our team'}
          {!submitBusy && <ArrowRight size={16} />}
        </button>
        <p className="text-center text-[11px] text-stone-400 leading-relaxed">Your design will be approved by email, usually within 1–4 business days.</p>
        {!canSubmit && (
          <p className="text-center text-sm leading-relaxed text-stone-200">
            {clientEmail.trim() && !isValidEmail(clientEmail) ? 'Enter a valid email to send this design.' : 'Enter your email to send this design.'}
          </p>
        )}
      </div>

      {onCreateAnother && (
        <button type="button" onClick={onCreateAnother}
          className="w-full py-3 rounded-2xl bg-[#21252D] border border-amber-500/20 text-amber-200 font-medium text-sm hover:text-white transition flex items-center justify-center gap-2">
          Create another design
        </button>
      )}
      <button type="button" onClick={() => onCreateAnother ? onCreateAnother() : window.location.reload()}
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
          <span className="text-[10px] bg-amber-500/20 text-amber-300 font-bold uppercase tracking-wider px-2 py-0.5 rounded-full">{lead.photo ? 'Design received' : 'Walkthrough requested'}</span>
          <h4 className="text-sm font-semibold text-amber-200 mt-2">{lead.photo ? 'Your design is with our Stone & Timber team' : 'Your walkthrough request is with our Stone & Timber team'}</h4>
          <p className="text-xs text-stone-300 mt-1 leading-relaxed">We'll email you within 1–4 business days.</p>
        </>)}
        {lead.status === 'approved_by_mason' && (<>
          <span className="text-[10px] bg-emerald-500/20 text-emerald-300 font-bold uppercase tracking-wider px-2 py-0.5 rounded-full">Official Bid Approved</span>
          <h4 className="text-sm font-semibold text-emerald-200 mt-2">Reviewed by our team</h4>
          <p className="text-xs text-stone-300 mt-1 leading-relaxed">Your specs and schedule have been verified. Review the approved estimate below. A phone number is shared only after the project deposit is paid.</p>
        </>)}
        {(lead.status === 'accepted_by_client' || lead.status === 'deposit_paid') && (<>
          <span className="text-[10px] bg-emerald-500/30 text-emerald-200 font-bold uppercase tracking-wider px-2 py-0.5 rounded-full">Project Booked</span>
          <h4 className="text-sm font-semibold text-emerald-200 mt-2">Bid accepted</h4>
          <p className="text-xs text-stone-300 mt-1 leading-relaxed">{lead.status === 'deposit_paid' ? 'Your project deposit is received. It is credited in full toward your build. Our team will call you soon.' : 'We will email you next steps. Phone numbers are shared after the project deposit is paid.'}</p>
        </>)}
      </div>
    </div>

    {lead.photo && lead.transformedImageBase64 && (
      <div className="space-y-2">
        <BeforeAfterSlider originalPhoto={lead.photo} transformedImage={lead.transformedImageBase64} />
        <ConceptDisclaimer />
      </div>
    )}

    <div className={`bg-[#121316] rounded-3xl p-5 border border-white/10 space-y-2.5 ${lead.status === 'pending_mason' ? '' : 'hidden'}`}>
      <h4 className="text-sm font-semibold text-stone-200 mb-1">Project specs</h4>
      <SpecRow label="Stone & wood" value={craftModeLabel(lead.craftMode)} />
      <SpecRow label="Colour" value={lead.palette ? paletteLabel(lead.palette) : '—'} />
      <SpecRow label="Comfortable budget" value={lead.comfortBudget ? comfortBudgetLabel(lead.comfortBudget) : '—'} />
      {(lead.projects ?? []).map((project) => (
        <SpecRow key={project.job} label={projectTypeLabel(project.job)} value={`${project.sqft} sq ft · ${project.stone}`} />
      ))}
      {(!lead.projects || lead.projects.length === 0) && <SpecRow label="Stone project" value={projectTypeLabel(lead.projectType)} />}
      {lead.timberAccents?.length > 0 && lead.timberAccents.map((accent) => (
        <SpecRow key={accent} label={jobTypeLabel(accent)} value={[isTimberItem(accent) ? timberSizeSummary(accent, lead.timberSizes?.[accent]) : '', isTimberItem(accent) ? displayOutdoorTimber(lead.timberType) : lead.timberType, lead.timberTone].filter(Boolean).join(' · ')} />
      ))}
      <SpecRow label="Stone" value={lead.stoneStyle} />
      <SpecRow label="Estimate" value={lead.estimate?.low ? formatClientEstimateRange(lead.estimate) : budgetTierLabel(lead.budget)} />
      <p className="text-[11px] text-stone-500 leading-relaxed">{lead.estimate?.low ? ESTIMATE_RANGE_NOTE : BUILDER_CONFIRMS_PRICE}</p>
      {(lead.projects ?? []).some((project) => project.job === 'house_veneer') || lead.projectType === 'house_veneer' ? <p className="text-[11px] text-amber-200 leading-relaxed">{VENEER_WALL_PREP_NOTE}</p> : null}
      {lead.needsCustomReview && <HigherCostNote />}
      {lead.stepsOmitted && <p className="text-xs text-amber-200 leading-relaxed">{STEPS_OMITTED_TRADES_NOTE}</p>}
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
                  <span className="text-sm text-stone-300">Project deposit</span>
                  <span className="text-sm font-semibold text-amber-300">{formatCadFromCents(fees.depositCents)}</span>
                </div>
                <p className="text-[11px] text-stone-500">{PROJECT_DEPOSIT_LINE} Balance paid directly to our team {formatCadFromCents(fees.dueCents)}.</p>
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

const MasonLeadCard: React.FC<{ lead: Lead; onClaim: (id: string, bid: MasonBid) => void; onRequestedChange?: (value: boolean) => void }> = ({ lead, onClaim, onRequestedChange }) => {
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
        {lead.palette && <span className="text-[10px] text-stone-400">{paletteLabel(lead.palette)}</span>}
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
            <h4 className="text-sm font-semibold text-stone-100">{clientDisplayName(lead.clientName)}</h4>
            <p className="text-[11px] text-stone-400 flex items-center gap-1 mt-0.5"><MapPin size={11} />{lead.location}</p>
            {lead.phone && <p className="text-[11px] text-stone-400 flex items-center gap-1 mt-0.5"><Phone size={11} />{lead.phone}</p>}
          </div>
          <button onClick={() => setExpanded(!expanded)} className="text-[10px] bg-white/5 border border-white/10 text-stone-300 px-2.5 py-1.5 rounded-lg hover:text-white transition flex items-center gap-1">
            {expanded ? 'Collapse' : 'Open Desk'} <ChevronRight size={11} className={expanded ? 'rotate-90' : ''} />
          </button>
        </div>

        <div className="bg-black/20 rounded-xl p-3 space-y-1.5">
          {(lead.projects ?? []).length > 0
            ? lead.projects.map((project) => <SpecRow key={project.job} label={projectTypeLabel(project.job)} value={`${project.sqft} sq ft · ${project.stone}`} />)
            : <SpecRow label="Stone project" value={projectTypeLabel(lead.projectType)} />}
          {lead.palette && <SpecRow label="Colour" value={paletteLabel(lead.palette)} />}
          {lead.comfortBudget && <SpecRow label="Budget in mind" value={comfortBudgetLabel(lead.comfortBudget)} />}
          {(!lead.projects || lead.projects.length === 0) && <SpecRow label="Stone" value={lead.stoneStyle} />}
          {accents.length > 0 && accents.map((accent) => (
            <SpecRow key={accent} label={jobTypeLabel(accent)} value={[isTimberItem(accent) ? timberSizeSummary(accent, lead.timberSizes?.[accent]) : '', isTimberItem(accent) ? displayOutdoorTimber(lead.timberType) : lead.timberType, lead.timberTone].filter(Boolean).join(' · ')} />
          ))}
          {lead.needsCustomReview && <p className="text-[11px] font-semibold text-amber-200">Custom details mentioned</p>}
          {lead.stepsOmitted && <p className="text-[11px] font-semibold text-amber-200">{STEPS_OMITTED_TRADES_NOTE}</p>}
          <label className="flex items-start gap-2 text-[11px] text-stone-200">
            <input
              type="checkbox"
              checked={Boolean(lead.clientRequestedChanges)}
              onChange={(event) => onRequestedChange?.(event.target.checked)}
              className="mt-0.5"
            />
            Client requested changes
          </label>
          {tradeSplitLines(lead.estimate ?? {}).map((line) => <SpecRow key={line.label} label={line.label} value={line.value} />)}
          {lead.setting === 'indoor' && <SpecRow label="Project" value="Indoor fireplace" />}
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
                  <span className="text-stone-400">Project deposit (client, credited in full toward the build)</span>
                  <span className="text-stone-400">${(clientTotal - contractorNet).toLocaleString()}</span>
                </div>
                <div className="border-t border-amber-600/20 pt-2 flex justify-between items-center">
                  <span className="text-sm font-semibold text-stone-200">Customer bid</span>
                  <span className="font-serif text-2xl font-bold text-emerald-300">${clientTotal.toLocaleString()}</span>
                </div>
                <p className="text-[11px] text-stone-200 leading-relaxed">{DIRECT_PAY_NOTE}</p>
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
            <div className="flex-1"><p className="text-xs font-semibold text-emerald-200">Client accepted — schedule site visit</p><p className="text-[10px] text-stone-400 mt-0.5">Contact {clientDisplayName(lead.clientName)} within 48 hrs</p></div>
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
  <div className="bg-[#121316] rounded-3xl p-6 border border-white/10 space-y-4">
    <h3 className="text-lg font-semibold text-stone-100 flex items-center gap-2">{icon}{title}</h3>
    {children}
  </div>
);

const HigherCostNote: React.FC = () => (
  <p className="rounded-xl border border-[#C5A059] bg-[#C5A059]/10 px-3 py-2 text-[11px] leading-relaxed text-amber-100">{HIGHER_COST_NOTE}</p>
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
