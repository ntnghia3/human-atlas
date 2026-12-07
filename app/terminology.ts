import type {Concept} from './anatomy';
import {translate, type Language, type MessageKey} from './localization.ts';
import {normalizeSearchText, normalizeSearchVariants} from './search-normalization.ts';
import {
  PRODUCTION_TERMINOLOGY_OVERLAY,
  PRODUCTION_TERMINOLOGY_RELEASE,
  PRODUCTION_TERMINOLOGY_REVIEWERS,
  PRODUCTION_TERMINOLOGY_SOURCES,
  RESEARCH_LOCALIZATION_CATALOG,
} from './terminology-data.ts';

export const TERMINOLOGY_SCHEMA_VERSION = 2;
export const TERMINOLOGY_STATUSES = [
  'UNMAPPED',
  'MAPPED',
  'DRAFT',
  'SOURCE_VERIFIED',
  'MEDICAL_REVIEWED',
  'VERIFIED',
  'RELEASE_ELIGIBLE',
  'REJECTED',
] as const;
export type TerminologyStatus = (typeof TERMINOLOGY_STATUSES)[number];
export type MappingStatus = 'UNMAPPED' | 'MAPPED' | 'REJECTED';
export type MappingDisposition = 'NOT_INVESTIGATED' | 'UNRESOLVED' | 'CONFIRMED_NO_EQUIVALENT';
export type ReviewStatus = Exclude<TerminologyStatus, 'MAPPED'>;

export type TerminologySourceClass =
  | 'international-nomenclature'
  | 'atlas-dataset'
  | 'vietnamese-authoritative'
  | 'secondary-reference'
  | 'machine-generated';

export type TerminologySourceCapability =
  | 'anatomical-identity'
  | 'canonical-latin'
  | 'vietnamese-preferred'
  | 'secondary-corroboration'
  | 'machine-candidate-discovery';

export type TerminologySourceAuthorityTier = 'authoritative' | 'corroborative' | 'discovery-only' | 'rejected';
export type TerminologySourceAccessStatus = 'FULL_ACCESS' | 'PARTIAL_ACCESS' | 'METADATA_ONLY' | 'UNAVAILABLE';
export type TerminologySourceLocatorCapability = 'PAGE' | 'PLATE' | 'CHAPTER_SECTION' | 'TERM_ID' | 'STABLE_ENTRY' | 'INSUFFICIENT';

export interface TerminologySourceCapabilities {
  anatomicalIdentity: boolean;
  canonicalLatin: boolean;
  vietnamesePreferred: boolean;
  secondaryCorroboration: boolean;
  machineCandidateDiscovery: boolean;
}

export type TerminologySourceRecordStatus = 'UNVERIFIED' | 'VERIFIED';

export interface TerminologySourceAudit {
  status: TerminologySourceRecordStatus;
  verifiedAt?: string;
  verifiedBy?: string;
  notes?: string;
}

export interface TerminologyAccessCopy {
  url: string;
  relation: 'access-copy';
  notes: string;
}

export interface TerminologySourceRecord {
  id: string;
  class: TerminologySourceClass;
  title: string;
  revision: string;
  identityVerified: boolean;
  authorityTier: TerminologySourceAuthorityTier;
  authorityScope: readonly string[];
  accessStatus: TerminologySourceAccessStatus;
  locatorCapability: TerminologySourceLocatorCapability;
  fullTextAvailableForReview: boolean;
  contentInspected: boolean;
  verificationEvidence: readonly string[];
  limitations: readonly string[];
  capabilities: TerminologySourceCapabilities;
  audit: TerminologySourceAudit;
  authors?: readonly string[];
  institution?: string;
  edition?: string;
  publicationYear?: number | null;
  pageCount?: number;
  publisher?: string;
  isbn?: string | null;
  doi?: string;
  url?: string;
  accessedAt?: string;
  language?: string;
  version?: string;
  licenseNote?: string;
  accessCopy?: TerminologyAccessCopy;
  accessCopyOf?: string;
}

export type TerminologySourceCatalog = Readonly<Record<string, TerminologySourceRecord>>;

export interface TerminologyReviewerRecord {
  id: string;
  displayName: string;
  role: string;
  qualifications: readonly string[];
  authorizationScope: readonly string[];
  status: 'ACTIVE' | 'INACTIVE';
  evidenceRef?: string;
}

export type TerminologyReviewerCatalog = Readonly<Record<string, TerminologyReviewerRecord>>;

export type TerminologyMappingRelation =
  | 'exact'
  | 'equivalent'
  | 'target-broader'
  | 'target-narrower'
  | 'overlapping'
  | 'related'
  | 'composite'
  | 'collective'
  | 'obsolete-replaced';
export type TerminologyExternalMappingDisposition = 'CANDIDATE' | 'VERIFIED' | 'REJECTED' | 'SUPERSEDED';

export interface TerminologyExternalMapping {
  id: string;
  namespace: string;
  identifier: string;
  sourceRevision: string;
  relation: TerminologyMappingRelation;
  disposition: TerminologyExternalMappingDisposition;
  evidenceClaimIds: readonly string[];
  notes?: string;
}

export interface TerminologyAtlasMembership {
  meshIds: readonly string[];
  scope: 'packaged-mesh' | 'external';
}

export interface TerminologyProvenanceLocator {
  page?: number;
  plate?: string;
  chapter?: string;
  section?: string;
  table?: string;
  entryId?: string;
  url?: string;
  nomenclatureId?: string;
}

export type TerminologyClaimType =
  | 'atlas-identity'
  | 'atlas-fma-mapping'
  | 'atlas-ta2-mapping'
  | 'canonical-latin'
  | 'latin-alias'
  | 'english-alias'
  | 'vietnamese-preferred'
  | 'vietnamese-alias'
  | 'vietnamese-search-alias'
  | 'secondary-corroboration';
export type TerminologyEvidenceDisposition = 'CANDIDATE' | 'SUPPORTED' | 'REJECTED' | 'SUPERSEDED';
export type TerminologyClaimReviewState = 'PENDING' | 'VERIFIED' | 'REJECTED';

