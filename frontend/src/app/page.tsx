"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { BrandIcon, DemandLensLogo } from "@/components/BrandMark";
import { getToken } from "@/lib/auth";

function subscribeSession(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  return () => window.removeEventListener("storage", onStoreChange);
}

function getSessionSnapshot() {
  return Boolean(getToken());
}

function getServerSessionSnapshot() {
  return false;
}

const PREVIEW_BUSINESSES = [
  {
    name: "North Coast Supply",
    dataset: "north_coast_q3_sales.csv · 18,420 rows",
    title: "North Coast Supply — Weekly Outlook",
    avg: "14,820",
    next: "15,490",
    mae: "42.8",
    areaPath:
      "M 40 124 L 110 116 L 180 120 L 250 102 L 320 108 L 390 92 L 460 80 L 460 155 L 40 155 Z",
    histPath:
      "M 40 124 L 110 116 L 180 120 L 250 102 L 320 108 L 390 92 L 460 80",
    fcstPath: "M 460 80 L 515 70 L 568 60 L 620 50",
    naivePath: "M 40 112 L 460 92 L 620 92",
    splitY: 80,
    w1Y: 70,
    w2Y: 60,
    endY: 50,
    brief:
      "Merino knitwear and waxed carry goods lead a +4.5% projected lift; model outperforms naive baseline by 30.3% on MAE.",
  },
  {
    name: "Harborline Home",
    dataset: "harborline_home_fy26.xlsx · 24,180 rows",
    title: "Harborline Home — Weekly Outlook",
    avg: "9,640",
    next: "10,310",
    mae: "31.4",
    areaPath:
      "M 40 132 L 110 126 L 180 112 L 250 118 L 320 98 L 390 90 L 460 72 L 460 155 L 40 155 Z",
    histPath:
      "M 40 132 L 110 126 L 180 112 L 250 118 L 320 98 L 390 90 L 460 72",
    fcstPath: "M 460 72 L 515 62 L 568 54 L 620 42",
    naivePath: "M 40 122 L 460 100 L 620 100",
    splitY: 72,
    w1Y: 62,
    w2Y: 54,
    endY: 42,
    brief:
      "Stoneware and linen dining lines show sustained 4-week acceleration; safety stock increase recommended for top 6 SKUs.",
  },
  {
    name: "Pacific Pantry",
    dataset: "pacific_pantry_weekly.csv · 12,950 rows",
    title: "Pacific Pantry — Weekly Outlook",
    avg: "21,150",
    next: "21,890",
    mae: "54.2",
    areaPath:
      "M 40 108 L 110 104 L 180 110 L 250 96 L 320 100 L 390 88 L 460 84 L 460 155 L 40 155 Z",
    histPath:
      "M 40 108 L 110 104 L 180 110 L 250 96 L 320 100 L 390 88 L 460 84",
    fcstPath: "M 460 84 L 515 76 L 568 70 L 620 64",
    naivePath: "M 40 104 L 460 96 L 620 96",
    splitY: 84,
    w1Y: 76,
    w2Y: 70,
    endY: 64,
    brief:
      "Whole-bean subscription replenishment remains steady with +3.5% holiday lift; seasonal tea blends flagged for watchlist.",
  },
] as const;

const WORKFLOW_STAGES = [
  {
    num: "01",
    label: "Upload & Schema Map",
    eyebrow: "Stage 01 · Data Ingestion",
    title: "Import CSV or XLSX sales ledgers",
    desc: "Drop in POS, ERP, or e-commerce exports. DemandLens automatically detects date, SKU, and quantity columns while preserving multi-business separation.",
    m1l: "Detected format",
    m1v: "CSV / XLSX",
    m2l: "Required fields",
    m2v: "Date · SKU · Qty",
    m3l: "Validation",
    m3v: "100% typed",
    foot: "Supports weekly or daily transactional exports up to 50 MB.",
  },
  {
    num: "02",
    label: "Prepare & Clean",
    eyebrow: "Stage 02 · Data Preparation",
    title: "Clean anomalies and align weekly buckets",
    desc: "Missing dates, duplicate rows, and negative return spikes are flagged in an auditable cleaning report before any model runs.",
    m1l: "Bucket cadence",
    m1v: "ISO Weekly",
    m2l: "Outlier handling",
    m2v: "Flagged",
    m3l: "Audit trail",
    m3v: "Full log",
    foot: "Every cleaned row is traceable back to your original upload.",
  },
  {
    num: "03",
    label: "SKU Trajectory Analysis",
    eyebrow: "Stage 03 · SKU Analysis",
    title: "Isolate rising and declining products",
    desc: "Rank your active catalog by weekly velocity, spot accelerating winners, and surface declining items before inventory ties up capital.",
    m1l: "Active SKUs",
    m1v: "Catalog-wide",
    m2l: "Momentum",
    m2v: "12-wk Delta",
    m3l: "Watchlist",
    m3v: "Decline flags",
    foot: "Search and inspect every product series across your active dataset.",
  },
  {
    num: "04",
    label: "1–3 Week Forecasting",
    eyebrow: "Stage 04 · Demand Forecasting",
    title: "Project 1 to 3-week demand horizons",
    desc: "Generate SKU-level weekly forecasts using recursive moving averages with clear visual separation between observed history and projected expectations.",
    m1l: "Horizon window",
    m1v: "1–3 Weeks",
    m2l: "Method",
    m2v: "Recursive MA(3)",
    m3l: "Granularity",
    m3v: "SKU Level",
    foot: "Re-run projections instantly whenever a new weekly export arrives.",
  },
  {
    num: "05",
    label: "Holdout Evaluation",
    eyebrow: "Stage 05 · Forecast Evaluation",
    title: "Benchmark every run against naive baselines",
    desc: "Review rolling-origin MAE and RMSE side by side with a naive persistence baseline so your team knows exact forecast reliability before committing.",
    m1l: "Error metrics",
    m1v: "MAE & RMSE",
    m2l: "Benchmark",
    m2v: "Naive Baseline",
    m3l: "Evaluation",
    m3v: "Rolling-origin",
    foot: "Measured across held-out origins for transparent accuracy reporting.",
  },
  {
    num: "06",
    label: "Demand Signals",
    eyebrow: "Stage 06 · Demand Signals",
    title: "Translate demand patterns into clear decisions",
    desc: "Bring observed sales, forecast outputs, and calculated evaluation metrics together for clearer business decisions.",
    m1l: "Analysis",
    m1v: "SKU-level",
    m2l: "Focus",
    m2v: "Demand patterns",
    m3l: "Evidence",
    m3v: "Sales + forecast",
    foot: "Grounded in observed sales history and calculated forecast metrics.",
  },
] as const;

