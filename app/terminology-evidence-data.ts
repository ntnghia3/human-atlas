import localizationDocument from '../data/terminology/research/m04b2i/localization-catalog.json' with {type: 'json'};
import type {TerminologyLocalizationRecord} from './terminology';

interface LocalizationCatalogDocument {
  records?: TerminologyLocalizationRecord[];
}

const rawRecords = (localizationDocument as LocalizationCatalogDocument).records;

export const DETAILED_LOCALIZATION_RECORDS: readonly TerminologyLocalizationRecord[] = Object.freeze(
  Array.isArray(rawRecords) ? rawRecords : [],
);

export default DETAILED_LOCALIZATION_RECORDS;