export interface TerminologyClaim {
  id: string;
  type: TerminologyClaimType;
  target: string;
  sourceId: string;
  sourceRevision: string;
  locator: TerminologyProvenanceLocator;
  evidenceDisposition: TerminologyEvidenceDisposition;
  reviewState: TerminologyClaimReviewState;
  candidateOriginId?: string;
  notes?: string;
}

export interface TerminologyCandidateOrigin {
  id: string;
  method: 'human' | 'machine';
  sourceId?: string;
  createdAt: string;
  note?: string;
}

export type TerminologyConflictType =
  | 'identity-disagreement'
  | 'granularity-disagreement'
  | 'contextual-difference'
  | 'edition-version-difference'
  | 'competing-preferred-terminology';
export type TerminologyConflictStatus = 'OPEN' | 'ADJUDICATED' | 'REJECTED';

export interface TerminologyConflict {
  id: string;
  type: TerminologyConflictType;
  claimIds: readonly string[];
  status: TerminologyConflictStatus;
  decision?: string;
  rationale?: string;
  acceptedPreferredClaimId?: string;
  permittedAliasClaimIds?: readonly string[];
  ambiguityAllowed?: boolean;
  reviewerId?: string;
  resolvedAt?: string;
  entryRevision?: string;
}

export type M03CResearchDispositionBucket =
  | 'CONFLICT_REQUIRES_ADJUDICATION'
  | 'CONSENSUS_CANDIDATE'
  | 'ONTOLOGY_OR_SOURCE_SCOPE_UNRESOLVED'
  | 'BASE_TERM_SCOPE_OR_LATERALITY_REVIEW'
  | 'IDENTITY_CONTEXT_REVIEW'
  | 'VARIANT_WITH_ALIAS_REVIEW';

export interface M03CResearchDisposition {
  milestone: 'M03C1';
  artifact: string;
  row: number;
  dispositionBucket: M03CResearchDispositionBucket;
  candidateTermForReview?: string | null;
  suggestedFormForReview?: string | null;
  aliasCandidates: readonly string[];
  blockers: readonly string[];
}

export type TerminologyReviewAuditType = 'source-verification' | 'medical-review' | 'release-eligibility';
export type TerminologyReviewAuditStatus = 'PENDING' | 'PASSED' | 'REJECTED';

export interface TerminologyReviewAudit {
  type: TerminologyReviewAuditType;
  status: TerminologyReviewAuditStatus;
  reviewerId?: string;
  reviewedAt?: string;
  entryRevision?: string;
  claimIds?: readonly string[];
  decision?: 'APPROVE' | 'REJECT' | 'SUPERSEDE';
  evidenceRef?: string;
  notes?: string;
  /** Informational only; automated checks can never satisfy medical review. */
  automated?: boolean;
}

export interface TerminologyReview {
  /** Compatibility/workflow hint. Effective release is derived from current dependencies. */
  status: ReviewStatus;
  sourceVerification?: TerminologyReviewAudit;
  medicalReview?: TerminologyReviewAudit;
  releaseEligibility?: TerminologyReviewAudit;
  notes?: string;
}

export interface TerminologyEntry {
  /** Opaque stable atlas identity; an FMA-like spelling is not an FMA assertion. */
  conceptId: string;
  atlas?: TerminologyAtlasMembership;
  english: {
    preferred: string;
    aliases: readonly string[];
  };
  latin?: {
    preferred?: string;
    aliases?: readonly string[];
  };
  vietnamese?: {
    preferred?: string;
    aliases?: readonly string[];
    searchAliases?: readonly string[];
    /** Matching forms only; never canonical display text. */
    asciiSearchForms?: readonly string[];
  };
  /** Optional medically meaningful qualifiers included in revision calculation. */
  scope?: {
    qualifiers?: readonly string[];
    notes?: string;
  };
  mapping: {
    status: MappingStatus;
    disposition?: MappingDisposition;
    mappings: readonly TerminologyExternalMapping[];
    notes?: string;
  };
  claims: readonly TerminologyClaim[];
  candidateOrigins?: readonly TerminologyCandidateOrigin[];
  conflicts?: readonly TerminologyConflict[];
  /** Non-production research queue metadata; never a release/search assertion. */
  researchDisposition?: M03CResearchDisposition;
  review: TerminologyReview;
}

export type TerminologyReleaseEntry = Omit<TerminologyEntry, 'conceptId'>;
export type SystemTerminologyOverlay = Readonly<Record<string, TerminologyReleaseEntry>>;
export type TerminologyOverlay = Readonly<Record<string, TerminologyEntry>>;

export interface TerminologyReleaseManifest {
  schemaVersion: number;
  releaseStatus: 'UNRELEASED' | 'RELEASED';
  atlasVersion: string;
  atlasRevision: string;
  registryRevision: string;
  sourceCatalogRevision: string;
  reviewersRevision: string;
  policyVersion: string;
  entryRevisions: Readonly<Record<string, string>>;
  contentHash?: string;
}

export const LOCALIZATION_EVIDENCE_STATUSES = ['VERIFIED', 'PROVISIONAL_SOURCED', 'PROVISIONAL_TRANSLATED', 'NO_TRANSLATION_AVAILABLE'] as const;
export type LocalizationEvidenceStatus = (typeof LOCALIZATION_EVIDENCE_STATUSES)[number];
export const LOCALIZATION_TRANSLATION_METHODS = ['DIRECT_SOURCE', 'MULTI_AUTHORITY', 'CONTROLLED_DERIVED', 'SOURCE_CANDIDATE', 'GENERATED_TRANSLATION'] as const;
export type LocalizationTranslationMethod = (typeof LOCALIZATION_TRANSLATION_METHODS)[number];
export interface TerminologyLocalizationProvenance {
  sourceId: string;
  sourceRevision?: string | null;
  sourceEdition?: string | null;
  locator?: TerminologyProvenanceLocator | null;
}
export interface TerminologyLocalizationRecord {
  conceptId: string;
  english: string;
  vietnamese: string;
  evidenceStatus: LocalizationEvidenceStatus;
  translationMethod: LocalizationTranslationMethod;
  sourceRefs: readonly string[];
  componentEvidence: readonly Record<string, unknown>[];
  compositionRuleId: string | null;
  blockers: readonly string[];
  variants: readonly string[];
  verified: boolean;
  provenance?: readonly TerminologyLocalizationProvenance[];
  generatedFromVerifiedLexicon?: boolean;
  generationMethod?: string;
  ruleOrReasoningSummary?: string;
  qualityFindings?: readonly string[];
  sourceDisposition?: string;
  selectionRule?: string | null;
}
export type TerminologyLocalizationSummary = Pick<
  TerminologyLocalizationRecord,
  'conceptId' | 'english' | 'vietnamese' | 'evidenceStatus' | 'translationMethod' | 'blockers' | 'variants' | 'sourceDisposition'