const HORIZON_SIMULATOR: Record<
  1 | 2 | 3,
  {
    title: string;
    lift: string;
    vol: string;
    mae: number;
    naiveMae: number;
    rmse: number;
    naiveRmse: number;
  }
> = {
  1: {
    title: "1-Week Aggregate Demand Outlook",
    lift: "+4.5% projected lift",
    vol: "15,490",
    mae: 38.4,
    naiveMae: 61.4,
    rmse: 51.9,
    naiveRmse: 84.1,
  },
  2: {
    title: "2-Week Aggregate Demand Outlook",
    lift: "+5.0% projected lift",
    vol: "31,330",
    mae: 40.6,
    naiveMae: 61.4,
    rmse: 55.1,
    naiveRmse: 84.1,
  },
  3: {
    title: "3-Week Aggregate Demand Outlook",
    lift: "+5.4% projected lift",
    vol: "47,450",
    mae: 42.8,
    naiveMae: 61.4,
    rmse: 58.2,
    naiveRmse: 84.1,
  },
};

const AUDIENCE_GROUPS = [
  {
    index: "01",
    title: "Retail operators",
    desc: "Plan store replenishment using weekly SKU demand signals rather than end-of-month guesswork.",
  },
  {
    index: "02",
    title: "E-commerce teams",
    desc: "Track shifting online velocity and anticipate short-term demand spikes across active catalogs.",
  },
  {
    index: "03",
    title: "Wholesale buyers",
    desc: "Evaluate bulk reorder patterns and spot softening product lines before capital is tied up.",
  },
  {
    index: "04",
    title: "Inventory analysts",
    desc: "Inspect MAE, RMSE, and naive baseline comparisons with complete methodological transparency.",
  },
] as const;

