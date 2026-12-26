import {useEffect, useRef, useState} from 'react';
import {AlertCircle, BookmarkCheck, CheckCircle2, KeyRound, ListChecks, ShieldCheck, Sparkles, X} from 'lucide-react';
import type {MessageKey} from '../localization';
import {
  activateProLicenseKey,
  normalizeProLicenseKey,
  type ProAccessState,
  type StoredProLicense,
} from './pro-access';

type Translator = (key: MessageKey, values?: Record<string, number | string>) => string;

export interface ProActivationModalProps {
  open: boolean;
  t: Translator;
  accessState: ProAccessState;
  onlineEndpointConfigured: boolean;
  onActivated: (license: StoredProLicense) => void;
  onDeactivate: () => void;
  onClose: () => void;
}

const BENEFITS: readonly {icon: typeof Sparkles; titleKey: MessageKey; descKey: MessageKey}[] = [
  {icon: Sparkles, titleKey: 'proGate.benefit1Title', descKey: 'proGate.benefit1Desc'},
  {icon: ListChecks, titleKey: 'proGate.benefit2Title', descKey: 'proGate.benefit2Desc'},
  {icon: ShieldCheck, titleKey: 'proGate.benefit3Title', descKey: 'proGate.benefit3Desc'},
  {icon: BookmarkCheck, titleKey: 'proGate.benefit4Title', descKey: 'proGate.benefit4Desc'},
];

export default function ProActivationModal({
  open,
  t,
  accessState,
  onlineEndpointConfigured,
  onActivated,
  onDeactivate,
  onClose,
}: ProActivationModalProps) {
  const [keyInput, setKeyInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, open]);

  if (!open) return null;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const result = await activateProLicenseKey(keyInput);
      if (result.ok) {
        setKeyInput('');
        onActivated(result.license);
      } else {
        const errorKey: MessageKey =
          result.errorCode === 'empty'
            ? 'proGate.errorEmpty'
            : result.errorCode === 'format'
              ? 'proGate.errorFormat'
              : result.errorCode === 'network'
                ? 'proGate.errorNetwork'
                : 'proGate.errorInvalid';
        setErrorMsg(result.message || t(errorKey));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const activeBadgeKey: MessageKey =
    accessState.source === 'online-key'
      ? 'proGate.activeOnlineBadge'
      : accessState.source === 'offline-key'
        ? 'proGate.activeBetaBadge'
        : 'proGate.activePreviewBadge';

  return (
    <div
      className="pro-activation-backdrop"
      role="presentation"
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="pro-activation-modal glass"
        role="dialog"
        aria-modal="true"
        aria-label={t('proGate.modalTitle')}
      >
        <div className="pro-activation-header">
          <div className="pro-activation-title-wrap">
            <div className="pro-activation-title-row">
              <KeyRound size={17} aria-hidden="true"/>
              <h2>{t('proGate.modalTitle')}</h2>
            </div>
            <p>{t('proGate.modalSubtitle')}</p>
          </div>
          <button
            type="button"
            className="pro-activation-close"
            onClick={onClose}
            aria-label={t('controls.closePanel')}
            title={t('controls.closePanel')}
          >
            <X size={18}/>
          </button>
        </div>

        <div className="pro-activation-body">
          <ul className="pro-activation-benefits">
            {BENEFITS.map(item => {
              const Icon = item.icon;
              return (
                <li key={item.titleKey} className="pro-benefit-item">
                  <span className="pro-benefit-icon" aria-hidden="true">
                    <Icon size={15}/>
                  </span>
                  <span className="pro-benefit-copy">
                    <strong>{t(item.titleKey)}</strong>
                    <small>{t(item.descKey)}</small>
                  </span>
                </li>
              );
            })}
          </ul>

          {accessState.isPro ? (
            <div className="pro-active-status" role="status">
              <div className="pro-active-status-head">
                <CheckCircle2 size={16} aria-hidden="true"/>
                <span>{t(activeBadgeKey)}</span>
              </div>
              {accessState.license?.key && (
                <code className="pro-active-key">{accessState.license.key}</code>
              )}
              <p>{t('proGate.activeDesc')}</p>
              <button
                type="button"
                className="pro-deactivate-btn"
                onClick={onDeactivate}
              >
                {t('proGate.deactivateBtn')}
              </button>
            </div>
          ) : (
            <form className="pro-activation-form" onSubmit={event => { void handleSubmit(event); }}>
              <label className="pro-activation-label" htmlFor="pro-license-key-input">
                {t('proGate.inputLabel')}
              </label>
              <input
                ref={inputRef}
                id="pro-license-key-input"
                type="text"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                className={`pro-activation-input ${errorMsg ? 'has-error' : ''}`}
                value={keyInput}
                onChange={event => {
                  setKeyInput(normalizeProLicenseKey(event.target.value));
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder={t('proGate.keyPlaceholder')}
                aria-label={t('proGate.inputLabel')}
                aria-invalid={Boolean(errorMsg)}
              />
              {errorMsg && (
                <div className="pro-activation-error" role="alert">
                  <AlertCircle size={14} aria-hidden="true"/>
                  <span>{errorMsg}</span>
                </div>
              )}
              <button
                type="submit"
                className="pro-activation-submit"
                disabled={submitting}
              >
                {t(submitting ? 'proGate.activatingBtn' : 'proGate.activateBtn')}
              </button>
              <p className="pro-activation-note">
                {t(onlineEndpointConfigured ? 'proGate.onlineNote' : 'proGate.offlineNote')}
              </p>
            </form>
          )}
        </div>
      </section>
    </div>
  );
}