> & {sourceIds: readonly string[]};
export type ResolvedTerminologyLocalization = TerminologyLocalizationRecord | TerminologyLocalizationSummary;
export type TerminologyLocalizationCatalog = Readonly<Record<string, ResolvedTerminologyLocalization>>;

export interface TerminologySourceLocatorPresentation {
  page?: number;
  chapter?: string;
  section?: string;
  table?: string;
  entryId?: string;
  nomenclatureId?: string;
  url?: string;
}

export interface TerminologySourceDisplay {
  /** Retained for the technical-details disclosure; never used in the compact summary. */
  sourceId: string;
  shortDisplayName: string;
  fullDisplayName: string;
  authors: readonly string[];
  institution?: string;
  publicationYear?: number | null;
  edition?: string;
  publisher?: string;
  url?: string;
  locators: readonly TerminologySourceLocatorPresentation[];
  locatorCount: number;
}

export interface EvidenceTechnicalDetails {
  evidenceStatus: LocalizationEvidenceStatus;
  translationMethod: LocalizationTranslationMethod;
  sourceIds: readonly string[];
  sourceRevisions: readonly string[];
  sourceRefs: readonly string[];
  compositionRuleId?: string | null;
  blockers: readonly string[];
  sourceDisposition?: string;
}

export interface EvidencePresentation {
  evidenceStatus: LocalizationEvidenceStatus;
  translationMethod: LocalizationTranslationMethod;
  label: string;
  qualifier?: string;
  description: string;
  sourceSummary?: string;
  sourceCount: number;
  sources: readonly TerminologySourceDisplay[];
  variants: readonly string[];
  hasConflict: boolean;
  showEnglishOriginal: boolean;
  technical: EvidenceTechnicalDetails;
}

export const TERMINOLOGY_OVERLAY: TerminologyOverlay = PRODUCTION_TERMINOLOGY_OVERLAY;
export const TERMINOLOGY_SOURCES: TerminologySourceCatalog = PRODUCTION_TERMINOLOGY_SOURCES;
export const TERMINOLOGY_REVIEWERS: TerminologyReviewerCatalog = PRODUCTION_TERMINOLOGY_REVIEWERS;
export const TERMINOLOGY_RELEASE: TerminologyReleaseManifest = PRODUCTION_TERMINOLOGY_RELEASE;
export const SYSTEM_TERMINOLOGY_OVERLAY: SystemTerminologyOverlay = Object.freeze({});
export const LOCALIZATION_CATALOG: TerminologyLocalizationCatalog = RESEARCH_LOCALIZATION_CATALOG;

const capabilityProperties: Readonly<Record<TerminologySourceCapability, keyof TerminologySourceCapabilities>> = {
  'anatomical-identity': 'anatomicalIdentity',
  'canonical-latin': 'canonicalLatin',
  'vietnamese-preferred': 'vietnamesePreferred',
  'secondary-corroboration': 'secondaryCorroboration',
  'machine-candidate-discovery': 'machineCandidateDiscovery',
};

export function sourceSupportsCapability(
  source: TerminologySourceRecord | undefined,
  capability: TerminologySourceCapability,
): boolean {
  return Boolean(source?.capabilities?.[capabilityProperties[capability]]);
}

function hasText(value: unknown): value is string {
  return typeof value === 'string' && Boolean(value.trim());
}

function stableCanonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableCanonical).join(',')}]`;
  return `{${Object.keys(value as Record<string, unknown>).sort().map(key => `${JSON.stringify(key)}:${stableCanonical((value as Record<string, unknown>)[key])}`).join(',')}}`;
}

function hashText(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `m02b-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

/** Deterministic revision over all medically meaningful entry content, excluding review records. */
export function computeTerminologyRevision(entry: TerminologyEntry): string {
  const {review: _review, conflicts, ...rest} = entry;
  const material = {
    ...rest,
    conflicts: conflicts?.map(({entryRevision: _entryRevision, ...conflict}) => conflict),
  };
  return hashText(stableCanonical(material));
}

function hasExactLocator(locator: TerminologyProvenanceLocator | undefined): boolean {
  return Boolean(
    locator &&
      ((typeof locator.page === 'number' && Number.isInteger(locator.page) && locator.page > 0) ||
        hasText(locator.plate) ||
        hasText(locator.chapter) ||
        hasText(locator.section) ||
        hasText(locator.table) ||
        hasText(locator.entryId) ||
        hasText(locator.nomenclatureId)),
  );
}

function sourceLocatorSupportsClaim(source: TerminologySourceRecord, locator: TerminologyProvenanceLocator): boolean {
  switch (source.locatorCapability) {
    case 'PAGE': return typeof locator.page === 'number' && Number.isInteger(locator.page) && locator.page > 0;
    case 'PLATE': return hasText(locator.plate) || hasText(locator.table);
    case 'CHAPTER_SECTION': return hasText(locator.chapter) || hasText(locator.section);
    case 'TERM_ID': return hasText(locator.entryId) || hasText(locator.nomenclatureId);
    case 'STABLE_ENTRY': return hasText(locator.entryId) || hasText(locator.nomenclatureId);
    case 'INSUFFICIENT':
    default: return false;
  }
}

function claimCapability(type: TerminologyClaimType): TerminologySourceCapability | undefined {
  if (type === 'atlas-identity' || type === 'atlas-fma-mapping' || type === 'atlas-ta2-mapping') return 'anatomical-identity';
  if (type === 'canonical-latin' || type === 'latin-alias') return 'canonical-latin';
  if (type === 'vietnamese-preferred' || type === 'vietnamese-alias' || type === 'vietnamese-search-alias') return 'vietnamese-preferred';
  if (type === 'secondary-corroboration') return 'secondary-corroboration';
  return undefined;
}