export default function LandingPage() {
  const hasSession = useSyncExternalStore(
    subscribeSession,
    getSessionSnapshot,
    getServerSessionSnapshot
  );

  const [selectedBizIdx, setSelectedBizIdx] = useState(0);
  const [selectedStageIdx, setSelectedStageIdx] = useState(0);
  const [selectedHorizon, setSelectedHorizon] = useState<1 | 2 | 3>(3);
  const [isScrolled, setIsScrolled] = useState(false);

  const workflowRef = useRef<HTMLElement | null>(null);
  const evalRef = useRef<HTMLElement | null>(null);
  const audienceRef = useRef<HTMLElement | null>(null);
  const ctaRef = useRef<HTMLElement | null>(null);

  const [workflowVisible, setWorkflowVisible] = useState(false);
  const [evalVisible, setEvalVisible] = useState(false);
  const [audienceVisible, setAudienceVisible] = useState(false);
  const [ctaVisible, setCtaVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const targets: Array<[HTMLElement | null, () => void]> = [
      [workflowRef.current, () => setWorkflowVisible(true)],
      [evalRef.current, () => setEvalVisible(true)],
      [audienceRef.current, () => setAudienceVisible(true)],
      [ctaRef.current, () => setCtaVisible(true)],
    ];
    if (typeof IntersectionObserver === "undefined") {
      targets.forEach(([, show]) => show());
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const match = targets.find(([el]) => el === entry.target);
            if (match) {
              match[1]();
              observer.unobserve(entry.target);
            }
          }
        }
      },
      { threshold: 0.14 }
    );
    targets.forEach(([el]) => {
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, []);

  const biz = PREVIEW_BUSINESSES[selectedBizIdx];
  const stage = WORKFLOW_STAGES[selectedStageIdx];
  const horizonData = HORIZON_SIMULATOR[selectedHorizon];

  const maeRatio = Math.round((horizonData.mae / horizonData.naiveMae) * 100);
  const rmseRatio = Math.round(
    (horizonData.rmse / horizonData.naiveRmse) * 100
  );

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-on-canvas font-body antialiased">
      {/* Sticky Three-Zone Architectural Navigation */}
      <header
        className={`sticky top-0 z-40 transition-all duration-200 ${
          isScrolled
            ? "backdrop-blur-md bg-[#0f171d]/80 border-b border-white/[0.06] shadow-[0_8px_30px_-18px_rgba(0,0,0,0.8)]"
            : "bg-surface-deep/90 backdrop-blur-md border-b border-white/[0.05]"
        }`}
      >
        <div className="max-w-[1200px] mx-auto px-lg lg:px-2xl h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="flex items-center text-on-surface rounded-sm whitespace-nowrap shrink-0"
          >
            <DemandLensLogo size={24} />
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-xl"
          >
            <a
              href="#signal-stage"
              className="font-label text-label-md text-secondary-muted hover:text-on-surface hover:underline underline-offset-4 transition-colors duration-state-change ease-state-change whitespace-nowrap shrink-0"
            >
              Signal studio
            </a>
            <a
              href="#workflow"
              className="font-label text-label-md text-secondary-muted hover:text-on-surface hover:underline underline-offset-4 transition-colors duration-state-change ease-state-change whitespace-nowrap shrink-0"
            >
              Workflow
            </a>
            <a
              href="#capabilities"
              className="font-label text-label-md text-secondary-muted hover:text-on-surface hover:underline underline-offset-4 transition-colors duration-state-change ease-state-change whitespace-nowrap shrink-0"
            >
              Evaluation
            </a>
            <a
              href="#audience"
              className="font-label text-label-md text-secondary-muted hover:text-on-surface hover:underline underline-offset-4 transition-colors duration-state-change ease-state-change whitespace-nowrap shrink-0"
            >
              Teams
            </a>
          </nav>

          <div className="flex items-center gap-md shrink-0">
            <Link
              href={hasSession ? "/dashboard" : "/login"}
              className="hidden sm:inline-flex font-label text-label-md text-secondary-muted hover:text-on-surface hover:underline underline-offset-4 transition-colors duration-state-change ease-state-change whitespace-nowrap shrink-0"
            >
              {hasSession ? "Dashboard" : "Sign in"}
            </Link>
            <Link
              href={hasSession ? "/dashboard" : "/register"}
              className="inline-flex items-center justify-center px-4 py-2 rounded bg-primary text-on-primary hover:bg-primary-hover transition-colors duration-state-change ease-state-change whitespace-nowrap shrink-0"
            >
              <span className="font-label text-label-md">
                {hasSession ? "Open workspace" : "Create workspace"}
              </span>
            </Link>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Cinematic Hero Stage */}
        <section className="relative overflow-hidden border-b border-white/[0.08] bg-surface-deep dl-hero-atmosphere">
          <svg
            className="absolute inset-0 w-full h-full pointer-events-none opacity-15 [mask-image:radial-gradient(ellipse_80%_70%_at_50%_40%,#000_40%,transparent_100%)]"
            preserveAspectRatio="none"
            viewBox="0 0 1200 640"
            fill="none"
            aria-hidden="true"
          >
            <line x1="0" y1="160" x2="1200" y2="160" stroke="#334B4F" strokeWidth="1" />
            <line x1="0" y1="320" x2="1200" y2="320" stroke="#334B4F" strokeWidth="1" />
            <line x1="0" y1="480" x2="1200" y2="480" stroke="#334B4F" strokeWidth="1" />
            <line x1="300" y1="0" x2="300" y2="640" stroke="#334B4F" strokeWidth="1" />
            <line x1="600" y1="0" x2="600" y2="640" stroke="#334B4F" strokeWidth="1" />
            <line x1="900" y1="0" x2="900" y2="640" stroke="#334B4F" strokeWidth="1" />
          </svg>

          <div className="relative max-w-[1200px] mx-auto px-lg lg:px-2xl py-2xl lg:py-3xl">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-2xl items-center">
              {/* Left Editorial Thesis */}
              <div className="lg:col-span-5 flex flex-col gap-lg">
                <p
                  className="font-eyebrow text-eyebrow uppercase text-chart-forecast animate-fade-up"
                  style={{ animationDelay: "40ms" }}
                >
                  Multi-Business Demand Intelligence
                </p>
                <h1
                  className="font-headline text-display-lg-mobile lg:text-display-lg tracking-[-0.02em] leading-[1.08] text-on-surface text-balance animate-fade-up"
                  style={{ animationDelay: "110ms" }}
                >
                  Clarity in every signal.
                </h1>
                <p
                  className="font-body text-body-lg text-secondary-muted text-pretty max-w-prose animate-fade-up"
                  style={{ animationDelay: "180ms" }}
                >
                  Turn historical sales exports into holdout-validated 3-week demand forecasts and clear, grounded executive briefs.
                </p>
                <div
                  className="flex flex-wrap items-center gap-md pt-xs animate-fade-up"
                  style={{ animationDelay: "250ms" }}
                >
                  <Link
                    href={hasSession ? "/dashboard" : "/register"}
                    className="group relative overflow-hidden inline-flex items-center justify-center gap-sm px-5 py-2.5 rounded bg-primary text-on-primary hover:bg-primary-hover hover:-translate-y-0.5 hover:shadow-[0_8px_24px_-6px_rgba(143,192,218,0.28)] transition-all duration-200 whitespace-nowrap shrink-0"
                  >
                    <span className="font-label text-label-lg">
                      {hasSession ? "Open workspace" : "Create workspace"}
                    </span>
                    <BrandIcon
                      name="arrow_forward"
                      className="h-[18px] w-[18px] transition-transform duration-200 group-hover:translate-x-0.5"
                    />
                  </Link>
                  <a
                    href="#signal-stage"
                    className="inline-flex items-center justify-center gap-sm px-4 py-2.5 rounded bg-surface-deep/80 text-on-surface border border-white/[0.08] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)] hover:border-chart-forecast/40 hover:bg-surface-elevated transition-colors duration-state-change ease-state-change whitespace-nowrap shrink-0"
                  >
                    <BrandIcon name="query_stats" className="h-[18px] w-[18px] text-chart-forecast" />
                    <span className="font-label text-label-md">
                      Inspect live preview
                    </span>
                  </a>
                </div>

                <div
                  className="pt-md border-t border-white/[0.08] flex flex-wrap items-center gap-x-md gap-y-xs font-body text-body-sm text-secondary-muted animate-fade-up"
                  style={{ animationDelay: "310ms" }}
                >
                  <span>CSV &amp; XLSX ingestion</span>
                  <span aria-hidden="true">·</span>
                  <span>1–3 week horizons</span>
                  <span aria-hidden="true">·</span>
                  <span>Rolling-origin MAE / RMSE</span>
                </div>
              </div>

              {/* Right Interactive Multi-Business Signal Stage */}
              <div id="signal-stage" className="relative lg:col-span-7 animate-fade-up" style={{ animationDelay: "180ms" }}>
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-8 -z-0 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(143,192,218,0.14)_0%,rgba(18,78,102,0.06)_45%,transparent_75%)] blur-2xl"
                />
                <div className="relative dl-surface-accent rounded-lg overflow-hidden border border-white/[0.08] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06),0_24px_48px_-24px_rgba(0,0,0,0.85)]">
                  <div className="bg-canvas/90 px-lg py-sm border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-sm">
                    <div
                      role="tablist"
                      aria-label="Sample business workspace"
                      className="grid grid-cols-3 relative rounded-md bg-surface-deep/70 p-0.5 border border-white/[0.06]"
                    >
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc((100%-4px)/3)] rounded bg-primary transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
                        style={{
                          transform: `translateX(${selectedBizIdx * 100}%)`,
                        }}
                      />
                      {PREVIEW_BUSINESSES.map((item, idx) => {
                        const active = idx === selectedBizIdx;
                        return (
                          <button
                            key={item.name}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => setSelectedBizIdx(idx)}
                            className={`relative z-10 px-sm py-xs rounded font-label text-label-md transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
                              active
                                ? "text-on-primary"
                                : "text-secondary-muted hover:text-on-surface"
                            }`}
                          >
                            {item.name}
                          </button>
                        );
                      })}
                    </div>
                    <span className="font-metric text-metric-sm text-chart-forecast whitespace-nowrap">
                      Sample series
                    </span>
                  </div>

                  <div key={selectedBizIdx} className="p-lg lg:p-xl flex flex-col gap-lg animate-panel-enter">
                    <div className="flex flex-wrap items-start justify-between gap-md">
                      <div className="flex flex-col gap-xs">
                        <span className="font-metric text-metric-sm text-secondary-muted">
                          {biz.dataset}
                        </span>
                        <h2 className="font-title text-title-lg text-on-surface-elevated">
                          {biz.title}
                        </h2>
                      </div>
                      <div className="flex items-center gap-md">
                        <span className="inline-flex items-center gap-xs font-body text-body-sm text-secondary-muted">
                          <span className="w-3 h-0.5 bg-chart-historical inline-block" />
                          History
                        </span>
                        <span className="inline-flex items-center gap-xs font-body text-body-sm text-chart-forecast">
                          <span className="w-3 h-0.5 border-t-2 border-dashed border-chart-forecast inline-block" />
                          Forecast
                        </span>
                      </div>
                    </div>

                    {/* Clean Tonal Metric Strip (no nested double boxes) */}
                    <div className="grid grid-cols-3 divide-x divide-outline/20 rounded-md bg-surface-deep/75">
                      <div className="px-md py-sm flex flex-col gap-xs">
                        <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                          Weekly avg
                        </span>
                        <span className="font-metric text-metric-lg text-on-surface tabular-nums">
                          {biz.avg}
                        </span>
                      </div>
                      <div className="px-md py-sm flex flex-col gap-xs">
                        <span className="font-eyebrow text-eyebrow uppercase text-chart-forecast">
                          Next-wk outlook
                        </span>
                        <span className="font-metric text-metric-lg text-chart-forecast tabular-nums">
                          {biz.next}
                        </span>
                      </div>
                      <div className="px-md py-sm flex flex-col gap-xs">
                        <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                          Model MAE
                        </span>
                        <span className="font-metric text-metric-lg text-on-surface tabular-nums">
                          {biz.mae}
                        </span>
                      </div>
                    </div>

                    {/* Signal Chart Canvas */}
                    <div className="bg-surface-deep/85 rounded-md p-md">
                      <svg
                        viewBox="0 0 640 190"
                        className="w-full h-auto"
                        role="img"
                        aria-label="Interactive historical and forecasted demand chart"
                      >
                        <defs>
                          <linearGradient
                            id="hero-hist-area"
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop offset="0%" stopColor="#4A7D97" stopOpacity="0.28" />
                            <stop offset="100%" stopColor="#4A7D97" stopOpacity="0.02" />
                          </linearGradient>
                        </defs>
                        <line x1="40" y1="30" x2="620" y2="30" stroke="#334B4F" strokeWidth="1" strokeDasharray="3 4" />
                        <line x1="40" y1="80" x2="620" y2="80" stroke="#334B4F" strokeWidth="1" strokeDasharray="3 4" />
                        <line x1="40" y1="130" x2="620" y2="130" stroke="#334B4F" strokeWidth="1" strokeDasharray="3 4" />
                        <line x1="460" y1="16" x2="460" y2="155" stroke="#748D92" strokeOpacity="0.6" strokeWidth="1" strokeDasharray="4 4" />
                        <rect x="460" y="16" width="160" height="139" fill="#2F647D" fillOpacity="0.14" />
                        <text
                          x="470"
                          y="29"
                          fill="#8FC0DA"
                          fontFamily="var(--font-body)"
                          fontSize="9"
                          fontWeight="600"
                          letterSpacing="0.8"
                        >
                          FORECAST HORIZON
                        </text>

                        <text x="8" y="34" fill="#9EB7BC" fontFamily="var(--font-metric)" fontSize="10">
                          18k
                        </text>
                        <text x="8" y="84" fill="#9EB7BC" fontFamily="var(--font-metric)" fontSize="10">
                          15k
                        </text>
                        <text x="8" y="134" fill="#9EB7BC" fontFamily="var(--font-metric)" fontSize="10">
                          12k
                        </text>

                        <path d={biz.areaPath} fill="url(#hero-hist-area)" />
                        <path
                          d={biz.naivePath}
                          fill="none"
                          stroke="#748D92"
                          strokeWidth="1.25"
                          strokeDasharray="3 4"
                        />
                        <path
                          d={biz.histPath}
                          fill="none"
                          stroke="#4A7D97"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="dl-draw-hist"
                        />
                        <path
                          d={biz.fcstPath}
                          fill="none"
                          stroke="#8FC0DA"
                          strokeWidth="2.5"
                          strokeDasharray="6 4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="dl-draw-fcst"
                        />

                        <circle cx="460" cy={biz.splitY} r="4" fill="#4A7D97" stroke="#141D23" strokeWidth="1.5" />
                        <circle cx="515" cy={biz.w1Y} r="3.5" fill="#8FC0DA" stroke="#141D23" strokeWidth="1.5" />
                        <circle cx="568" cy={biz.w2Y} r="3.5" fill="#8FC0DA" stroke="#141D23" strokeWidth="1.5" />
                        <circle cx="620" cy={biz.endY} r="4.5" fill="#8FC0DA" stroke="#141D23" strokeWidth="1.5" />

                        <text x="36" y="176" fill="#9EB7BC" fontFamily="var(--font-metric)" fontSize="10">
                          W01
                        </text>
                        <text x="242" y="176" fill="#9EB7BC" fontFamily="var(--font-metric)" fontSize="10">
                          W07
                        </text>
                        <text x="450" y="176" fill="#9EB7BC" fontFamily="var(--font-metric)" fontSize="10">
                          W13
                        </text>
                        <text x="506" y="176" fill="#8FC0DA" fontFamily="var(--font-metric)" fontSize="10">
                          W+1
                        </text>
                        <text x="558" y="176" fill="#8FC0DA" fontFamily="var(--font-metric)" fontSize="10">
                          W+2
                        </text>
                        <text x="604" y="176" fill="#8FC0DA" fontFamily="var(--font-metric)" fontSize="10">
                          W+3
                        </text>
                      </svg>
                    </div>

                    <div className="pt-sm border-t border-outline/15 flex items-start gap-sm">
                      <BrandIcon
                        name="auto_awesome"
                        className="h-[18px] w-[18px] text-chart-forecast mt-0.5"
                      />
                      <p className="font-body text-body-sm text-on-surface">
                        {biz.brief}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Interactive 6-Stage Workflow Explorer */}
        <section
          ref={workflowRef}
          id="workflow"
          className={`max-w-[1200px] mx-auto px-lg lg:px-2xl py-3xl border-b border-white/[0.08] transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            workflowVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-3"
          }`}
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-lg mb-2xl">
            <div className="max-w-xl">
              <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                Pipeline Architecture
              </span>
              <h2 className="font-headline text-headline-lg-mobile lg:text-headline-lg tracking-[-0.02em] leading-[1.08] text-on-surface mt-sm text-balance">
                From raw export to clear action.
              </h2>
            </div>
            <p className="font-body text-body-md text-secondary-muted max-w-md">
              Inspect each step of how DemandLens converts transactional spreadsheets into verified weekly forecasts.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-xl items-stretch">
            <div className="relative lg:col-span-5 flex flex-col gap-xs">
              {WORKFLOW_STAGES.map((item, idx) => {
                const active = idx === selectedStageIdx;
                return (
                  <button
                    key={item.num}
                    type="button"
                    onClick={() => setSelectedStageIdx(idx)}
                    className={`relative text-left px-md py-md rounded-md flex items-center justify-between gap-md transition-all duration-200 cursor-pointer ${
                      active
                        ? "dl-surface-accent border border-white/[0.1] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)] text-on-surface"
                        : "bg-surface-deep/75 border border-white/[0.06] text-secondary-muted hover:text-on-surface hover:bg-surface-elevated/60"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`absolute left-0 top-2 bottom-2 w-0.5 rounded-full bg-chart-forecast transition-all duration-200 ${
                        active ? "opacity-100 scale-y-100" : "opacity-0 scale-y-50"
                      }`}
                    />
                    <div className="flex items-center gap-md">
                      <span
                        className={`font-metric text-metric-sm tabular-nums ${
                          active ? "text-chart-forecast" : "text-secondary-muted"
                        }`}
                      >
                        {item.num}
                      </span>
                      <span className="font-label text-label-lg">
                        {item.label}
                      </span>
                    </div>
                    <BrandIcon
                      name="chevron_right"
                      className={`h-[18px] w-[18px] transition-transform duration-state-change ${
                        active ? "text-chart-forecast translate-x-0.5" : "text-secondary-muted"
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            <div
              key={selectedStageIdx}
              className="lg:col-span-7 dl-surface rounded-lg border border-white/[0.08] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)] p-xl flex flex-col justify-between gap-xl animate-panel-enter"
            >
              <div className="flex flex-col gap-sm">
                <span className="font-eyebrow text-eyebrow uppercase text-chart-forecast">
                  {stage.eyebrow}
                </span>
                <h3 className="font-sans text-xl font-semibold tracking-tight text-on-surface-elevated text-balance">
                  {stage.title}
                </h3>
                <p className="font-body text-body-md text-secondary-muted max-w-prose">
                  {stage.desc}
                </p>
              </div>

              <div className="bg-surface-deep/75 rounded-md grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-outline/20">
                <div className="p-md flex flex-col gap-xs">
                  <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                    {stage.m1l}
                  </span>
                  <span className="font-metric text-metric-md text-on-surface tabular-nums">
                    {stage.m1v}
                  </span>
                </div>
                <div className="p-md flex flex-col gap-xs">
                  <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                    {stage.m2l}
                  </span>
                  <span className="font-metric text-metric-md text-chart-forecast tabular-nums">
                    {stage.m2v}
                  </span>
                </div>
                <div className="p-md flex flex-col gap-xs">
                  <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                    {stage.m3l}
                  </span>
                  <span className="font-metric text-metric-md text-on-surface tabular-nums">
                    {stage.m3v}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-md pt-md border-t border-outline/20">
                <span className="font-body text-body-sm text-secondary-muted">
                  {stage.foot}
                </span>
                <Link
                  href={hasSession ? "/dashboard" : "/register"}
                  className="font-label text-label-md text-chart-forecast hover:underline shrink-0 whitespace-nowrap"
                >
                  Try with your data
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Interactive Horizon & Baseline Evaluation Showcase */}
        <section
          ref={evalRef}
          id="capabilities"
          className={`max-w-[1200px] mx-auto px-lg lg:px-2xl py-3xl border-b border-white/[0.08] transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            evalVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-3"
          }`}
        >
          <div className="mb-2xl flex flex-col md:flex-row md:items-end justify-between gap-lg">
            <div className="max-w-2xl">
              <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                Forecast Evaluation
              </span>
              <h2 className="font-headline text-headline-lg-mobile lg:text-headline-lg tracking-[-0.02em] leading-[1.08] text-on-surface mt-sm text-balance">
                Every projection benchmarked against reality.
              </h2>
            </div>

            <div
              role="group"
              aria-label="Horizon simulator"
              className="relative grid grid-cols-3 bg-surface-deep border border-white/[0.08] rounded-md p-xs self-start"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/3)] rounded bg-primary transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{
                  transform: `translateX(${(selectedHorizon - 1) * 100}%)`,
                }}
              />
              {([1, 2, 3] as const).map((w) => {
                const active = selectedHorizon === w;
                return (
                  <button
                    key={w}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedHorizon(w)}
                    className={`relative z-10 px-md py-xs rounded font-label text-label-md transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? "text-on-primary"
                        : "text-secondary-muted hover:text-on-surface"
                    }`}
                  >
                    {w}-Week
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-lg items-stretch">
            <article className="md:col-span-7 dl-surface rounded-lg border border-white/[0.08] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)] p-xl flex flex-col justify-between gap-lg">
              <div className="flex flex-wrap items-baseline justify-between gap-md">
                <div className="flex flex-col gap-xs">
                  <span className="font-eyebrow text-eyebrow uppercase text-chart-forecast">
                    Active Horizon · {horizonData.lift}
                  </span>
                  <h3 className="font-title text-title-lg text-on-surface-elevated">
                    {horizonData.title}
                  </h3>
                </div>
                <span
                  key={selectedHorizon}
                  className="font-metric text-metric-lg text-chart-forecast tabular-nums animate-panel-enter"
                >
                  {horizonData.vol} units
                </span>
              </div>

              {/* Visual Error Comparison Bars */}
              <div className="bg-surface-deep/75 rounded-md p-lg grid grid-cols-1 sm:grid-cols-2 gap-lg">
                <div className="flex flex-col gap-sm">
                  <div className="flex items-baseline justify-between gap-sm">
                    <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted whitespace-nowrap">
                      Model MAE
                    </span>
                    <span className="font-metric text-metric-md text-chart-forecast tabular-nums whitespace-nowrap shrink-0">
                      {horizonData.mae.toFixed(1)}{" "}
                      <span className="text-body-sm text-secondary-muted">
                        vs. {horizonData.naiveMae.toFixed(1)} naive
                      </span>
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-surface-elevated overflow-hidden">
                    <div
                      className="h-full rounded-full bg-chart-forecast transition-[width] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
                      style={{ width: evalVisible ? `${maeRatio}%` : "0%" }}
                    />
                  </div>
                  <span className="font-body text-body-sm text-secondary-muted tabular-nums">
                    {(100 - maeRatio).toFixed(0)}% lower absolute error than persistence baseline
                  </span>
                </div>

                <div className="flex flex-col gap-sm">
                  <div className="flex items-baseline justify-between gap-sm">
                    <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted whitespace-nowrap">
                      Model RMSE
                    </span>
                    <span className="font-metric text-metric-md text-chart-forecast tabular-nums whitespace-nowrap shrink-0">
                      {horizonData.rmse.toFixed(1)}{" "}
                      <span className="text-body-sm text-secondary-muted">
                        vs. {horizonData.naiveRmse.toFixed(1)} naive
                      </span>
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-surface-elevated overflow-hidden">
                    <div
                      className="h-full rounded-full bg-chart-historical transition-[width] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
                      style={{ width: evalVisible ? `${rmseRatio}%` : "0%" }}
                    />
                  </div>
                  <span className="font-body text-body-sm text-secondary-muted tabular-nums">
                    {(100 - rmseRatio).toFixed(0)}% tighter squared error dispersion
                  </span>
                </div>
              </div>
            </article>

            <article className="md:col-span-5 dl-surface rounded-lg border border-white/[0.08] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)] p-xl flex flex-col justify-between gap-lg">
              <div className="flex flex-col gap-sm">
                <span className="font-eyebrow text-eyebrow uppercase text-chart-forecast">
                  SKU &amp; Executive Signals
                </span>
                <h3 className="font-title text-title-lg text-on-surface-elevated">
                  Facts, metrics, and actions
                </h3>
                <p className="font-body text-body-md text-secondary-muted">
                  Separate observed demand shifts from statistical noise. Identify top-performing SKUs and softening lines before stockouts or excess inventory build up.
                </p>
              </div>
              <div className="flex flex-col divide-y divide-outline/15 pt-sm border-t border-outline/20">
                <div className="py-sm flex items-center justify-between gap-md">
                  <span className="font-body text-body-sm text-on-surface">
                    Merino Crewneck Knit · NC-1042
                  </span>
                  <span className="font-metric text-metric-sm text-chart-forecast tabular-nums">
                    +8.1%
                  </span>
                </div>
                <div className="py-sm flex items-center justify-between gap-md">
                  <span className="font-body text-body-sm text-on-surface">
                    Brushed Cotton Scarf · NC-5012
                  </span>
                  <span className="font-metric text-metric-sm text-warning tabular-nums">
                    -14.2%
                  </span>
                </div>
              </div>
            </article>
          </div>
        </section>

        {/* Who It Is For — Architectural Hairline Matrix */}
        <section
          ref={audienceRef}
          id="audience"
          className={`max-w-[1200px] mx-auto px-lg lg:px-2xl py-3xl border-b border-white/[0.08] transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            audienceVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-3"
          }`}
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2xl items-start">
            <div className="lg:col-span-4 flex flex-col gap-sm">
              <span className="font-eyebrow text-eyebrow uppercase text-secondary-muted">
                Who it is for
              </span>
              <h2 className="font-headline text-headline-lg-mobile lg:text-headline-lg tracking-[-0.02em] leading-[1.08] text-on-surface text-balance">
                Designed for teams who steward inventory.
              </h2>
              <p className="font-body text-body-md text-secondary-muted mt-xs">
                Built for calm weekly planning cycles without bloated spreadsheet macros or opaque forecasting models.
              </p>
            </div>
            <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-px bg-white/[0.08] border border-white/[0.08] rounded-lg overflow-hidden shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)]">
              {AUDIENCE_GROUPS.map((group) => (
                <div
                  key={group.index}
                  onMouseMove={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    e.currentTarget.style.setProperty(
                      "--mx",
                      `${e.clientX - rect.left}px`
                    );
                    e.currentTarget.style.setProperty(
                      "--my",
                      `${e.clientY - rect.top}px`
                    );
                  }}
                  className="dl-spotlight-card bg-surface-elevated p-xl flex flex-col justify-between gap-md transition-colors duration-200 hover:bg-[#32404c]"
                >
                  <span className="font-metric text-metric-sm text-chart-forecast">
                    {group.index}
                  </span>
                  <div className="flex flex-col gap-xs">
                    <h3 className="font-title text-title-lg text-on-surface-elevated">
                      {group.title}
                    </h3>
                    <p className="font-body text-body-sm text-secondary-muted">
                      {group.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Final Cinematic CTA */}
        <section
          ref={ctaRef}
          className={`relative max-w-[1200px] mx-auto px-lg lg:px-2xl py-3xl transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            ctaVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-3"
          }`}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-12 inset-y-8 -z-0 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(143,192,218,0.12)_0%,transparent_70%)] blur-2xl"
          />
          <div className="relative dl-surface-accent rounded-lg border border-white/[0.08] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)] p-xl lg:p-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-xl">
            <div className="flex flex-col gap-sm max-w-xl">
              <span className="font-eyebrow text-eyebrow uppercase text-chart-forecast">
                Get started
              </span>
              <h2 className="font-headline text-headline-lg-mobile lg:text-headline-lg tracking-[-0.02em] leading-[1.08] text-on-surface-elevated text-balance">
                Make your sales history more meaningful.
              </h2>
              <p className="font-body text-body-md text-secondary-muted">
                Create a workspace, upload your first historical dataset, and evaluate a 3-week forecast in minutes.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-md shrink-0">
              <Link
                href={hasSession ? "/dashboard" : "/login"}
                className="inline-flex items-center justify-center px-5 py-2.5 rounded bg-surface-deep text-on-surface border border-outline/25 hover:border-chart-forecast/40 hover:bg-surface-elevated transition-colors duration-state-change ease-state-change whitespace-nowrap shrink-0"
              >
                <span className="font-label text-label-md">
                  {hasSession ? "Dashboard" : "Sign in"}
                </span>
              </Link>
              <Link
                href={hasSession ? "/datasets/upload" : "/register"}
                className="inline-flex items-center justify-center px-5 py-2.5 rounded bg-primary text-on-primary hover:bg-primary-hover transition-colors duration-state-change ease-state-change whitespace-nowrap shrink-0"
              >
                <span className="font-label text-label-lg">
                  {hasSession ? "Upload dataset" : "Create workspace"}
                </span>
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-surface-deep border-t border-outline/20">
        <div className="max-w-[1200px] mx-auto px-lg lg:px-2xl py-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-lg">
          <div className="flex items-center gap-sm">
            <span className="font-title text-title-lg text-on-surface">
              DemandLens
            </span>
            <span aria-hidden="true" className="text-secondary-muted">
              ·
            </span>
            <span className="font-body text-body-sm text-secondary-muted">
              © 2026 DemandLens
            </span>
          </div>
          <nav
            aria-label="Footer navigation"
            className="flex flex-wrap items-center gap-lg"
          >
            <a
              href="#signal-stage"
              className="font-body text-body-sm text-secondary-muted hover:text-on-surface transition-colors duration-state-change ease-state-change whitespace-nowrap"
            >
              Signal studio
            </a>
            <a
              href="#workflow"
              className="font-body text-body-sm text-secondary-muted hover:text-on-surface transition-colors duration-state-change ease-state-change whitespace-nowrap"
            >
              Workflow
            </a>
            <a
              href="#capabilities"
              className="font-body text-body-sm text-secondary-muted hover:text-on-surface transition-colors duration-state-change ease-state-change whitespace-nowrap"
            >
              Evaluation
            </a>
            <Link
              href={hasSession ? "/dashboard" : "/login"}
              className="font-body text-body-sm text-secondary-muted hover:text-on-surface transition-colors duration-state-change ease-state-change whitespace-nowrap"
            >
              {hasSession ? "Dashboard" : "Sign in"}
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
