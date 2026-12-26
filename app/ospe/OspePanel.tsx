import {useEffect, useMemo, useState} from 'react';
import {
  AlertCircle,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Crosshair,
  Eye,
  Focus,
  GraduationCap,
  Layers2,
  Lock,
  RotateCcw,
  ScanEye,
  Share2,
  Sparkles,
  Timer,
  Trophy,
  X,
  XCircle,
} from 'lucide-react';
import {SYSTEMS, type SystemId} from '../anatomy';
import {HIGH_YIELD_DECKS, type HighYieldDeckId} from '../high-yield-decks';
import {ANATOMICAL_REGIONS} from '../regions';
import {SYSTEM_MESSAGE_KEYS, type Language, type MessageKey} from '../localization';
import {isOspeConfigProOnly} from '../pro-inspect/pro-access';
import {
  challengePayloadToConfig,
  isShareableOspeSource,
  type OspeChallengePayload,
} from './challenge-link';
import {OSPE_SYSTEM_ORDER, resolveOspeOptionLabel} from './engine';
import type {
  OspeAnswerRecord,
  OspeConfig,
  OspeMode,
  OspePhase,
  OspeQuestion,
  OspeQuestionCount,
  OspeSourceType,
  OspeTimerSeconds,
  OspeViewMode,
} from './types';

type Translator = (key: MessageKey, values?: Record<string, number | string>) => string;

export interface OspePanelProps {
  phase: OspePhase;
  language: Language;
  t: Translator;
  config: OspeConfig;
  isPro: boolean;
  sessionSeed: number | null;
  incomingChallenge: OspeChallengePayload | null;
  activeChallengeRef: {score: number; total: number} | null;
  shareStatus: 'idle' | 'copied' | 'failed';
  shareChallengeUrl: string | null;
  availableCount: number;
  deckCounts: Record<HighYieldDeckId, number>;
  savedCount: number;
  mistakesCount: number;
  inspectIndexLoaded: boolean;
  questionGeometryReady: boolean;
  setupErrorNotice: string | null;
  questions: OspeQuestion[];
  currentIndex: number;
  answers: OspeAnswerRecord[];
  viewMode: OspeViewMode;
  timerRemaining: number | null;
  recallRevealed: boolean;
  recallInput: string;
  summaryFocusIndex: number;
  onChangeConfig: (patch: Partial<OspeConfig>) => void;
  onToggleLanguage: () => void;
  onStartQuiz: (overrideConfig?: Partial<OspeConfig>) => void;
  onStartChallenge: () => void;
  onShareChallenge: () => void;
  onOpenProActivation: () => void;
  onCloseSetup: () => void;
  onAnswerOption: (optionId: string) => void;
  onRevealRecall: () => void;
  onRecallInputChange: (value: string) => void;
  onGradeRecall: (known: boolean) => void;
  onNextQuestion: () => void;
  onToggleViewMode: () => void;
  onRecenter: () => void;
  onExitSession: () => void;
  onFocusSummaryQuestion: (index: number) => void;
  onRetryMissed: () => void;
  onNewQuiz: () => void;
}

const MODE_OPTIONS: readonly {id: OspeMode; titleKey: MessageKey; descKey: MessageKey}[] = [
  {id: 'mcq', titleKey: 'ospe.mode.mcq', descKey: 'ospe.mode.mcqDesc'},
  {id: 'recall', titleKey: 'ospe.mode.recall', descKey: 'ospe.mode.recallDesc'},
  {id: 'theory', titleKey: 'ospe.mode.theory', descKey: 'ospe.mode.theoryDesc'},
];

const COUNT_OPTIONS: readonly OspeQuestionCount[] = [5, 10, 20];
const TIMER_OPTIONS: readonly OspeTimerSeconds[] = [0, 30, 60];