function sourceCanSupportClaim(source: TerminologySourceRecord | undefined, claim: TerminologyClaim): boolean {
  return Boolean(
    source &&
      source.identityVerified === true &&
      source.authorityTier !== 'discovery-only' &&
      source.authorityTier !== 'rejected' &&
      source.accessStatus !== 'METADATA_ONLY' &&
      source.accessStatus !== 'UNAVAILABLE' &&
      source.fullTextAvailableForReview === true &&
      source.contentInspected === true &&
      source.audit?.status === 'VERIFIED' &&
      source.class !== 'machine-generated' &&
      !sourceSupportsCapability(source, 'machine-candidate-discovery') &&
      source.revision === claim.sourceRevision &&
      (() => {
        const capability = claimCapability(claim.type);
        if (capability && !sourceSupportsCapability(source, capability)) return false;
        if (capability === 'vietnamese-preferred' && (source.class !== 'vietnamese-authoritative' || source.authorityTier !== 'authoritative')) return false;
        if (capability === 'canonical-latin' && source.class !== 'international-nomenclature') return false;
        return true;
      })() &&
      hasExactLocator(claim.locator) &&
      sourceLocatorSupportsClaim(source, claim.locator),
  );
}

function claimTypeForMapping(namespace: string): TerminologyClaimType | undefined {
  const normalized = namespace.trim().toUpperCase();
  if (normalized === 'FMA') return 'atlas-fma-mapping';
  if (normalized === 'TA2') return 'atlas-ta2-mapping';
  return undefined;
}

function approvedClaim(
  entry: TerminologyEntry,
  type: TerminologyClaimType,
  target: string,
  sourceCatalog: TerminologySourceCatalog,
): boolean {
  return entry.claims.some(claim =>
    claim.type === type &&
    claim.target === target &&
    claim.evidenceDisposition === 'SUPPORTED' &&
    claim.reviewState === 'VERIFIED' &&
    sourceCanSupportClaim(sourceCatalog[claim.sourceId], claim),
  );
}

function mappingEvidenceApproved(
  entry: TerminologyEntry,
  mapping: TerminologyExternalMapping,
  sourceCatalog: TerminologySourceCatalog,
): boolean {
  const expectedType = claimTypeForMapping(mapping.namespace);
  return (
    mapping.disposition === 'VERIFIED' &&
    mapping.evidenceClaimIds.length > 0 &&
    mapping.evidenceClaimIds.every(claimId => {
      const claim = entry.claims.find(item => item.id === claimId);
      return Boolean(
          claim &&
          (!expectedType || claim.type === expectedType) &&
          claim.target === mapping.identifier &&
          (!expectedType || claim.locator.nomenclatureId === mapping.identifier) &&
          claim.sourceRevision === mapping.sourceRevision &&
          claim.evidenceDisposition === 'SUPPORTED' &&
          claim.reviewState === 'VERIFIED' &&
          sourceCanSupportClaim(sourceCatalog[claim.sourceId], claim),
      );
    })
  );
}

function mappingReleaseReady(entry: TerminologyEntry, sourceCatalog: TerminologySourceCatalog): boolean {
  if (entry.mapping.status === 'MAPPED') {
    return entry.mapping.mappings.some(mapping =>
      mappingEvidenceApproved(entry, mapping, sourceCatalog) &&
      ['exact', 'equivalent', 'composite', 'collective'].includes(mapping.relation),
    );
  }
  return (
    entry.mapping.status === 'UNMAPPED' &&
    entry.mapping.disposition === 'CONFIRMED_NO_EQUIVALENT' &&
    approvedClaim(entry, 'atlas-identity', entry.conceptId, sourceCatalog)
  );
}

function reviewerCanReview(
  reviewerId: string | undefined,
  reviewers: TerminologyReviewerCatalog,
  claimIds: readonly string[],
): boolean {
  const reviewer = reviewerId ? reviewers[reviewerId] : undefined;
  if (!reviewer || reviewer.status !== 'ACTIVE' || !hasText(reviewer.displayName) || !hasText(reviewer.role)) return false;
  return reviewer.authorizationScope.includes('*') || claimIds.every(claimId => reviewer.authorizationScope.includes(claimId));
}

function hasPassedAudit(
  audit: TerminologyReviewAudit | undefined,
  type: TerminologyReviewAuditType,
  entry: TerminologyEntry,
  reviewers: TerminologyReviewerCatalog,
  requireHuman: boolean,
): boolean {
  const revision = computeTerminologyRevision(entry);
  const claimIds = audit?.claimIds ?? [];
  return Boolean(
    audit?.type === type &&
      audit.status === 'PASSED' &&
      audit.decision === 'APPROVE' &&
      hasText(audit.reviewedAt) &&
      audit.entryRevision === revision &&
      claimIds.length > 0 &&
      (!requireHuman ||
        (hasText(audit.reviewerId) && audit.automated !== true && reviewerCanReview(audit.reviewerId, reviewers, claimIds))),
  );
}

function auditCoversClaims(audit: TerminologyReviewAudit | undefined, requiredClaimIds: readonly string[]): boolean {
  const reviewed = new Set(audit?.claimIds ?? []);
  return requiredClaimIds.length > 0 && requiredClaimIds.every(claimId => reviewed.has(claimId));
}

function conflictsResolved(entry: TerminologyEntry, reviewers: TerminologyReviewerCatalog): boolean {
  return (entry.conflicts ?? []).every(conflict => {
    if (conflict.status === 'REJECTED') return true;
    if (conflict.status !== 'ADJUDICATED') return false;
    return Boolean(
      hasText(conflict.decision) &&
        hasText(conflict.rationale) &&
        hasText(conflict.reviewerId) &&
        reviewerCanReview(conflict.reviewerId, reviewers, conflict.claimIds) &&
        conflict.entryRevision === computeTerminologyRevision(entry),
    );
  });
}

export function hasVerifiedVietnamese(
  entry: TerminologyEntry | undefined,
  sourceCatalog: TerminologySourceCatalog = TERMINOLOGY_SOURCES,
  reviewers: TerminologyReviewerCatalog = TERMINOLOGY_REVIEWERS,
): boolean {
  if (!entry || entry.review?.status === 'REJECTED' || !hasText(entry.vietnamese?.preferred)) return false;
  const preferred = entry.vietnamese.preferred.trim();
  const preferredClaim = approvedClaim(entry, 'vietnamese-preferred', preferred, sourceCatalog);
  const claimIds = entry.claims.filter(claim => claim.evidenceDisposition === 'SUPPORTED').map(claim => claim.id);
  const reviewClaimIds = entry.claims
    .filter(claim => ['atlas-identity', 'atlas-fma-mapping', 'atlas-ta2-mapping', 'vietnamese-preferred'].includes(claim.type))
    .map(claim => claim.id);
  return Boolean(
    mappingReleaseReady(entry, sourceCatalog) &&
      preferredClaim &&
      hasPassedAudit(entry.review?.sourceVerification, 'source-verification', entry, reviewers, true) &&
      hasPassedAudit(entry.review?.medicalReview, 'medical-review', entry, reviewers, true) &&
      auditCoversClaims(entry.review?.sourceVerification, reviewClaimIds) &&
      auditCoversClaims(entry.review?.medicalReview, reviewClaimIds) &&
      conflictsResolved(entry, reviewers) &&
      claimIds.length > 0,
  );
}

export function hasVerifiedLatin(
  entry: TerminologyEntry | undefined,
  sourceCatalog: TerminologySourceCatalog = TERMINOLOGY_SOURCES,
  reviewers: TerminologyReviewerCatalog = TERMINOLOGY_REVIEWERS,
): boolean {
  if (!entry || !hasText(entry.latin?.preferred)) return false;
  return Boolean(
    mappingReleaseReady(entry, sourceCatalog) &&
      approvedClaim(entry, 'canonical-latin', entry.latin.preferred.trim(), sourceCatalog) &&
      hasPassedAudit(entry.review?.sourceVerification, 'source-verification', entry, reviewers, true) &&
      auditCoversClaims(entry.review?.sourceVerification, entry.claims.filter(claim => ['atlas-identity', 'atlas-fma-mapping', 'atlas-ta2-mapping', 'canonical-latin'].includes(claim.type)).map(claim => claim.id)),
  );
}

function approvedMappingIdentifiers(entry: TerminologyEntry, sourceCatalog: TerminologySourceCatalog): Array<{namespace: string; identifier: string}> {
  return entry.mapping.mappings
    .filter(mapping => mappingEvidenceApproved(entry, mapping, sourceCatalog))
    .map(mapping => ({namespace: mapping.namespace, identifier: mapping.identifier}));
}

export function terminologySourceIdentifiers(
  entry: TerminologyEntry | undefined,
  sourceCatalog: TerminologySourceCatalog = TERMINOLOGY_SOURCES,
): {fma?: string; ta2?: string; bodyParts3d?: readonly string[]} {
  if (!entry) return {};
  const identifiers = approvedMappingIdentifiers(entry, sourceCatalog);
  const fma = identifiers.find(item => item.namespace.toUpperCase() === 'FMA')?.identifier;
  const ta2 = identifiers.find(item => item.namespace.toUpperCase() === 'TA2')?.identifier;
  const bodyParts3d = entry.atlas?.meshIds.filter(meshId => approvedClaim(entry, 'atlas-identity', meshId, sourceCatalog));
  return {fma, ta2, bodyParts3d: bodyParts3d?.length ? bodyParts3d : undefined};
}

export function resolveSystemName(
  system: Pick<{id: string; name: string}, 'id' | 'name'>,
  language: Language,
  overlay: SystemTerminologyOverlay = SYSTEM_TERMINOLOGY_OVERLAY,
  sourceCatalog: TerminologySourceCatalog = TERMINOLOGY_SOURCES,
  reviewers: TerminologyReviewerCatalog = TERMINOLOGY_REVIEWERS,
): string {
  const entry = overlay[system.id];
  if (language === 'vi' && entry && hasVerifiedVietnamese({...entry, conceptId: system.id}, sourceCatalog, reviewers)) return entry.vietnamese!.preferred!.trim();
  return system.name;
}

export function resolveConceptLocalization(
  concept: Pick<Concept, 'id' | 'name'>,
  localizationCatalog: TerminologyLocalizationCatalog = LOCALIZATION_CATALOG,
  overlay: TerminologyOverlay = TERMINOLOGY_OVERLAY,
  sourceCatalog: TerminologySourceCatalog = TERMINOLOGY_SOURCES,
  reviewers: TerminologyReviewerCatalog = TERMINOLOGY_REVIEWERS,
): ResolvedTerminologyLocalization | undefined {
  const productionEntry = overlay[concept.id];
  if (productionEntry && hasVerifiedVietnamese(productionEntry, sourceCatalog, reviewers)) {
    return {
      conceptId: concept.id,
      english: concept.name,
      vietnamese: productionEntry.vietnamese!.preferred!.trim(),
      evidenceStatus: 'VERIFIED',
      translationMethod: 'DIRECT_SOURCE',
      sourceRefs: productionEntry.claims.filter(claim => claim.type === 'vietnamese-preferred').map(claim => claim.id),
      componentEvidence: [],
      compositionRuleId: null,
      blockers: [],
      variants: [],
      verified: true,
      provenance: productionEntry.claims.filter(claim => claim.type === 'vietnamese-preferred').map(claim => ({sourceId: claim.sourceId, sourceRevision: claim.sourceRevision, locator: claim.locator})),
    };
  }
  const record = localizationCatalog[concept.id];
  if (!record || record.english !== concept.name || !record.vietnamese.trim()) return undefined;
  return record;
}

export const evidenceStatusLabelKey: Readonly<Record<LocalizationEvidenceStatus, 'evidence.verified' | 'evidence.provisionalSourced' | 'evidence.provisionalTranslated' | 'evidence.noTranslation'>> = {
  VERIFIED: 'evidence.verified',
  PROVISIONAL_SOURCED: 'evidence.provisionalSourced',
  PROVISIONAL_TRANSLATED: 'evidence.provisionalTranslated',
  NO_TRANSLATION_AVAILABLE: 'evidence.noTranslation',
};