export default function OspePanel(props: OspePanelProps) {
  const {
    phase,
    language,
    t,
    config,
    isPro,
    sessionSeed,
    incomingChallenge,
    activeChallengeRef,
    shareStatus,
    shareChallengeUrl,
    availableCount,
    deckCounts,
    savedCount,
    mistakesCount,
    inspectIndexLoaded,
    questionGeometryReady,
    setupErrorNotice,
    questions,
    currentIndex,
    answers,
    viewMode,
    timerRemaining,
    recallRevealed,
    recallInput,
    summaryFocusIndex,
    onChangeConfig,
    onToggleLanguage,
    onStartQuiz,
    onStartChallenge,
    onShareChallenge,
    onOpenProActivation,
    onCloseSetup,
    onAnswerOption,
    onRevealRecall,
    onRecallInputChange,
    onGradeRecall,
    onNextQuestion,
    onToggleViewMode,
    onRecenter,
    onExitSession,
    onFocusSummaryQuestion,
    onRetryMissed,
    onNewQuiz,
  } = props;

  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const [compactHud, setCompactHud] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(max-width: 767px) and (orientation: portrait)').matches
      : false,
  );

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px) and (orientation: portrait)');
    const sync = () => setCompactHud(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const orderedSystems = useMemo(() => {
    const byId = new Map(SYSTEMS.map(s => [s.id, s]));
    return OSPE_SYSTEM_ORDER.map(id => byId.get(id)).filter((s): s is (typeof SYSTEMS)[number] => Boolean(s));
  }, []);

  const currentQuestion = phase === 'active' ? questions[currentIndex] ?? null : null;
  const currentAnswer = currentQuestion
    ? answers.find(a => a.questionId === currentQuestion.id) ?? null
    : null;
  const isAnswered = currentAnswer !== null;
  const correctCount = useMemo(
    () => answers.filter(a => a.status === 'correct').length,
    [answers],
  );
  const missedCount = useMemo(
    () => answers.filter(a => a.status !== 'correct').length,
    [answers],
  );
  const avgSeconds = useMemo(() => {
    if (!answers.length) return 0;
    const totalMs = answers.reduce((sum, a) => sum + a.elapsedMs, 0);
    return Math.max(1, Math.round(totalMs / answers.length / 1000));
  }, [answers]);

  // Reset confirm popover when phase or question changes
  useEffect(() => {
    setExitConfirmOpen(false);
  }, [phase, currentIndex]);

  // Close setup or challenge landing on Escape
  useEffect(() => {
    if (phase !== 'setup' && phase !== 'challenge') return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseSetup();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCloseSetup, phase]);

  // Desktop keyboard shortcuts during active quiz (1-4 pick, Enter/Space next)
  useEffect(() => {
    if (phase !== 'active' || !currentQuestion) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      const inInput = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;

      if (!isAnswered && (currentQuestion.mode === 'mcq' || currentQuestion.mode === 'theory')) {
        if (!inInput && ['1', '2', '3', '4'].includes(event.key)) {
          const idx = Number(event.key) - 1;
          const opt = currentQuestion.options?.[idx];
          if (opt) {
            event.preventDefault();
            onAnswerOption(opt.id);
          }
          return;
        }
      }

      if (!isAnswered && currentQuestion.mode === 'recall' && !recallRevealed && event.key === 'Enter') {
        event.preventDefault();
        onRevealRecall();
        return;
      }

      if (isAnswered && (event.key === 'Enter' || (!inInput && (event.key === ' ' || event.code === 'Space')))) {
        event.preventDefault();
        onNextQuestion();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [currentQuestion, isAnswered, onAnswerOption, onNextQuestion, onRevealRecall, phase, recallRevealed]);

  const systemLabel = (systemId: SystemId) => t(SYSTEM_MESSAGE_KEYS[systemId].name);
  const systemColor = (systemId: SystemId) => SYSTEMS.find(s => s.id === systemId)?.color ?? '#8aa0aa';

  const handleExitClick = () => {
    if (phase === 'active' && answers.length > 0 && !exitConfirmOpen) {
      setExitConfirmOpen(true);
      return;
    }
    setExitConfirmOpen(false);
    onExitSession();
  };

  if (phase === 'idle') return null;

  // -------------------------------------------------------------------------
  // CHALLENGE LANDING SHEET (opened from #ospe=1&... share link)
  // -------------------------------------------------------------------------
  if (phase === 'challenge' && incomingChallenge) {
    const chCfg = challengePayloadToConfig(incomingChallenge);
    const chRequiresPro = !isPro && isOspeConfigProOnly(chCfg);
    const topicLabel =
      incomingChallenge.sourceType === 'region'
        ? incomingChallenge.regionId === 'all'
          ? t('ospe.regionAll')
          : t(ANATOMICAL_REGIONS.find(r => r.id === incomingChallenge.regionId)?.labelKey ?? 'ospe.regionAll')
        : incomingChallenge.sourceType === 'system'
          ? systemLabel(incomingChallenge.systemId)
          : t(HIGH_YIELD_DECKS.find(d => d.id === incomingChallenge.deckId)?.titleKey ?? 'ospe.source.deck');
    const modeLabel = t(
      incomingChallenge.mode === 'theory'
        ? 'ospe.mode.theory'
        : incomingChallenge.mode === 'recall'
          ? 'ospe.mode.recall'
          : 'ospe.mode.mcq',
    );
    const timerLabel =
      incomingChallenge.timerSeconds === 0
        ? t('ospe.timerUnlimited')
        : t('ospe.timerSeconds', {seconds: incomingChallenge.timerSeconds});

    return (
      <div className="ospe-setup-backdrop" role="presentation" onClick={e => { if (e.target === e.currentTarget) onCloseSetup(); }}>
        <section
          className="ospe-setup-card ospe-challenge-card glass"
          role="dialog"
          aria-modal="true"
          aria-label={t('ospe.challengeTitle')}
        >
          <div className="ospe-setup-header">
            <div className="ospe-setup-title-wrap">
              <div className="ospe-setup-title-row">
                <Trophy size={18} aria-hidden="true"/>
                <h2>{t('ospe.challengeTitle')}</h2>
              </div>
              <p>{t('ospe.challengeSubtitle')}</p>
            </div>
            <div className="ospe-setup-header-actions">
              <button
                type="button"
                className="ospe-lang-toggle"
                onClick={onToggleLanguage}
                aria-label={t('ospe.toggleLanguage')}
                title={t('ospe.toggleLanguage')}
              >
                {language.toUpperCase()}
              </button>
              <button
                type="button"
                className="ospe-icon-close"
                onClick={onCloseSetup}
                aria-label={t('controls.closePanel')}
                title={t('controls.closePanel')}
              >
                <X size={18}/>
              </button>
            </div>
          </div>

          <div className="ospe-setup-body">
            {incomingChallenge.refScore !== undefined && (
              <div className="ospe-challenge-target-card">
                <Trophy size={17} aria-hidden="true"/>
                <span>
                  {t('ospe.challengeTarget', {
                    score: incomingChallenge.refScore,
                    total: incomingChallenge.refTotal ?? incomingChallenge.questionCount,
                  })}
                </span>
              </div>
            )}

            <dl className="ospe-challenge-meta">
              <div className="ospe-challenge-meta-row">
                <dt>{t('ospe.challengeTopic')}</dt>
                <dd>{topicLabel}</dd>
              </div>
              <div className="ospe-challenge-meta-row">
                <dt>{t('ospe.challengeFormat')}</dt>
                <dd>{modeLabel}</dd>
              </div>
              <div className="ospe-challenge-meta-row">
                <dt>{t('ospe.challengeLength')}</dt>
                <dd>{t('ospe.countOption', {count: incomingChallenge.questionCount})} · {timerLabel}</dd>
              </div>
              <div className="ospe-challenge-meta-row">
                <dt>{t('ospe.challengeSeed')}</dt>
                <dd><code>#{incomingChallenge.seed}</code></dd>
              </div>
            </dl>

            {chRequiresPro && (
              <div className="ospe-pro-lock-card" role="region" aria-label={t('ospe.proLockTitle')}>
                <div className="ospe-pro-lock-head">
                  <Lock size={14} aria-hidden="true"/>
                  <strong>{t('ospe.proLockTitle')}</strong>
                </div>
                <p>{t('ospe.proLockDesc')}</p>
                <button type="button" className="ospe-pro-lock-btn" onClick={onOpenProActivation}>
                  {t('proGate.enterKeyBtn')}
                </button>
              </div>
            )}
          </div>

          <div className="ospe-setup-footer ospe-challenge-footer">
            <button
              type="button"
              className="ospe-start-btn ospe-challenge-start-btn"
              onClick={chRequiresPro ? onOpenProActivation : onStartChallenge}
            >
              {chRequiresPro && <Lock size={15} aria-hidden="true"/>}
              <span>{t(chRequiresPro ? 'proGate.enterKeyBtn' : 'ospe.challengeStart')}</span>
              <ChevronRight size={16} aria-hidden="true"/>
            </button>
            <button
              type="button"
              className="ospe-challenge-atlas-btn"
              onClick={onExitSession}
            >
              {t('ospe.backToAtlas')}
            </button>
          </div>
        </section>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // SETUP / LOADING SHEET
  // -------------------------------------------------------------------------
  if (phase === 'setup' || phase === 'loading') {
    const isLoading = phase === 'loading';
    const clampedCount = Math.min(config.questionCount, availableCount);
    const requiresPro = !isPro && isOspeConfigProOnly(config);
    const showEmptyMessage =
      !requiresPro
      && availableCount === 0
      && (config.sourceType === 'saved' || config.sourceType === 'mistakes' || (config.mode === 'theory' && inspectIndexLoaded));

    return (
      <div className="ospe-setup-backdrop" role="presentation" onClick={e => { if (e.target === e.currentTarget && !isLoading) onCloseSetup(); }}>
        <section
          className="ospe-setup-card glass"
          role="dialog"
          aria-modal="true"
          aria-label={t('ospe.setupTitle')}
        >
          <div className="ospe-setup-header">
            <div className="ospe-setup-title-wrap">
              <div className="ospe-setup-title-row">
                <GraduationCap size={18} aria-hidden="true"/>
                <h2>{t('ospe.setupTitle')}</h2>
              </div>
              <p>{t('ospe.setupSubtitle')}</p>
            </div>
            <div className="ospe-setup-header-actions">
              <button
                type="button"
                className="ospe-lang-toggle"
                onClick={onToggleLanguage}
                aria-label={t('ospe.toggleLanguage')}
                title={t('ospe.toggleLanguage')}
              >
                {language.toUpperCase()}
              </button>
              <button
                type="button"
                className="ospe-icon-close"
                onClick={onCloseSetup}
                disabled={isLoading}
                aria-label={t('controls.closePanel')}
                title={t('controls.closePanel')}
              >
                <X size={18}/>
              </button>
            </div>
          </div>

          <div className="ospe-setup-body">
            {mistakesCount > 0 && (
              <button
                type="button"
                className="ospe-mistakes-banner"
                disabled={isLoading}
                onClick={() => {
                  if (!isPro) {
                    onChangeConfig({sourceType: 'mistakes', mode: 'mcq'});
                  } else {
                    onStartQuiz({sourceType: 'mistakes', mode: 'mcq'});
                  }
                }}
              >
                {isPro ? <AlertCircle size={17} aria-hidden="true"/> : <Lock size={16} aria-hidden="true"/>}
                <span className="ospe-mistakes-banner-text">
                  <strong>{t('ospe.mistakesShortcut', {count: mistakesCount})}</strong>
                  <small>{t('ospe.mistakesShortcutHint')}</small>
                </span>
                <ChevronRight size={16} aria-hidden="true"/>
              </button>
            )}

            <div className="ospe-section">
              <span className="ospe-section-label">{t('ospe.modeHeading')}</span>
              <div className="ospe-mode-grid" role="radiogroup" aria-label={t('ospe.modeHeading')}>
                {MODE_OPTIONS.map(opt => {
                  const active = config.mode === opt.id;
                  const locked = !isPro && opt.id === 'theory';
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={`ospe-mode-card ${active ? 'is-active' : ''} ${locked ? 'is-locked' : ''}`}
                      onClick={() => onChangeConfig({mode: opt.id})}
                    >
                      <span className="ospe-mode-icon" aria-hidden="true">
                        {opt.id === 'mcq' ? <Crosshair size={15}/> : opt.id === 'recall' ? <Eye size={15}/> : <Sparkles size={15}/>}
                      </span>
                      <span className="ospe-mode-text">
                        <strong>
                          {t(opt.titleKey)}
                          {locked && <Lock size={12} className="ospe-inline-lock" aria-hidden="true"/>}
                        </strong>
                        <small>{t(opt.descKey)}</small>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="ospe-section">
              <span className="ospe-section-label">{t('ospe.sourceHeading')}</span>
              <div className="ospe-source-tabs" role="tablist" aria-label={t('ospe.sourceHeading')}>
                {([
                  {id: 'region', key: 'ospe.source.region' as MessageKey, badge: null, pro: false},
                  {id: 'system', key: 'ospe.source.system' as MessageKey, badge: null, pro: false},
                  {id: 'deck', key: 'ospe.source.deck' as MessageKey, badge: null, pro: false},
                  {id: 'saved', key: 'ospe.source.saved' as MessageKey, badge: savedCount, pro: true},
                  {id: 'mistakes', key: 'ospe.source.mistakes' as MessageKey, badge: mistakesCount, pro: true},
                ] as {id: OspeSourceType; key: MessageKey; badge: number | null; pro: boolean}[]).map(tab => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={config.sourceType === tab.id}
                    className={`ospe-source-tab ${config.sourceType === tab.id ? 'is-active' : ''}`}
                    onClick={() => onChangeConfig({sourceType: tab.id})}
                  >
                    {!isPro && tab.pro && <Lock size={11} aria-hidden="true"/>}
                    <span>{t(tab.key)}</span>
                    {tab.badge !== null && tab.badge > 0 && (
                      <span className="ospe-tab-badge">{tab.badge}</span>
                    )}
                  </button>
                ))}
              </div>

              {config.sourceType === 'deck' && (
                <div className="ospe-chip-grid ospe-chip-grid--decks">
                  {HIGH_YIELD_DECKS.map(deck => (
                    <button
                      key={deck.id}
                      type="button"
                      className={`ospe-chip ospe-chip--deck ${config.deckId === deck.id ? 'is-active' : ''}`}
                      aria-pressed={config.deckId === deck.id}
                      onClick={() => onChangeConfig({deckId: deck.id})}
                    >
                      <span className="ospe-chip-deck-title">{t(deck.titleKey)}</span>
                      <span className="ospe-chip-deck-count">{deckCounts[deck.id] ?? 0}</span>
                    </button>
                  ))}
                </div>
              )}

              {config.sourceType === 'region' && (
                <div className="ospe-chip-grid">
                  <button
                    type="button"
                    className={`ospe-chip ${config.regionId === 'all' ? 'is-active' : ''}`}
                    aria-pressed={config.regionId === 'all'}
                    onClick={() => onChangeConfig({regionId: 'all'})}
                  >
                    {t('ospe.regionAll')}
                  </button>
                  {ANATOMICAL_REGIONS.map(reg => (
                    <button
                      key={reg.id}
                      type="button"
                      className={`ospe-chip ${config.regionId === reg.id ? 'is-active' : ''}`}
                      aria-pressed={config.regionId === reg.id}
                      onClick={() => onChangeConfig({regionId: reg.id})}
                    >
                      {t(reg.labelKey)}
                    </button>
                  ))}
                </div>
              )}

              {config.sourceType === 'system' && (
                <div className="ospe-chip-grid ospe-chip-grid--systems">
                  {orderedSystems.map(sys => (
                    <button
                      key={sys.id}
                      type="button"
                      className={`ospe-chip ${config.systemId === sys.id ? 'is-active' : ''}`}
                      aria-pressed={config.systemId === sys.id}
                      onClick={() => onChangeConfig({systemId: sys.id})}
                    >
                      <span className="ospe-sys-dot" style={{background: sys.color}} aria-hidden="true"/>
                      <span>{systemLabel(sys.id)}</span>
                    </button>
                  ))}
                </div>
              )}

              {config.sourceType === 'saved' && savedCount === 0 && (
                <p className="ospe-empty-note">
                  <Bookmark size={14} aria-hidden="true"/>
                  <span>{t('ospe.emptySaved')}</span>
                </p>
              )}

              {config.sourceType === 'mistakes' && mistakesCount === 0 && (
                <p className="ospe-empty-note">
                  <CheckCircle2 size={14} aria-hidden="true"/>
                  <span>{t('ospe.emptyMistakes')}</span>
                </p>
              )}
            </div>

            {config.mode === 'theory' && inspectIndexLoaded && availableCount === 0 && (
              <div className="ospe-theory-notice is-empty" role="alert">
                <AlertCircle size={15} aria-hidden="true"/>
                <span>{t('ospe.theoryZeroNotice')}</span>
              </div>
            )}

            {config.mode === 'theory' && inspectIndexLoaded && availableCount > 0 && availableCount < config.questionCount && (
              <div className="ospe-theory-notice is-low" role="status">
                <AlertCircle size={15} aria-hidden="true"/>
                <span>{t('ospe.theoryLowNotice', {available: availableCount, requested: config.questionCount})}</span>
              </div>
            )}

            {setupErrorNotice && (
              <div className="ospe-theory-notice is-empty" role="alert">
                <AlertCircle size={15} aria-hidden="true"/>
                <span>{setupErrorNotice}</span>
              </div>
            )}

            <div className="ospe-options-row-2col">
              <div className="ospe-section">
                <span className="ospe-section-label">{t('ospe.countHeading')}</span>
                <div className="ospe-pill-group">
                  {COUNT_OPTIONS.map(cnt => {
                    const locked = !isPro && cnt > 5;
                    return (
                      <button
                        key={cnt}
                        type="button"
                        className={`ospe-pill-btn ${config.questionCount === cnt ? 'is-active' : ''}`}
                        aria-pressed={config.questionCount === cnt}
                        onClick={() => onChangeConfig({questionCount: cnt})}
                      >
                        {locked && <Lock size={11} aria-hidden="true"/>}
                        <span>{t('ospe.countOption', {count: cnt})}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="ospe-section">
                <span className="ospe-section-label">{t('ospe.timerHeading')}</span>
                <div className="ospe-pill-group">
                  {TIMER_OPTIONS.map(sec => (
                    <button
                      key={sec}
                      type="button"
                      className={`ospe-pill-btn ${config.timerSeconds === sec ? 'is-active' : ''}`}
                      aria-pressed={config.timerSeconds === sec}
                      onClick={() => onChangeConfig({timerSeconds: sec})}
                    >
                      {sec === 0 ? t('ospe.timerUnlimited') : t('ospe.timerSeconds', {seconds: sec})}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {requiresPro && (
              <div className="ospe-pro-lock-card" role="region" aria-label={t('ospe.proLockTitle')}>
                <div className="ospe-pro-lock-head">
                  <Lock size={14} aria-hidden="true"/>
                  <strong>{t('ospe.proLockTitle')}</strong>
                </div>
                <p>{t('ospe.proLockDesc')}</p>
                <button type="button" className="ospe-pro-lock-btn" onClick={onOpenProActivation}>
                  {t('proGate.enterKeyBtn')}
                </button>
              </div>
            )}
          </div>

          <div className="ospe-setup-footer">
            <div className="ospe-footer-meta">
              {requiresPro ? (
                <span>{t('ospe.proLockTitle')}</span>
              ) : showEmptyMessage ? (
                <span className="ospe-meta-warn">
                  {config.mode === 'theory'
                    ? t('ospe.emptyTheory')
                    : config.sourceType === 'saved'
                      ? t('ospe.emptySaved')
                      : t('ospe.emptyMistakes')}
                </span>
              ) : availableCount > 0 && clampedCount < config.questionCount ? (
                <span>{t('ospe.clampedCountNote', {count: clampedCount})}</span>
              ) : (
                <span>{t('ospe.availableCount', {count: availableCount})}</span>
              )}
            </div>
            <button
              type="button"
              className="ospe-start-btn"
              disabled={!requiresPro && (isLoading || (availableCount === 0 && !(config.mode === 'theory' && !inspectIndexLoaded)))}
              onClick={() => (requiresPro ? onOpenProActivation() : onStartQuiz())}
            >
              {requiresPro && <Lock size={15} aria-hidden="true"/>}
              <span>
                {requiresPro
                  ? t('proGate.enterKeyBtn')
                  : isLoading
                    ? t('ospe.building')
                    : availableCount > 0 && clampedCount < config.questionCount
                      ? t('ospe.startCount', {count: clampedCount})
                      : t('ospe.start')}
              </span>
              <ChevronRight size={16} aria-hidden="true"/>
            </button>
          </div>
        </section>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // ACTIVE HUD BAR (shared across Active & Summary so user can inspect 3D)
  // -------------------------------------------------------------------------
  const hudBar = (
    <header className="ospe-hud-bar glass" aria-label={t('ospe.setupTitle')}>
      <div className="ospe-hud-left">
        <button
          type="button"
          className="ospe-hud-btn ospe-hud-exit"
          onClick={handleExitClick}
          aria-label={phase === 'summary' ? t('ospe.backToAtlas') : t('ospe.exitAria')}
          title={phase === 'summary' ? t('ospe.backToAtlas') : t('ospe.exitAria')}
        >
          <X size={16} aria-hidden="true"/>
          <span>{phase === 'summary' ? t('ospe.backToAtlas') : t('ospe.exit')}</span>
        </button>

        {exitConfirmOpen && (
          <div className="ospe-exit-confirm glass" role="alertdialog" aria-label={t('ospe.exitConfirmTitle')}>
            <span>{t('ospe.exitConfirmTitle')}</span>
            <div className="ospe-exit-confirm-actions">
              <button type="button" className="ospe-confirm-stay" onClick={() => setExitConfirmOpen(false)}>
                {t('ospe.exitConfirmStay')}
              </button>
              <button type="button" className="ospe-confirm-leave" onClick={() => { setExitConfirmOpen(false); onExitSession(); }}>
                {t('ospe.exitConfirmLeave')}
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="ospe-hud-center">
        {phase === 'active' && (
          <>
            <span className="ospe-hud-progress">
              {t('ospe.progress', {current: currentIndex + 1, total: questions.length})}
            </span>
            <span className="ospe-hud-score" aria-label={t('ospe.scoreAria', {correct: correctCount})}>
              <Check size={13} aria-hidden="true"/>
              <span>{correctCount}</span>
            </span>
            {config.timerSeconds > 0 && timerRemaining !== null && (
              <span className={`ospe-hud-timer ${timerRemaining <= 5 ? 'is-warning' : ''} ${!questionGeometryReady ? 'is-paused' : ''}`}>
                <Timer size={13} aria-hidden="true"/>
                <span>{!questionGeometryReady ? t('ospe.timerPaused') : t('ospe.timerSeconds', {seconds: Math.max(0, timerRemaining)})}</span>
              </span>
            )}
          </>
        )}
        {phase === 'summary' && (
          <span className="ospe-hud-progress">
            {t('ospe.summaryTitle')}
          </span>
        )}
      </div>

      <div className="ospe-hud-right">
        <button
          type="button"
          className="ospe-hud-btn ospe-hud-lang-btn"
          aria-label={t('ospe.toggleLanguage')}
          title={t('ospe.toggleLanguage')}
          onClick={onToggleLanguage}
        >
          <span>{language.toUpperCase()}</span>
        </button>
        <button
          type="button"
          className={`ospe-hud-btn ospe-hud-view-btn ${viewMode === 'isolate' ? 'is-active' : ''}`}
          aria-pressed={viewMode === 'isolate'}
          aria-label={t('ospe.viewToggleAria')}
          title={t('ospe.viewToggleAria')}
          onClick={onToggleViewMode}
        >
          {viewMode === 'isolate' ? <Layers2 size={15} aria-hidden="true"/> : <ScanEye size={15} aria-hidden="true"/>}
          <span>{t(viewMode === 'isolate' ? 'ospe.viewIsolate' : 'ospe.viewXray')}</span>
        </button>
        <button
          type="button"
          className="ospe-hud-btn ospe-hud-recenter-btn"
          aria-label={t('ospe.recenterAria')}
          title={t('ospe.recenter')}
          onClick={onRecenter}
        >
          <Focus size={15} aria-hidden="true"/>
          {!compactHud && <span className="ospe-recenter-label">{t('ospe.recenter')}</span>}
        </button>
      </div>
    </header>
  );

  // -------------------------------------------------------------------------
  // ACTIVE QUESTION STAGE
  // -------------------------------------------------------------------------
  if (phase === 'active' && currentQuestion) {
    const primaryCorrectName = language === 'vi' ? currentQuestion.correctNameVi : currentQuestion.correctNameEn;
    const secondaryCorrectName = language === 'vi' ? currentQuestion.correctNameEn : '';
    const promptText =
      currentQuestion.mode === 'theory' && currentQuestion.theoryFactKey
        ? t(`ospe.theoryPrompt.${currentQuestion.theoryFactKey}` as MessageKey)
        : currentQuestion.mode === 'recall'
          ? t('ospe.promptRecall')
          : t('ospe.promptMcq');
    const isLastQuestion = currentIndex >= questions.length - 1;

    return (
      <>
        {hudBar}
        <section
          className={`ospe-stage-card glass ospe-stage-card--${currentQuestion.mode} ${isAnswered ? 'is-answered' : ''}`}
          role="region"
          aria-label={promptText}
        >
          <div className="ospe-card-header">
            <h2 className="ospe-question-prompt">{promptText}</h2>
          </div>

          {!questionGeometryReady && (
            <div className="ospe-chunk-wait-banner" role="status">
              <Clock size={14} aria-hidden="true"/>
              <span>{t('ospe.chunkWaiting')}</span>
            </div>
          )}

          <div className="ospe-card-body">
            {(currentQuestion.mode === 'mcq' || currentQuestion.mode === 'theory') && currentQuestion.options && (
              <div className="ospe-options-list">
                {currentQuestion.options.map((opt, idx) => {
                  const selected = currentAnswer?.selectedOptionId === opt.id;
                  const showCorrect = isAnswered && opt.isCorrect;
                  const showWrong = isAnswered && selected && !opt.isCorrect;
                  const dimmed = isAnswered && !showCorrect && !showWrong;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isAnswered}
                      className={`ospe-option-btn ${showCorrect ? 'is-correct' : ''} ${showWrong ? 'is-wrong' : ''} ${dimmed ? 'is-dimmed' : ''}`}
                      onClick={() => onAnswerOption(opt.id)}
                    >
                      <span className="ospe-option-key" aria-hidden="true">{idx + 1}</span>
                      <span className="ospe-option-label">{resolveOspeOptionLabel(opt, language)}</span>
                      {showCorrect && <CheckCircle2 size={16} className="ospe-option-icon" aria-hidden="true"/>}
                      {showWrong && <XCircle size={16} className="ospe-option-icon" aria-hidden="true"/>}
                    </button>
                  );
                })}
              </div>
            )}

            {currentQuestion.mode === 'recall' && !recallRevealed && !isAnswered && (
              <div className="ospe-recall-box">
                <input
                  type="text"
                  className="ospe-recall-input"
                  value={recallInput}
                  onChange={e => onRecallInputChange(e.target.value)}
                  placeholder={t('ospe.recallPlaceholder')}
                  aria-label={t('ospe.recallInputAria')}
                />
                <button
                  type="button"
                  className="ospe-reveal-btn"
                  onClick={onRevealRecall}
                >
                  <Eye size={16} aria-hidden="true"/>
                  <span>{t('ospe.revealAnswer')}</span>
                </button>
              </div>
            )}

            {currentQuestion.mode === 'recall' && recallRevealed && !isAnswered && (
              <div className="ospe-recall-revealed">
                <div className="ospe-answer-reveal">
                  <div className="ospe-answer-system">
                    <span className="ospe-sys-dot" style={{background: systemColor(currentQuestion.system)}} aria-hidden="true"/>
                    <span>{systemLabel(currentQuestion.system)}</span>
                  </div>
                  <strong className="ospe-answer-primary">{primaryCorrectName}</strong>
                  {secondaryCorrectName && (
                    <span className="ospe-answer-secondary original-english">{secondaryCorrectName}</span>
                  )}
                </div>
                <div className="ospe-grade-row">
                  <button type="button" className="ospe-grade-btn ospe-grade-missed" onClick={() => onGradeRecall(false)}>
                    <XCircle size={16} aria-hidden="true"/>
                    <span>{t('ospe.markMissed')}</span>
                  </button>
                  <button type="button" className="ospe-grade-btn ospe-grade-known" onClick={() => onGradeRecall(true)}>
                    <CheckCircle2 size={16} aria-hidden="true"/>
                    <span>{t('ospe.markKnown')}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {isAnswered && currentAnswer && (
            <div className={`ospe-card-footer is-${currentAnswer.status}`}>
              <div className="ospe-feedback-info">
                <span className={`ospe-status-pill is-${currentAnswer.status}`}>
                  {currentAnswer.status === 'correct'
                    ? <CheckCircle2 size={13} aria-hidden="true"/>
                    : currentAnswer.status === 'timeout'
                      ? <Clock size={13} aria-hidden="true"/>
                      : <XCircle size={13} aria-hidden="true"/>}
                  <span>
                    {currentAnswer.status === 'correct'
                      ? t('ospe.statusCorrect')
                      : currentAnswer.status === 'timeout'
                        ? t('ospe.statusTimeout')
                        : t('ospe.statusWrong')}
                  </span>
                </span>
                <div className="ospe-feedback-names">
                  <strong className="ospe-answer-primary">{primaryCorrectName}</strong>
                  {secondaryCorrectName && (
                    <span className="ospe-answer-secondary original-english">{secondaryCorrectName}</span>
                  )}
                  <span className="ospe-feedback-sys">
                    <span className="ospe-sys-dot" style={{background: systemColor(currentQuestion.system)}} aria-hidden="true"/>
                    <span>{systemLabel(currentQuestion.system)}</span>
                  </span>
                </div>
              </div>
              <button type="button" className="ospe-next-btn" onClick={onNextQuestion}>
                <span>{isLastQuestion ? t('ospe.viewSummary') : t('ospe.nextQuestion')}</span>
                <ChevronRight size={16} aria-hidden="true"/>
              </button>
            </div>
          )}

          <div className="ospe-shortcuts-hint" aria-hidden="true">
            {t('ospe.shortcutsHint')}
          </div>
        </section>
      </>
    );
  }

  // -------------------------------------------------------------------------
  // SUMMARY REVIEW STAGE
  // -------------------------------------------------------------------------
  if (phase === 'summary') {
    const total = questions.length;
    const percent = total > 0 ? Math.round((correctCount / total) * 100) : 0;

    return (
      <>
        {hudBar}
        <section
          className="ospe-summary-card glass"
          role="region"
          aria-label={t('ospe.summaryTitle')}
        >
          <div className="ospe-summary-hero">
            <div className="ospe-summary-score-row">
              <div className="ospe-summary-score">
                {t('ospe.summaryScore', {correct: correctCount, total, percent})}
              </div>
              <span className="ospe-summary-avg">
                <Clock size={12} aria-hidden="true"/>
                <span>{t('ospe.summaryAvgTime', {seconds: avgSeconds})}</span>
              </span>
            </div>
            {activeChallengeRef && (
              <div
                className={`ospe-challenge-outcome ${
                  correctCount > activeChallengeRef.score
                    ? 'is-beat'
                    : correctCount === activeChallengeRef.score
                      ? 'is-tied'
                      : 'is-missed'
                }`}
              >
                <Trophy size={13} aria-hidden="true"/>
                <span>
                  {t(
                    correctCount > activeChallengeRef.score
                      ? 'ospe.challengeBeat'
                      : correctCount === activeChallengeRef.score
                        ? 'ospe.challengeTied'
                        : 'ospe.challengeMissedTarget',
                    {score: activeChallengeRef.score, total: activeChallengeRef.total},
                  )}
                </span>
              </div>
            )}
            <p className="ospe-summary-hint">{t('ospe.summaryReviewHint')}</p>
          </div>

          <div className="ospe-summary-list">
            {questions.map((q, idx) => {
              const rec = answers.find(a => a.questionId === q.id);
              const status = rec?.status ?? 'timeout';
              const primary = language === 'vi' ? q.correctNameVi : q.correctNameEn;
              const secondary = language === 'vi' ? q.correctNameEn : '';
              const active = idx === summaryFocusIndex;
              return (
                <button
                  key={q.id}
                  type="button"
                  className={`ospe-summary-row is-${status} ${active ? 'is-focused' : ''}`}
                  aria-label={t('ospe.focusRowAria', {structure: primary})}
                  onClick={() => onFocusSummaryQuestion(idx)}
                >
                  <span className={`ospe-row-status is-${status}`} aria-hidden="true">
                    {status === 'correct' ? <Check size={13}/> : status === 'timeout' ? <Clock size={12}/> : <X size={13}/>}
                  </span>
                  <span className="ospe-row-text">
                    <strong>{primary}</strong>
                    {secondary && <small className="original-english">{secondary}</small>}
                  </span>
                  <ChevronRight size={14} className="ospe-row-chevron" aria-hidden="true"/>
                </button>
              );
            })}
          </div>

          <div className="ospe-summary-actions">
            {isShareableOspeSource(config.sourceType) && sessionSeed !== null && (
              <button
                type="button"
                className={`ospe-summary-btn ospe-summary-btn--share ${shareStatus === 'copied' ? 'is-copied' : ''}`}
                data-challenge-url={shareChallengeUrl ?? ''}
                onClick={onShareChallenge}
              >
                {shareStatus === 'copied' ? <Check size={15} aria-hidden="true"/> : <Share2 size={15} aria-hidden="true"/>}
                <span>
                  {t(
                    shareStatus === 'copied'
                      ? 'ospe.shareChallengeCopied'
                      : shareStatus === 'failed'
                        ? 'ospe.shareChallengeFailed'
                        : 'ospe.shareChallenge',
                  )}
                </span>
              </button>
            )}
            {missedCount > 0 && (
              <button type="button" className="ospe-summary-btn ospe-summary-btn--retry" onClick={onRetryMissed}>
                <RotateCcw size={15} aria-hidden="true"/>
                <span>{t('ospe.reviewMistakes', {count: missedCount})}</span>
              </button>
            )}
            <div className="ospe-summary-actions-row">
              <button type="button" className="ospe-summary-btn ospe-summary-btn--secondary" onClick={onNewQuiz}>
                <span>{t('ospe.newQuiz')}</span>
              </button>
              <button type="button" className="ospe-summary-btn ospe-summary-btn--primary" onClick={onExitSession}>
                <span>{t('ospe.backToAtlas')}</span>
              </button>
            </div>
          </div>
        </section>
      </>
    );
  }

  return null;
}