export function resolveConceptName(
  concept: Pick<Concept, 'id' | 'name'>,
  language: Language,
  overlay: TerminologyOverlay = TERMINOLOGY_OVERLAY,
  sourceCatalog: TerminologySourceCatalog = TERMINOLOGY_SOURCES,
  reviewers: TerminologyReviewerCatalog = TERMINOLOGY_REVIEWERS,
  localizationCatalog: TerminologyLocalizationCatalog = LOCALIZATION_CATALOG,
): string {
  const localized = resolveConceptLocalization(concept, localizationCatalog, overlay, sourceCatalog, reviewers);
  if (language === 'vi' && localized && localized.evidenceStatus !== 'NO_TRANSLATION_AVAILABLE') return localized.vietnamese.trim();
  const entry = overlay[concept.id];
  if (language === 'vi' && hasVerifiedVietnamese(entry, sourceCatalog, reviewers)) return entry.vietnamese!.preferred!.trim();
  return concept.name;
}

function sourceIdFromReference(reference: string): string {
  const separator = reference.indexOf(':');
  return separator > 0 ? reference.slice(0, separator) : reference;
}

function localizationSourceIds(
  record: TerminologyLocalizationRecord | TerminologyLocalizationSummary,
  sourceCatalog: TerminologySourceCatalog,
): string[] {
  if ('sourceIds' in record) return [...record.sourceIds];
  const ids = [
    ...(record.provenance ?? []).map(item => item.sourceId),
    ...record.sourceRefs.map(sourceIdFromReference),
  ];
  return [...new Set(ids.filter(sourceId => hasText(sourceId) && (sourceCatalog[sourceId] || sourceId === sourceIdFromReference(sourceId))))];
}

function cleanAuthorName(author: string): string {
  return author.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
}

function compactInstitutionName(institution: string): string {
  return institution
    .split(',')[0]
    .replace(/^Trường\s+/i, '')
    .replace(/Thành phố Hồ Chí Minh/g, 'TP.HCM')
    .trim();
}

function sourceShortDisplayName(
  sourceId: string,
  source: TerminologySourceRecord | undefined,
  language: Language,
): string {
  if (!source) return translate(language, 'evidence.sourceUnavailable');
  const institution = hasText(source.institution) ? compactInstitutionName(source.institution) : '';
  const authors = (source.authors ?? []).map(cleanAuthorName).filter(Boolean);
  const authorLabel = authors.length > 1
    ? `${authors[0]}${language === 'vi' ? ' và cộng sự' : ' et al.'}`
    : authors[0];
  const base = institution || authorLabel || source.title.trim();
  const year = typeof source.publicationYear === 'number' && Number.isInteger(source.publicationYear)
    ? ` (${source.publicationYear})`
    : '';
  return `${base}${year}`.trim() || translate(language, 'evidence.sourceUnavailable');
}

function sourceLocatorKey(locator: TerminologySourceLocatorPresentation): string {
  return [locator.page, locator.chapter, locator.section, locator.table, locator.entryId, locator.nomenclatureId, locator.url].join('|');
}

function buildSourceDisplay(
  sourceId: string,
  record: TerminologyLocalizationRecord,
  sourceCatalog: TerminologySourceCatalog,
  language: Language,
): TerminologySourceDisplay {
  const source = sourceCatalog[sourceId];
  const provenance = (record.provenance ?? []).filter(item => item.sourceId === sourceId);
  const locators = [...new Map(
    provenance
      .map(item => item.locator)
      .filter((locator): locator is TerminologyProvenanceLocator => Boolean(locator))
      .map(locator => {
        const presentation: TerminologySourceLocatorPresentation = {
          page: locator.page,
          chapter: locator.chapter,
          section: locator.section,
          table: locator.table,
          entryId: locator.entryId,
          nomenclatureId: locator.nomenclatureId,
          url: locator.url,
        };
        return [sourceLocatorKey(presentation), presentation] as const;
      }),
  ).values()];
  const sourceEdition = source?.edition ?? provenance.find(item => hasText(item.sourceEdition))?.sourceEdition ?? undefined;
  const firstUrl = locators.find(locator => hasText(locator.url))?.url;
  return {
    sourceId,
    shortDisplayName: sourceShortDisplayName(sourceId, source, language),
    fullDisplayName: source?.title?.trim() || sourceShortDisplayName(sourceId, source, language),
    authors: source?.authors ?? [],
    institution: source?.institution,
    publicationYear: source?.publicationYear,
    edition: sourceEdition,
    publisher: source?.publisher,
    url: firstUrl ?? source?.url,
    locators: locators.slice(0, 8),
    locatorCount: locators.length,
  };
}

function localizationHasConflict(record: TerminologyLocalizationRecord | TerminologyLocalizationSummary): boolean {
  const blockers = record.blockers.join(' ').toUpperCase();
  const disposition = record.sourceDisposition?.toUpperCase() ?? '';
  return record.variants.length > 1 || /SOURCE_(CONFLICT|VARIANT)/.test(blockers) || /SOURCE_(CONFLICT|VARIANT)/.test(disposition);
}

function evidenceCopyKeys(record: TerminologyLocalizationRecord | TerminologyLocalizationSummary, hasConflict: boolean): {
  label: MessageKey;
  description: MessageKey;
  qualifier?: MessageKey;
} {
  if (record.evidenceStatus === 'NO_TRANSLATION_AVAILABLE') {
    return {label: 'evidence.noTranslation.label', description: 'evidence.noTranslation.description'};
  }
  if (hasConflict) {
    return {
      label: 'evidence.conflict.label',
      description: 'evidence.conflict.description',
      qualifier: record.evidenceStatus === 'PROVISIONAL_SOURCED' ? 'evidence.sourced.qualifier' : undefined,
    };
  }
  if (record.evidenceStatus === 'PROVISIONAL_TRANSLATED' || record.translationMethod === 'GENERATED_TRANSLATION') {
    return {
      label: 'evidence.generated.label',
      description: 'evidence.generated.description',
      qualifier: 'evidence.generated.qualifier',
    };
  }
  if (record.evidenceStatus === 'PROVISIONAL_SOURCED' || record.translationMethod === 'SOURCE_CANDIDATE') {
    return {
      label: 'evidence.sourced.label',
      description: 'evidence.sourced.description',
      qualifier: 'evidence.sourced.qualifier',
    };
  }
  if (record.translationMethod === 'CONTROLLED_DERIVED') {
    return {label: 'evidence.derived.label', description: 'evidence.derived.description'};
  }
  return {label: 'evidence.direct.label', description: 'evidence.direct.description'};
}

export function getSourceDisplay(
  sourceId: string,
  provenance: readonly TerminologyLocalizationProvenance[] = [],
  language: Language = 'vi',
  sourceCatalog: TerminologySourceCatalog = TERMINOLOGY_SOURCES,
): TerminologySourceDisplay {
  const record: TerminologyLocalizationRecord = {
    conceptId: '',
    english: '',
    vietnamese: '',
    evidenceStatus: 'PROVISIONAL_SOURCED',
    translationMethod: 'SOURCE_CANDIDATE',
    sourceRefs: [],
    componentEvidence: [],
    compositionRuleId: null,
    blockers: [],
    variants: [],
    verified: false,
    provenance,
  };
  return buildSourceDisplay(sourceId, record, sourceCatalog, language);
}

export function getEvidencePresentation(
  record: TerminologyLocalizationRecord | TerminologyLocalizationSummary,
  language: Language = 'vi',
  sourceCatalog: TerminologySourceCatalog = TERMINOLOGY_SOURCES,
): EvidencePresentation {
  const hasDetailedEvidence = !('sourceIds' in record);
  const sourceIds = localizationSourceIds(record, sourceCatalog);
  const sources = hasDetailedEvidence
    ? sourceIds.map(sourceId => buildSourceDisplay(sourceId, record as TerminologyLocalizationRecord, sourceCatalog, language))
    : [];
  const hasConflict = localizationHasConflict(record);
  const copyKeys = evidenceCopyKeys(record, hasConflict);
  const sourceNames = hasDetailedEvidence
    ? sources.map(source => source.shortDisplayName)
    : sourceIds.map(sourceId => sourceShortDisplayName(sourceId, sourceCatalog[sourceId], language));
  const sourceSummary = sourceNames.length > 0
    ? `${sourceNames.slice(0, 2).join(' · ')}${sourceNames.length > 2 ? ` · ${translate(language, 'evidence.moreSources', {count: sourceNames.length - 2})}` : ''}`
    : undefined;
  const sourceCount = sourceIds.length;
  const description = record.translationMethod === 'MULTI_AUTHORITY' && sourceCount > 1
    ? translate(language, 'evidence.multiAuthority.description', {count: sourceCount})
    : translate(language, copyKeys.description);
  return {
    evidenceStatus: record.evidenceStatus,
    translationMethod: record.translationMethod,
    label: translate(language, copyKeys.label),
    qualifier: copyKeys.qualifier ? translate(language, copyKeys.qualifier) : undefined,
    description,
    sourceSummary,
    sourceCount,
    sources,
    variants: [...new Set(record.variants.filter(value => hasText(value)).map(value => value.trim()))],
    hasConflict,
    showEnglishOriginal: true,
    technical: {
      evidenceStatus: record.evidenceStatus,
      translationMethod: record.translationMethod,
      sourceIds,
      sourceRevisions: hasDetailedEvidence ? [...new Set((record.provenance ?? []).map(item => item.sourceRevision).filter((value): value is string => hasText(value)))] : [],
      sourceRefs: hasDetailedEvidence ? record.sourceRefs : [],
      compositionRuleId: hasDetailedEvidence ? record.compositionRuleId : undefined,
      blockers: record.blockers,
      sourceDisposition: record.sourceDisposition,
    },
  };
}

let detailedLocalizationByConceptPromise: Promise<ReadonlyMap<string, TerminologyLocalizationRecord>> | null = null;

async function loadDetailedLocalizationByConcept(): Promise<ReadonlyMap<string, TerminologyLocalizationRecord>> {
  if (!detailedLocalizationByConceptPromise) {
    detailedLocalizationByConceptPromise = import('./terminology-evidence-data.ts')
      .then(module => {
        const records = Array.isArray(module.default) ? module.default : module.DETAILED_LOCALIZATION_RECORDS;
        return new Map(records.map(record => [record.conceptId, record]));
      })
      .catch(error => {
        detailedLocalizationByConceptPromise = null;
        throw error;
      });
  }
  return detailedLocalizationByConceptPromise;
}

export async function loadTerminologyEvidenceRecord(
  conceptId: string,
  resolvedRecord?: ResolvedTerminologyLocalization,
): Promise<TerminologyLocalizationRecord | undefined> {
  if (resolvedRecord && !('sourceIds' in resolvedRecord)) return resolvedRecord;
  const byConcept = await loadDetailedLocalizationByConcept();
  return byConcept.get(conceptId);
}

function uniqueNonempty(values: readonly (string | undefined)[]): string[] {
  return [...new Set(values.filter((value): value is string => hasText(value)).map(value => value.trim()))];
}

function approvedAliasTerms(entry: TerminologyEntry, type: TerminologyClaimType, values: readonly string[], sourceCatalog: TerminologySourceCatalog): string[] {
  return values.filter(value => approvedClaim(entry, type, value.trim(), sourceCatalog));
}

const REGIONAL_VIETNAMESE_SEARCH_ALIASES: Readonly<Record<string, readonly string[]>> = {
  FMA13394: ['xương bả vai'],
  FMA13395: ['xương bả vai phải'],
  FMA13396: ['xương bả vai trái'],
};

/** Build only the search surface whose semantic claim has passed its gate. */
export function terminologySearchTerms(
  concept: Pick<Concept, 'id' | 'name' | 'elements'>,
  entry: TerminologyEntry | undefined,
  sourceCatalog: TerminologySourceCatalog = TERMINOLOGY_SOURCES,
  reviewers: TerminologyReviewerCatalog = TERMINOLOGY_REVIEWERS,
  localizationCatalog: TerminologyLocalizationCatalog = LOCALIZATION_CATALOG,
): readonly string[] {
  const terms = uniqueNonempty([concept.name, concept.id]);
  const localized = resolveConceptLocalization(concept, localizationCatalog);
  if (localized && localized.evidenceStatus !== 'NO_TRANSLATION_AVAILABLE') {
    terms.push(localized.vietnamese);
    if (localized.variants.length > 1 && localized.variants.length <= 4) {
      for (const variant of localized.variants) {
        if (hasText(variant) && variant.trim().length <= 80) terms.push(variant.trim());
      }
    }
  }
  const regionalAliases = REGIONAL_VIETNAMESE_SEARCH_ALIASES[concept.id];
  if (regionalAliases) terms.push(...regionalAliases);
  if (!entry) return terms;
  terms.push(...approvedAliasTerms(entry, 'english-alias', entry.english?.aliases ?? [], sourceCatalog));
  terms.push(...entry.atlas?.meshIds.filter(meshId => concept.elements.includes(meshId) && approvedClaim(entry, 'atlas-identity', meshId, sourceCatalog)) ?? []);
  for (const mapping of entry.mapping.mappings) {
    if (mappingEvidenceApproved(entry, mapping, sourceCatalog)) terms.push(mapping.identifier);
  }
  if (hasVerifiedLatin(entry, sourceCatalog, reviewers)) {
    if (entry.latin?.preferred && approvedClaim(entry, 'canonical-latin', entry.latin.preferred.trim(), sourceCatalog)) terms.push(entry.latin.preferred);
    terms.push(...approvedAliasTerms(entry, 'latin-alias', entry.latin?.aliases ?? [], sourceCatalog));
  }
  if (hasVerifiedVietnamese(entry, sourceCatalog, reviewers)) {
    if (entry.vietnamese?.preferred && approvedClaim(entry, 'vietnamese-preferred', entry.vietnamese.preferred.trim(), sourceCatalog)) terms.push(entry.vietnamese.preferred);
    terms.push(...approvedAliasTerms(entry, 'vietnamese-alias', entry.vietnamese?.aliases ?? [], sourceCatalog));
    terms.push(...approvedAliasTerms(entry, 'vietnamese-search-alias', entry.vietnamese?.searchAliases ?? [], sourceCatalog));
    terms.push(...approvedAliasTerms(entry, 'vietnamese-search-alias', entry.vietnamese?.asciiSearchForms ?? [], sourceCatalog));
  }
  return [...new Set(uniqueNonempty(terms))];
}

export function matchesTerminologyQuery(
  concept: Pick<Concept, 'id' | 'name' | 'elements'>,
  query: string,
  overlay: TerminologyOverlay = TERMINOLOGY_OVERLAY,
  sourceCatalog: TerminologySourceCatalog = TERMINOLOGY_SOURCES,
  reviewers: TerminologyReviewerCatalog = TERMINOLOGY_REVIEWERS,
  localizationCatalog: TerminologyLocalizationCatalog = LOCALIZATION_CATALOG,
): boolean {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return false;
  return terminologySearchTerms(concept, overlay[concept.id], sourceCatalog, reviewers, localizationCatalog).some(term =>
    normalizeSearchText(term).includes(normalizedQuery),
  );
}

type SearchableConcept = Pick<Concept, 'id' | 'name' | 'elements'>;
type IndexedSearchTerm = {accentPreserving: string; accentInsensitive: string; identifier: boolean};

export interface TerminologySearchIndex<T extends SearchableConcept = Concept> {
  readonly entries: readonly {concept: T; terms: readonly IndexedSearchTerm[]}[];
}

function isIdentifierSearchTerm(term: string): boolean {
  return /\d/.test(term) && /^[a-z][a-z0-9_-]*:?[a-z0-9][a-z0-9:_.-]*$/i.test(term);
}

export function createTerminologySearchIndex<T extends SearchableConcept>(
  concepts: readonly T[],
  overlay: TerminologyOverlay = TERMINOLOGY_OVERLAY,
  sourceCatalog: TerminologySourceCatalog = TERMINOLOGY_SOURCES,
  reviewers: TerminologyReviewerCatalog = TERMINOLOGY_REVIEWERS,
  localizationCatalog: TerminologyLocalizationCatalog = LOCALIZATION_CATALOG,
): TerminologySearchIndex<T> {
  return {
    entries: concepts.map(concept => ({
      concept,
      terms: terminologySearchTerms(concept, overlay[concept.id], sourceCatalog, reviewers, localizationCatalog)
        .map(term => ({...normalizeSearchVariants(term), identifier: isIdentifierSearchTerm(term)})),
    })),
  };
}

export function searchTerminology<T extends SearchableConcept>(
  index: TerminologySearchIndex<T>,
  query: string,
  limit = Number.POSITIVE_INFINITY,
): T[] {
  const normalizedQuery = normalizeSearchVariants(query);
  if (!normalizedQuery.accentPreserving || !normalizedQuery.accentInsensitive) return [];

  const ranked = index.entries.flatMap(({concept, terms}) => {
    const rank = terms.some(term => term.identifier && term.accentPreserving === normalizedQuery.accentPreserving)
      ? 0
      : terms.some(term => !term.identifier && term.accentPreserving === normalizedQuery.accentPreserving)
        ? 1
        : terms.some(term => !term.identifier && term.accentInsensitive === normalizedQuery.accentInsensitive)
          ? 2
          : terms.some(term => term.accentPreserving.startsWith(normalizedQuery.accentPreserving) || term.accentInsensitive.startsWith(normalizedQuery.accentInsensitive))
            ? 3
            : terms.some(term => term.accentPreserving.includes(normalizedQuery.accentPreserving) || term.accentInsensitive.includes(normalizedQuery.accentInsensitive))
              ? 4
              : -1;
    return rank < 0 ? [] : [{concept, rank}];
  });

  const resultLimit = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : Number.POSITIVE_INFINITY;
  return ranked
    .sort((a, b) => a.rank - b.rank || (a.concept.id < b.concept.id ? -1 : a.concept.id > b.concept.id ? 1 : 0))
    .slice(0, resultLimit)
    .map(result => result.concept);
}
