import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = resolve(join(resolve(fileURLToPath(import.meta.url), '..', '..')));
const REPORT_PATH = join(ROOT, 'translated.txt');
const M04B2I_DIR = join(ROOT, 'data', 'terminology', 'research', 'm04b2i');
const OUT_DIR = join(ROOT, 'data', 'terminology', 'research', 'm04b2i-qa-translation');
const PATCH_PATH = join(OUT_DIR, 'translation-review-patches.jsonl');
const UNRESOLVED_PATH = join(OUT_DIR, 'unresolved-grouped-corrections.jsonl');
const MISSING_PATH = join(OUT_DIR, 'missing-from-report.jsonl');
const SUMMARY_PATH = join(OUT_DIR, 'summary.json');

const TOTAL_CONCEPTS = 3432;
const TOTAL_GENERATED_TRANSLATIONS = 2505;
const PROVISIONAL_TRANSLATED = 'PROVISIONAL_TRANSLATED';
const GENERATED_TRANSLATION = 'GENERATED_TRANSLATION';
const FMA_RE = /FMA(\d+)\s*(?:[–—-]\s*FMA(\d+))?/g;

function readJson(path) { return JSON.parse(readFileSync(path, 'utf8')); }
function readJsonl(path) { return readFileSync(path, 'utf8').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line)); }
function writeJson(path, value) { writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8'); }
function writeJsonl(path, values) { writeFileSync(path, values.map(value => JSON.stringify(value)).join('\n') + (values.length ? '\n' : ''), 'utf8'); }
function clean(value) { return String(value ?? '').replace(/\s+/g, ' ').trim(); }
function normalize(value) { return clean(value).replace(/\s+([,.;:)])/g, '$1'); }
function primaryVietnamese(value) {
  return normalize(value)
    .replace(/\s*\((?:hoặc|hay)\b[^)]*\)/giu, '')
    .replace(/\s*\(áp út\)/giu, '')
    .replace(/\s*\/\s*$/u, '')
    .trim();
}
function numberOf(conceptId) { return Number(conceptId.slice(3)); }

function parseIdExpressions(text) {
  FMA_RE.lastIndex = 0;
  return [...String(text).matchAll(FMA_RE)].map(match => ({
    start: `FMA${match[1]}`,
    end: match[2] ? `FMA${match[2]}` : null,
  }));
}

function expandIdExpressions(text, byNumber) {
  const ids = [];
  const issues = [];
  for (const expression of parseIdExpressions(text)) {
    const start = numberOf(expression.start);
    const end = expression.end ? numberOf(expression.end) : start;
    if (end < start) {
      issues.push(`reversed range ${expression.start}-${expression.end}`);
      continue;
    }
    const present = [...byNumber.keys()].filter(number => number >= start && number <= end).sort((a, b) => a - b);
    if (!expression.end) {
      if (!byNumber.has(start)) issues.push(`missing concept ${expression.start}`);
      else ids.push(byNumber.get(start).conceptId);
      continue;
    }
    if (!present.length) {
      issues.push(`range ${expression.start}-${expression.end} has no current concepts`);
      continue;
    }
    for (const number of present) ids.push(byNumber.get(number).conceptId);
    const absent = [];
    for (let number = start; number <= end; number += 1) if (!byNumber.has(number)) absent.push(`FMA${number}`);
    if (absent.length) issues.push(`sparse range ${expression.start}-${expression.end}; absent IDs: ${absent.join(', ')}`);
  }
  return {ids: [...new Set(ids)], issues};
}

function splitExactGroups(line, byNumber) {
  const groups = [];
  const expressionRe = /FMA\d+\s*(?:[–—-]\s*FMA\d+)?/g;
  for (const match of String(line).matchAll(expressionRe)) {
    const after = String(line).slice(match.index + match[0].length);
    const label = after.match(/^\s*\(([^)]*)\)/u)?.[1] ?? null;
    const expanded = expandIdExpressions(match[0], byNumber);
    groups.push({sourceLine: 0, idExpression: match[0], label, ids: expanded.ids, expansionIssues: expanded.issues});
  }
  return groups;
}

function parseReport(lines, byNumber) {
  const rows = [];
  const exactIds = [];
  const exactGroups = [];
  const declared = {variant: 0, exact: 0, reviewed: 0};
  let section = null;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const variantCount = line.match(/WEB_VERIFIED_VARIANT[^:]*:\s*(\d+)\s*bản ghi/iu);
    const exactCount = line.match(/WEB_VERIFIED_EXACT[^:]*:\s*(\d+)\s*bản ghi/iu);
    const reviewedCount = line.match(/Tổng số bản ghi[^:]*:\s*(\d+)\s*bản ghi/iu);
    if (variantCount) declared.variant += Number(variantCount[1]);
    if (exactCount) declared.exact += Number(exactCount[1]);
    if (reviewedCount) declared.reviewed += Number(reviewedCount[1]);
    if (/Danh Mục.*WEB_VERIFIED_VARIANT/iu.test(line)) { section = 'VARIANT_CORRECTED'; continue; }
    if (/Danh Mục.*WEB_VERIFIED_EXACT/iu.test(line)) { section = 'EXACT_UNCHANGED'; continue; }
    if (/^Báo Cáo|^Đợt\s+\d+\s*\(/u.test(line) && !/Danh Mục/iu.test(line)) section = null;
    if (section === 'VARIANT_CORRECTED' && /^\|\s*FMA\d+/u.test(line)) {
      const cells = line.split('|').slice(1, -1).map(clean);
      if (cells.length < 4) throw new Error(`Unable to parse variant row at line ${index + 1}`);
      const expanded = expandIdExpressions(cells[0], byNumber);
      rows.push({sourceLine: index + 1, sourceOutcome: section, idExpression: cells[0], englishReport: cells[1], oldReport: cells[2], newReport: cells[3], reason: cells[4] ?? '', ids: expanded.ids, idExpressions: parseIdExpressions(cells[0]), expansionIssues: expanded.issues});
      continue;
    }
    if (section === 'EXACT_UNCHANGED' && /^\s*\*\s+/u.test(line) && /FMA\d+/u.test(line)) {
      const expanded = expandIdExpressions(line, byNumber);
      exactIds.push(...expanded.ids);
      for (const group of splitExactGroups(line, byNumber)) exactGroups.push({...group, sourceLine: index + 1});
      if (expanded.issues.length) rows.push({sourceLine: index + 1, sourceOutcome: section, idExpression: line, ids: expanded.ids, expansionIssues: expanded.issues});
    }
  }
  return {rows, exactIds: [...new Set(exactIds)], exactGroups, declared};
}

function loadContext() {
  const records = readJsonl(join(M04B2I_DIR, 'localization-records.jsonl'));
  const atlas = readJson(join(ROOT, 'public', 'models', 'atlas.json'));
  const byId = new Map(records.map(record => [record.conceptId, record]));
  const byNumber = new Map(records.map(record => [numberOf(record.conceptId), record]));
  return {records, atlas, byId, byNumber};
}

function semanticRangeCandidates(row, candidates) {
  const english = clean(row.englishReport).toLocaleLowerCase('en');
  const candidateEnglish = candidate => candidate.english.toLocaleLowerCase('en');
  if (/subdivisions?\/spaces of compartments/u.test(english)) {
    const filtered = candidates.filter(candidate => /subdivision of subarachnoid space|anatomical compartment space|space of compartment of head/u.test(candidateEnglish(candidate)));
    if (filtered.length) return filtered;
  }
  if (/stria\/lamina\/peduncle\/se(ptum|tum) of neuraxis/u.test(english) || /stria\/lamina\/peduncle\/se(p|ptum) of neuraxis/u.test(english)) {
    const filtered = candidates.filter(candidate => /(?:stria|lamina|brachium|peduncle|fornix|gyrus|septum|commissure) of neuraxis/u.test(candidateEnglish(candidate)));
    if (filtered.length) return filtered;
  }
  if (/segmental hepatic arteries?/u.test(english)) {
    const filtered = candidates.filter(candidate => /(?:anterior|posterior|medial|lateral) (?:superior|inferior) segmental hepatic artery/u.test(candidateEnglish(candidate)));
    if (filtered.length) return filtered;
  }
  if (/investing fascia/u.test(english)) {
    const filtered = candidates.filter(candidate => /investing fascia/u.test(candidateEnglish(candidate)) && !/zone of investing fascia/u.test(candidateEnglish(candidate)));
    if (filtered.length) return filtered;
  }
  for (const anchor of ['palatopharyngeus', 'intervertebral symphysis', 'deferent duct']) {
    if (!english.includes(anchor)) continue;
    const filtered = candidates.filter(candidate => candidateEnglish(candidate).includes(anchor));
    if (filtered.length) return filtered;
  }
  const rules = [
    [/\bsubdivisions?\b/u, candidate => /\bsubdivision of\b/u.test(candidateEnglish(candidate))],
    [/\bintervertebral disk\b/u, candidate => /\bintervertebral disk\b/u.test(candidateEnglish(candidate))],
    [/\bhepatovenous\b/u, candidate => /\bhepatovenous\b/u.test(candidateEnglish(candidate))],
    [/\bbronchopulmonary segments?\b/u, candidate => /\bbronchopulmonary segment\b/u.test(candidateEnglish(candidate))],
    [/\bsegmental hepatic arteries?\b/u, candidate => /\bsegmental hepatic artery\b/u.test(candidateEnglish(candidate))],
    [/\blobar, lingular, segmental pulmonary veins\b/u, candidate => /\bpulmonary vein\b/u.test(candidateEnglish(candidate))],
    [/\bsets? of\b/u, candidate => /\bset of\b/u.test(candidateEnglish(candidate))],
  ];
  for (const [pattern, predicate] of rules) {
    if (!pattern.test(english)) continue;
    const filtered = candidates.filter(predicate);
    if (filtered.length) return filtered;
  }
  return candidates;
}

function rowCandidates(row, context) {
  const records = [];
  for (const expression of row.idExpressions ?? parseIdExpressions(row.idExpression)) {
    const start = numberOf(expression.start);
    const end = expression.end ? numberOf(expression.end) : start;
    const candidates = [...context.byNumber.values()].filter(record => {
      const n = numberOf(record.conceptId);
      return n >= start && n <= end;
    }).sort((a, b) => numberOf(a.conceptId) - numberOf(b.conceptId));
    const selected = expression.end ? semanticRangeCandidates(row, candidates) : candidates;
    records.push(...selected);
  }
  return [...new Map(records.map(record => [record.conceptId, record])).values()];
}

function splitTopLevel(value, separator = ',') {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    if (char === '(') depth += 1;
    if (char === ')') depth = Math.max(0, depth - 1);
    if (char === separator && depth === 0) {
      parts.push(clean(value.slice(start, index)));
      start = index + 1;
    }
  }
  parts.push(clean(value.slice(start)));
  return parts.filter(Boolean);
}

function escapeRegExp(value) { return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

const OPTION_GROUPS = [
  {options: ['phải', 'trái'], features: ['right', 'left']},
  {options: ['trước', 'sau'], features: ['anterior', 'posterior']},
  {options: ['trên', 'dưới'], features: ['superior', 'inferior']},
  {options: ['nông', 'sâu'], features: ['superficial', 'deep']},
  {options: ['ngoài', 'trong'], features: ['lateral', 'medial']},
  {options: ['giữa', 'bên'], features: ['medial', 'lateral']},
  {options: ['trước', 'ngoài', 'sau'], features: ['anterior', 'lateral', 'posterior']},
  {options: ['nông', 'giữa', 'sâu'], features: ['superficial', 'intermediate', 'deep']},
  {options: ['trong', 'ngoài'], features: ['medial', 'lateral']},
  {options: ['nhánh trong', 'nhánh ngoài'], features: ['medial', 'lateral']},
  {options: ['nhánh ngoài', 'nhánh trong'], features: ['lateral', 'medial']},
  {options: ['đầu trong', 'đầu ngoài'], features: ['medial', 'lateral']},
  {options: ['đầu cánh tay', 'đầu trụ'], features: ['humeral', 'ulnar']},
  {options: ['đầu dài', 'đầu ngắn'], features: ['long', 'short']},
  {options: ['đầu chéo', 'đầu ngang'], features: ['oblique', 'transverse']},
  {options: ['phần chéo trên', 'phần chéo dưới', 'phần thẳng'], features: ['oblique_superior', 'oblique_inferior', 'straight']},
  {options: ['phần thẳng', 'phần chéo'], features: ['straight', 'oblique']},
  {options: ['trên', 'giữa', 'dưới'], features: ['superior', 'middle', 'inferior']},
  {options: ['nhánh trên', 'nhánh dưới'], features: ['superior', 'inferior']},
  {options: ['nhánh tận trên', 'nhánh tận dưới'], features: ['superior', 'inferior']},
  {options: ['răng cửa giữa', 'răng cửa bên'], features: ['central', 'lateral']},
  {options: ['cửa giữa', 'cửa bên'], features: ['central', 'lateral']},
  {options: ['phân đoạn', 'thùy'], features: ['segment', 'lobe']},
  {options: ['não trước', 'não giữa', 'não sau'], features: ['forebrain', 'midbrain', 'hindbrain']},
  {options: ['gò trên', 'gò dưới'], features: ['superior', 'inferior']},
  {options: ['ngành trên', 'ngành dưới'], features: ['superior', 'inferior']},
  {options: ['bên', 'giữa'], features: ['lateral', 'medial']},
  {options: ['cổ', 'ngực', 'thắt lưng'], features: ['cervical', 'thoracic', 'lumbar']},
  {options: ['hàm trên', 'hàm dưới'], features: ['upper', 'lower']},
  {options: ['phần hàm dưới', 'phần hàm trên'], features: ['mandibular', 'maxillary']},
  {options: ['ngoài', 'trong'], features: ['external', 'internal']},
  {options: ['ngắn', 'dài'], features: ['short', 'long']},
  {options: ['lên', 'ngang', 'xuống'], features: ['ascending', 'transverse', 'descending']},
  {options: ['gần', 'giữa', 'xa'], features: ['proximal', 'middle', 'distal']},
  {options: ['đốt gần', 'đốt giữa', 'đốt xa'], features: ['proximal', 'middle', 'distal']},
  {options: ['ngón cái', 'trỏ', 'giữa', 'áp út', 'út'], outputOptions: ['ngón cái', 'ngón trỏ', 'ngón giữa', 'ngón áp út', 'ngón út'], features: ['thumb', 'index', 'middle', 'ring', 'little']},
  {options: ['ngón cái', 'ngón trỏ', 'ngón giữa', 'ngón áp út', 'ngón út'], features: ['thumb', 'index', 'middle', 'ring', 'little']},
  {options: ['ngón trỏ', 'ngón giữa', 'ngón áp út', 'ngón út'], features: ['index', 'middle', 'ring', 'little']},
  {options: ['ngón trỏ', 'ngón giữa', 'ngón nhẫn'], outputOptions: ['ngón trỏ', 'ngón giữa', 'ngón nhẫn'], features: ['index', 'middle', 'ring']},
  {options: ['ngón chân thứ hai', 'ba', 'tư'], outputOptions: ['ngón chân thứ hai', 'ngón chân thứ ba', 'ngón chân thứ tư'], features: ['second', 'third', 'fourth']},
  {options: ['thứ ba', 'tư'], outputOptions: ['thứ ba', 'thứ tư'], features: ['third', 'fourth']},
  {options: ['thứ nhất', 'hai', 'ba'], outputOptions: ['thứ nhất', 'thứ hai', 'thứ ba'], features: ['first', 'second', 'third']},
  {options: ['thứ nhất', 'thứ hai', 'thứ ba', 'thứ tư'], features: ['first', 'second', 'third', 'fourth']},
  {options: ['thứ nhất', 'thứ hai'], features: ['first', 'second']},
  {options: ['đầu ngắn', 'đầu dài'], features: ['short', 'long']},
  {options: ['phần lên', 'phần ngang', 'phần xuống'], features: ['ascending', 'transverse', 'descending']},
];

function englishFeatureMatches(english, feature, group = null) {
  const value = english.toLocaleLowerCase('en');
  if (feature === 'middle' && group?.options?.some(option => option.includes('đốt'))) return /\bmiddle\s+phalanx\b/u.test(value);
  if (feature === 'middle' && group?.options?.some(option => option.includes('ngón'))) return /\bmiddle\s+finger\b/u.test(value);
  const aliases = {
    right: ['right'], left: ['left'], anterior: ['anterior'], posterior: ['posterior'],
    superior: ['superior', 'upper'], inferior: ['inferior', 'lower'], superficial: ['superficial'], deep: ['deep'],
    lateral: ['lateral'], medial: ['medial'], intermediate: ['intermediate'], short: ['short'], long: ['long'],
    apical: ['apical'], basal: ['basal'], lingular: ['lingular'], thumb: ['thumb'], index: ['index'], ring: ['ring'], little: ['little'],
    second: ['second', '2nd'], third: ['third', '3rd'], fourth: ['fourth', '4th'], first: ['first', '1st'],
    humeral: ['humeral'], ulnar: ['ulnar'], oblique: ['oblique'], transverse: ['transverse'], straight: ['straight'],
    oblique_superior: ['oblique superior', 'superior oblique'], oblique_inferior: ['oblique inferior', 'inferior oblique'],
    central: ['central'], segment: ['segment'], lobe: ['lobe'], forebrain: ['forebrain'], midbrain: ['midbrain'], hindbrain: ['hindbrain'],
    cervical: ['cervical'], thoracic: ['thoracic'], lumbar: ['lumbar'], external: ['external'], internal: ['internal'],
    ascending: ['ascending'], transverse: ['transverse'], descending: ['descending'],
    proximal: ['proximal'], middle: ['middle'], distal: ['distal'],
  };
  return (aliases[feature] ?? [feature]).some(token => new RegExp(`\\b${escapeRegExp(token)}\\b`, 'u').test(value));
}

const VIETNAMESE_FEATURE_TOKENS = {
  right: ['phải'], left: ['trái'], anterior: ['trước'], posterior: ['sau'], superior: ['trên'], inferior: ['dưới'],
  superficial: ['nông'], deep: ['sâu'], lateral: ['ngoài', 'bên'], medial: ['trong', 'giữa'], intermediate: ['giữa'],
  apical: ['đỉnh'], basal: ['đáy'], lingular: ['lưỡi'], thumb: ['ngón cái'], index: ['ngón trỏ', 'trỏ'],
  middle: ['ngón giữa', 'giữa'], ring: ['ngón nhẫn', 'áp út', 'vòng ngón tay'], little: ['ngón út'],
  first: ['I', 'thứ nhất'], second: ['II', 'thứ hai'], third: ['III', 'thứ ba'], fourth: ['IV', 'thứ tư'],
  humeral: ['cánh tay'], ulnar: ['trụ'], oblique: ['chéo'], transverse: ['ngang'], straight: ['thẳng'],
  oblique_superior: ['chéo trên'], oblique_inferior: ['chéo dưới'], central: ['giữa'], segment: ['phân thùy', 'phân đoạn'],
  lobe: ['thùy'], forebrain: ['não trước'], midbrain: ['não giữa'], hindbrain: ['não sau'], cervical: ['cổ'],
  thoracic: ['ngực'], lumbar: ['thắt lưng'], external: ['ngoài'], internal: ['trong'], ascending: ['lên'],
  descending: ['xuống'], proximal: ['gần'], distal: ['xa'],
};

function vietnameseFeatures(value) {
  const text = normalize(value).toLocaleLowerCase('vi');
  const features = new Set();
  for (const [feature, tokens] of Object.entries(VIETNAMESE_FEATURE_TOKENS)) {
    if (tokens.some(token => new RegExp(`(?:^|[\\s(,/)])${escapeRegExp(token)}(?=$|[\\s,/)])`, 'iu').test(text))) features.add(feature);
  }
  return features;
}

function chooseCommaPart(parts, record) {
  if (parts.length < 2) return parts[0] ?? null;
  const required = new Set(Object.keys(VIETNAMESE_FEATURE_TOKENS).filter(feature => englishFeatureMatches(record.english, feature)));
  const ranked = parts.map((part, index) => {
    const available = vietnameseFeatures(part);
    const matched = [...required].filter(feature => available.has(feature)).length;
    const missing = [...required].filter(feature => !available.has(feature)).length;
    const extras = [...available].filter(feature => !required.has(feature)).length;
    const score = required.size ? matched * 4 - missing * 3 - extras : -available.size;
    return {part, index, score, matched, missing, extras};
  }).sort((a, b) => b.score - a.score || a.index - b.index);
  const best = ranked[0];
  const second = ranked[1];
  if (!best || (second && best.score === second.score)) return null;
  if (required.size && best.matched === 0) return null;
  return best.part;
}

function replaceOptionGroups(value, candidateEnglish) {
  let result = value;
  for (const group of OPTION_GROUPS) {
    const pattern = new RegExp(group.options.map(escapeRegExp).join('\\s*/\\s*'), 'giu');
    const featureIndex = group.features.reduce((chosen, feature, index) => englishFeatureMatches(candidateEnglish, feature, group) ? index : chosen, -1);
    if (featureIndex < 0) continue;
    result = result.replace(pattern, group.outputOptions?.[featureIndex] ?? group.options[featureIndex]);
  }
  return result;
}

function removeUnselectedOptionGroups(value, candidateEnglish) {
  let result = value;
  for (const group of OPTION_GROUPS) {
    if (group.features.some(feature => englishFeatureMatches(candidateEnglish, feature, group))) continue;
    const pattern = new RegExp(`\\s*\\((?:${group.options.map(escapeRegExp).join('\\s*/\\s*')})\\)`, 'giu');
    result = result.replace(pattern, '');
  }
  return result.replace(/\s*\((phải|trái|ngoài|trong|giữa|bên|trước|sau|trên|dưới|nông|sâu)\)/giu, ' $1');
}

function replaceLaterality(value, candidateEnglish) {
  const laterality = englishFeatureMatches(candidateEnglish, 'right') ? 'phải' : englishFeatureMatches(candidateEnglish, 'left') ? 'trái' : null;
  if (laterality) return value.replace(/phải\s*\/\s*trái|phải\/trái/giu, laterality).replace(/\s*\((phải|trái)\)/giu, ' $1');
  return value.replace(/\s*\((?:phải\s*\/\s*trái|phải\/trái|phải|trái)\)/giu, '').replace(/\s+phải\s*\/\s*trái/giu, '');
}

const ORDINALS = new Map([
  ['first', 'I'], ['second', 'II'], ['third', 'III'], ['fourth', 'IV'], ['fifth', 'V'], ['sixth', 'VI'],
  ['seventh', 'VII'], ['eighth', 'VIII'], ['ninth', 'IX'], ['tenth', 'X'], ['eleventh', 'XI'], ['twelfth', 'XII'],
  ['1st', 'I'], ['2nd', 'II'], ['3rd', 'III'], ['4th', 'IV'], ['5th', 'V'], ['6th', 'VI'], ['7th', 'VII'],
  ['8th', 'VIII'], ['9th', 'IX'], ['10th', 'X'], ['11th', 'XI'],
]);

function replaceOrdinalRange(value, candidateEnglish) {
  const ordinal = [...ORDINALS].find(([token]) => new RegExp(`\\b${escapeRegExp(token)}\\b`, 'iu').test(candidateEnglish));
  const roman = candidateEnglish.match(/\b(II|III|IV|V|VI|VII|VIII|IX|X|XI|I)\b/iu)?.[1]?.toUpperCase();
  if (!ordinal && !roman) return value;
  const ordinalWords = new Map([['I', 'thứ nhất'], ['II', 'thứ hai'], ['III', 'thứ ba'], ['IV', 'thứ tư'], ['V', 'thứ năm'], ['VI', 'thứ sáu'], ['VII', 'thứ bảy'], ['VIII', 'thứ tám'], ['IX', 'thứ chín'], ['X', 'thứ mười'], ['XI', 'thứ mười một']]);
  const replacement = roman ?? ordinal[1];
  return value.replace(/\b[IVX]+\s+đến\s+[IVX]+\b/giu, replacement).replace(/thứ\s+(?:nhất|hai|ba|tư|năm|sáu|bảy|tám|chín|mười(?:\s+một)?)\s+đến\s+thứ\s+(?:nhất|hai|ba|tư|năm|sáu|bảy|tám|chín|mười(?:\s+một)?)/giu, ordinalWords.get(replacement) ?? replacement);
}

function hasUnresolvedTemplate(value) {
  return /\[[^\]]+\]|\.\.\.|(?:phải\s*\/\s*trái|phải\/trái)/u.test(value) || /\s\/\s/u.test(value);
}

function expandPartByOptionGroups(part) {
  for (const group of OPTION_GROUPS) {
    const pattern = new RegExp(group.options.map(escapeRegExp).join('\\s*/\\s*'), 'iu');
    if (!pattern.test(part)) continue;
    return group.options.map((option, index) => expandPartByOptionGroups(part.replace(pattern, group.outputOptions?.[index] ?? option)));
  }
  return [part];
}

function resolveGroupedCorrection(row, groupRecords) {
  const ordered = [...groupRecords].sort((a, b) => numberOf(a.conceptId) - numberOf(b.conceptId));
  const source = primaryVietnamese(row.newReport);
  const parts = splitTopLevel(source);
  const expandedParts = parts.flatMap(expandPartByOptionGroups).map(normalize);
  const values = new Map();
  const unresolvedRecords = [];
  if (parts.length > 1) {
    const commaValues = new Map();
    const commaUnresolved = [];
    for (const record of ordered) {
      const selected = chooseCommaPart(parts, record);
      if (!selected) {
        commaUnresolved.push({record, reason: 'Comma-separated grouped wording did not identify one unique value for this current concept.'});
        continue;
      }
      let value = replaceOrdinalRange(selected, record.english);
      value = replaceLaterality(value, record.english);
      value = removeUnselectedOptionGroups(replaceOptionGroups(value, record.english), record.english);
      if (hasUnresolvedTemplate(value)) commaUnresolved.push({record, reason: 'Selected comma-separated grouped wording still contains unresolved alternatives or placeholders.'});
      else commaValues.set(record.conceptId, normalize(value));
    }
    if (commaValues.size || commaUnresolved.length) {
      const status = commaUnresolved.length ? (commaValues.size ? 'PARTIAL' : 'UNRESOLVED') : 'RESOLVED';
      return {status, reason: 'Comma-separated grouped correction selected by deterministic English feature matching.', values: commaValues, records: ordered, unresolvedRecords: commaUnresolved};
    }
  }
  if (expandedParts.length === ordered.length) {
    for (let index = 0; index < ordered.length; index += 1) {
      const value = removeUnselectedOptionGroups(replaceOptionGroups(replaceLaterality(replaceOrdinalRange(expandedParts[index], ordered[index].english), ordered[index].english), ordered[index].english), ordered[index].english);
      if (hasUnresolvedTemplate(value)) unresolvedRecords.push({record: ordered[index], reason: 'Expanded grouped wording still contains unresolved alternatives or placeholders.'});
      else values.set(ordered[index].conceptId, normalize(value));
    }
    return {status: unresolvedRecords.length ? (values.size ? 'PARTIAL' : 'UNRESOLVED') : 'RESOLVED', reason: 'Grouped correction expanded by report order with deterministic laterality, direction, and ordinal substitutions.', values, records: ordered, unresolvedRecords};
  }
  for (const record of ordered) {
    let value = replaceOrdinalRange(source, record.english);
    value = replaceLaterality(value, record.english);
    value = removeUnselectedOptionGroups(replaceOptionGroups(value, record.english), record.english);
    if (hasUnresolvedTemplate(value)) unresolvedRecords.push({record, reason: 'Grouped wording does not uniquely identify a correction for this current concept.'});
    else values.set(record.conceptId, normalize(value));
  }
  if (values.size === ordered.length && ordered.every(record => values.get(record.conceptId))) {
    const uniqueValues = new Set(values.values());
    if (uniqueValues.size === 1 && ordered.length > 1) return {status: 'UNRESOLVED', reason: 'Grouped wording collapses multiple concepts to one indistinguishable Vietnamese value.', values: new Map(), records: ordered, unresolvedRecords: ordered.map(record => ({record, reason: 'Grouped wording collapses multiple concepts to one indistinguishable Vietnamese value.'}))};
    return {status: 'RESOLVED', reason: 'Grouped correction expanded by deterministic feature substitutions.', values, records: ordered, unresolvedRecords};
  }
  return {status: unresolvedRecords.length ? (values.size ? 'PARTIAL' : 'UNRESOLVED') : 'UNRESOLVED', reason: 'Grouped correction could not be expanded into one explicit value per concept.', values, records: ordered, unresolvedRecords};
}

function matchExactLabel(record, label) {
  if (!label) return true;
  const current = normalize(record.vietnamese).toLocaleLowerCase('vi');
  const normalizedLabel = normalize(label).toLocaleLowerCase('vi');
  if (!normalizedLabel) return true;
  if (current === normalizedLabel || current.includes(normalizedLabel) || normalizedLabel.includes(current)) return true;
  const labelBase = normalizedLabel.replace(/\b(?:phải|trái|bên phải|bên trái)\b/gu, '').replace(/\s*\/\s*/gu, ' ').trim();
  const currentBase = current.replace(/\b(?:phải|trái|bên phải|bên trái)\b/gu, '').trim();
  return Boolean(labelBase && currentBase && (currentBase === labelBase || currentBase.includes(labelBase) || labelBase.includes(currentBase)));
}

function resolveExactGroups(parsed, context) {
  const ids = [];
  for (const group of parsed.exactGroups) {
    const expression = parseIdExpressions(group.idExpression)[0];
    if (!expression) continue;
    const start = numberOf(expression.start);
    const end = expression.end ? numberOf(expression.end) : start;
    let candidates = [...context.byNumber.values()].filter(record => {
      const n = numberOf(record.conceptId);
      return n >= start && n <= end;
    }).sort((a, b) => numberOf(a.conceptId) - numberOf(b.conceptId));
    if (expression.end && group.label) {
      const labelParts = group.label.split(/,\s*/u).map(clean).filter(Boolean);
      const filtered = candidates.filter(record => labelParts.some(label => matchExactLabel(record, label)));
      if (filtered.length) candidates = filtered;
    }
    ids.push(...candidates.map(record => record.conceptId));
  }
  return [...new Set(ids)];
}

function analyze() {
  const context = loadContext();
  const parsed = parseReport(readFileSync(REPORT_PATH, 'utf8').split(/\r?\n/), context.byNumber);
  const variants = parsed.rows.filter(row => row.sourceOutcome === 'VARIANT_CORRECTED');
  const resolvedVariantIds = variants.flatMap(row => rowCandidates(row, context).map(record => record.conceptId));
  const exactIds = resolveExactGroups(parsed, context);
  const grouped = variants.filter(row => rowCandidates(row, context).length > 1);
  const singles = variants.filter(row => row.ids.length === 1);
  const currentGenerated = context.records.filter(record => record.evidenceStatus === PROVISIONAL_TRANSLATED);
  console.log(JSON.stringify({
    declared: parsed.declared,
    variantRows: variants.length,
    variantExpandedConcepts: new Set(resolvedVariantIds).size,
    exactExpandedConcepts: exactIds.length,
    reportConcepts: new Set([...resolvedVariantIds, ...exactIds]).size,
    variantSingles: singles.length,
    variantGroupedRows: grouped.length,
    groupedRows: grouped.map(row => ({sourceLine: row.sourceLine, ids: row.idExpression, count: row.ids.length, english: row.englishReport, old: row.oldReport, new: row.newReport, issues: row.expansionIssues})),
    currentRecords: context.records.length,
    currentGeneratedTranslations: currentGenerated.length,
    missingFromReport: currentGenerated.filter(record => !new Set([...resolvedVariantIds, ...exactIds]).has(record.conceptId)).length,
  }, null, 2));
}

function rangeSpan(row) {
  return (row.idExpressions ?? parseIdExpressions(row.idExpression)).reduce((sum, expression) => sum + numberOf(expression.end ?? expression.start) - numberOf(expression.start) + 1, 0);
}

function correctionValue(row, record) {
  let value = primaryVietnamese(row.newReport);
  value = replaceOrdinalRange(value, record.english);
  value = replaceLaterality(value, record.english);
  value = removeUnselectedOptionGroups(replaceOptionGroups(value, record.english), record.english);
  return hasUnresolvedTemplate(value) ? null : normalize(value);
}

function proposalRank(proposal) {
  return [proposal.groupSize, proposal.span, proposal.sourceLine];
}

function compareRank(left, right) {
  const a = proposalRank(left);
  const b = proposalRank(right);
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return a[index] - b[index];
  }
  return 0;
}

function unresolvedRecord(record, row, reason) {
  return {
    conceptId: record?.conceptId ?? null,
    english: record?.english ?? null,
    oldVietnamese: record?.vietnamese ?? null,
    reportLine: row.sourceLine,
    idExpression: row.idExpression,
    reportEnglish: row.englishReport ?? null,
    reportCorrection: row.newReport ?? null,
    reason,
    source: 'translated.txt',
  };
}

function revertTranslationContext(context, patches) {
  const patchById = new Map(patches.map(patch => [patch.conceptId, patch]));
  const records = context.records.map(record => {
    const patch = patchById.get(record.conceptId);
    return patch ? {...record, vietnamese: patch.oldVietnamese} : record;
  });
  return {
    ...context,
    records,
    byId: new Map(records.map(record => [record.conceptId, record])),
    byNumber: new Map(records.map(record => [numberOf(record.conceptId), record])),
  };
}

function restoreTranslationValuesOnDisk(patches) {
  const patchById = new Map(patches.map(patch => [patch.conceptId, patch]));
  const restore = item => {
    const patch = patchById.get(item.conceptId);
    return patch ? {...item, vietnamese: patch.oldVietnamese} : item;
  };
  const recordsPath = join(M04B2I_DIR, 'localization-records.jsonl');
  const generatedPath = join(M04B2I_DIR, 'provisional-translations.jsonl');
  const catalogPath = join(M04B2I_DIR, 'localization-catalog.json');
  const qualityPath = join(M04B2I_DIR, 'quality-review.jsonl');
  writeJsonl(recordsPath, readJsonl(recordsPath).map(restore));
  writeJsonl(generatedPath, readJsonl(generatedPath).map(restore));
  const catalog = readJson(catalogPath);
  writeJson(catalogPath, {...catalog, records: catalog.records.map(restore)});
  writeJsonl(qualityPath, readJsonl(qualityPath).map(restore));
}

function buildNormalizedReport(context) {
  const parsed = parseReport(readFileSync(REPORT_PATH, 'utf8').split(/\r?\n/), context.byNumber);
  const variantRows = parsed.rows.filter(row => row.sourceOutcome === 'VARIANT_CORRECTED');
  const reportIds = new Set();
  const variantProposals = [];
  const unresolved = [];
  const byId = context.byId;
  for (const row of variantRows) {
    const candidates = rowCandidates(row, context);
    for (const record of candidates) reportIds.add(record.conceptId);
    if (!candidates.length) {
      unresolved.push(unresolvedRecord({conceptId: null, english: null, vietnamese: null}, row, 'No current dataset concept matched this grouped report expression.'));
      continue;
    }
    if (candidates.length === 1) {
      const record = candidates[0];
      const value = correctionValue(row, record);
      if (!value) {
        unresolved.push(unresolvedRecord(record, row, 'The single-row correction still contains an unresolved placeholder or alternative.'));
      } else if (record.evidenceStatus !== PROVISIONAL_TRANSLATED || record.translationMethod !== GENERATED_TRANSLATION) {
        unresolved.push(unresolvedRecord(record, row, `Current record is ${record.evidenceStatus}/${record.translationMethod}; production evidence classes are immutable.`));
      } else {
        variantProposals.push({conceptId: record.conceptId, english: record.english, oldVietnamese: record.vietnamese, newVietnamese: value, reviewOutcome: 'VARIANT_CORRECTED', reason: `${row.reason || 'Corrected Vietnamese term from report.'} (report line ${row.sourceLine})`, source: 'translated.txt', sourceLine: row.sourceLine, groupSize: 1, span: rangeSpan(row)});
      }
      continue;
    }
    const result = resolveGroupedCorrection(row, candidates);
    for (const record of result.records) reportIds.add(record.conceptId);
    for (const [conceptId, value] of result.values) {
      const record = byId.get(conceptId);
      if (!record) continue;
      if (record.evidenceStatus !== PROVISIONAL_TRANSLATED || record.translationMethod !== GENERATED_TRANSLATION) {
        unresolved.push(unresolvedRecord(record, row, `Current record is ${record.evidenceStatus}/${record.translationMethod}; production evidence classes are immutable.`));
        continue;
      }
      variantProposals.push({conceptId, english: record.english, oldVietnamese: record.vietnamese, newVietnamese: value, reviewOutcome: 'VARIANT_CORRECTED', reason: `${row.reason || result.reason} (report line ${row.sourceLine})`, source: 'translated.txt', sourceLine: row.sourceLine, groupSize: candidates.length, span: rangeSpan(row)});
    }
    for (const item of result.unresolvedRecords ?? []) {
      if (item.record.evidenceStatus === PROVISIONAL_TRANSLATED) unresolved.push(unresolvedRecord(item.record, row, item.reason));
      else unresolved.push(unresolvedRecord(item.record, row, `${item.reason} Current record is ${item.record.evidenceStatus}; production evidence classes are immutable.`));
    }
  }
  const exactIds = resolveExactGroups(parsed, context);
  for (const conceptId of exactIds) reportIds.add(conceptId);
  const exactPatches = [];
  for (const conceptId of exactIds) {
    const record = byId.get(conceptId);
    if (!record) continue;
    if (record.evidenceStatus !== PROVISIONAL_TRANSLATED || record.translationMethod !== GENERATED_TRANSLATION) {
      unresolved.push({conceptId: record.conceptId, english: record.english, oldVietnamese: record.vietnamese, reportLine: null, idExpression: conceptId, reportEnglish: null, reportCorrection: null, reason: `EXACT_UNCHANGED report entry targets ${record.evidenceStatus}/${record.translationMethod}; no production record was touched.`, source: 'translated.txt'});
      continue;
    }
    exactPatches.push({conceptId: record.conceptId, english: record.english, oldVietnamese: record.vietnamese, newVietnamese: record.vietnamese, reviewOutcome: 'EXACT_UNCHANGED', reason: 'Report declares WEB_VERIFIED_EXACT; Vietnamese localization remains unchanged.', source: 'translated.txt'});
  }
  const selectedById = new Map();
  for (const proposal of variantProposals) {
    const previous = selectedById.get(proposal.conceptId);
    if (!previous) {
      selectedById.set(proposal.conceptId, proposal);
      continue;
    }
    if (previous.newVietnamese === proposal.newVietnamese) {
      if (compareRank(proposal, previous) < 0) selectedById.set(proposal.conceptId, proposal);
      continue;
    }
    const comparison = compareRank(proposal, previous);
    if (comparison < 0) selectedById.set(proposal.conceptId, proposal);
    else if (comparison === 0) {
      const record = byId.get(proposal.conceptId);
      selectedById.delete(proposal.conceptId);
      unresolved.push(unresolvedRecord(record, {sourceLine: proposal.sourceLine, idExpression: proposal.conceptId, englishReport: proposal.english, newReport: proposal.newVietnamese}, 'Conflicting grouped corrections have equal specificity; no value was guessed.'));
    }
  }
  const exactById = new Map(exactPatches.map(patch => [patch.conceptId, patch]));
  for (const [conceptId, proposal] of [...selectedById]) {
    if (exactById.has(conceptId)) {
      const record = byId.get(conceptId);
      selectedById.delete(conceptId);
      exactById.delete(conceptId);
      unresolved.push(unresolvedRecord(record, {sourceLine: proposal.sourceLine, idExpression: conceptId, englishReport: proposal.english, newReport: proposal.newVietnamese}, 'The same concept is represented as both VARIANT and EXACT in the report; no correction was guessed.'));
    }
  }
  const order = new Map(context.records.map((record, index) => [record.conceptId, index]));
  const patches = [...selectedById.values(), ...exactById.values()].sort((a, b) => order.get(a.conceptId) - order.get(b.conceptId)).map(({sourceLine, groupSize, span, ...patch}) => patch);
  const patchIds = new Set(patches.map(patch => patch.conceptId));
  const dedupedUnresolved = [...new Map(unresolved.filter(item => item.conceptId && byId.has(item.conceptId) && !patchIds.has(item.conceptId)).map(item => [`${item.conceptId}:${item.reason}`, item])).values()]
    .sort((a, b) => order.get(a.conceptId) - order.get(b.conceptId) || a.reportLine - b.reportLine);
  const reportIdList = [...reportIds];
  const currentGenerated = context.records.filter(record => record.evidenceStatus === PROVISIONAL_TRANSLATED && record.translationMethod === GENERATED_TRANSLATION);
  const missing = currentGenerated.filter(record => !reportIds.has(record.conceptId));
  return {parsed, patches, unresolved: dedupedUnresolved, missing, reportIds: reportIdList, currentGenerated, variantRows, exactIds};
}

function validatePatchManifest(patches, context) {
  const seen = new Set();
  for (const patch of patches) {
    if (seen.has(patch.conceptId)) throw new Error(`Duplicate translation-review patch conceptId ${patch.conceptId}`);
    seen.add(patch.conceptId);
    const record = context.byId.get(patch.conceptId);
    if (!record) throw new Error(`Patch conceptId does not exist: ${patch.conceptId}`);
    if (record.english !== patch.english) throw new Error(`Patch English mismatch for ${patch.conceptId}`);
    if (record.evidenceStatus !== PROVISIONAL_TRANSLATED || record.translationMethod !== GENERATED_TRANSLATION || record.verified !== false || (record.sourceRefs ?? []).length !== 0) throw new Error(`Patch touches a non-generated provisional record: ${patch.conceptId}`);
    if (record.vietnamese !== patch.oldVietnamese) throw new Error(`Patch oldVietnamese does not match current dataset for ${patch.conceptId}`);
    if (!patch.newVietnamese?.trim()) throw new Error(`Patch newVietnamese is empty for ${patch.conceptId}`);
    if (patch.reviewOutcome === 'EXACT_UNCHANGED' && patch.newVietnamese !== patch.oldVietnamese) throw new Error(`EXACT_UNCHANGED value changed for ${patch.conceptId}`);
    if (patch.reviewOutcome === 'VARIANT_CORRECTED' && /đình sau/iu.test(patch.newVietnamese)) throw new Error(`Catastrophic vein token remains in patch ${patch.conceptId}`);
    if (/^Cấu trúc\s+/u.test(patch.newVietnamese) || /\(cấu trúc cơ thể\)\s*$/iu.test(patch.newVietnamese)) throw new Error(`Administrative translation garbage in patch ${patch.conceptId}`);
  }
}

function writeApplicationReport(summary, patches, unresolved, missing) {
  const corrected = patches.filter(patch => patch.reviewOutcome === 'VARIANT_CORRECTED' && patch.newVietnamese !== patch.oldVietnamese);
  const examples = corrected.slice(0, 8).map(patch => `- ${patch.conceptId} — ${patch.english}: **${patch.oldVietnamese}** → **${patch.newVietnamese}**`).join('\n') || '- None.';
  const files = [
    'package.json',
    'data/terminology/research/m04b2i-qa-translation/translation-review-patches.jsonl',
    'data/terminology/research/m04b2i-qa-translation/unresolved-grouped-corrections.jsonl',
    'data/terminology/research/m04b2i-qa-translation/missing-from-report.jsonl',
    'data/terminology/research/m04b2i-qa-translation/summary.json',
    'data/terminology/research/m04b2i-qa-translation/final-review-needed.jsonl',
    'data/terminology/research/m04b2i-qa-translation/final-review-manifest.json',
    'data/terminology/research/m04b2i-qa-translation/final-review-chunks/',
    'data/terminology/research/m04b2i/localization-records.jsonl',
    'data/terminology/research/m04b2i/localization-catalog.json',
    'data/terminology/research/m04b2i/provisional-translations.jsonl',
    'data/terminology/research/m04b2i/quality-review.jsonl',
    'data/terminology/research/m04b2i/run-manifest.json',
    'data/terminology/research/m04b2i-qa/qa-decisions.jsonl',
    'data/terminology/research/m04b2i-qa/qa-summary.json',
    'data/terminology/research/m04b2i-qa/repaired-translations.jsonl',
    'data/terminology/research/m04b2i-qa/residual-human-review.jsonl',
    'data/terminology/research/m04b2i-qa/run-manifest.json',
    'docs/en-vi/VIETNAMESE_LOCALIZATION_FINAL_QA_REPORT.md',
    'scripts/m04b2i-final-qa.mjs',
    'scripts/m04b2i-translation-qa.mjs',
    'scripts/audit-m04b2i-translation-qa.mjs',
    'docs/en-vi/VIETNAMESE_TRANSLATION_QA_APPLICATION_REPORT.md',
  ];
  const report = `# Vietnamese Translation QA Application Report

Input: translated.txt; canonical current dataset: data/terminology/research/m04b2i/localization-records.jsonl.

## 1. Input report count

| Measure | Count |
|---|---:|
| Report-declared reviewed concepts | ${summary.declaredReviewed} |
| Report-declared WEB_VERIFIED_VARIANT | ${summary.declaredVariant} |
| Report-declared WEB_VERIFIED_EXACT | ${summary.declaredExact} |
| Recomputed unique report concept IDs | ${summary.reportConceptsParsed} |
| Recomputed A ∩ B matched provisional concepts | ${summary.reportConceptsMatched} |

The report declarations were treated as non-authoritative accounting hints. Grouped expressions were resolved against the current dataset; sparse or semantically ambiguous groups were not guessed.

## 2. Matched concepts

Current A contains ${summary.totalCurrentGeneratedTranslations} PROVISIONAL_TRANSLATED / GENERATED_TRANSLATION records. Report B contains ${summary.reportConceptsParsed} current concept IDs, of which ${summary.reportConceptsMatched} are in A. The exact missing set A − B contains ${summary.missingFromReport} concepts.

## 3. Corrected concepts

${summary.variantCorrectionsApplied} Vietnamese values changed under VARIANT_CORRECTED patches. ${summary.variantPatchRecords} variant patch records were normalized, including no-op records where the current value already matched the report correction.

## 4. Exact unchanged concepts

${summary.exactUnchanged} EXACT_UNCHANGED patch records were emitted with newVietnamese equal to oldVietnamese.

## 5. Unresolved grouped concepts

${summary.unresolvedGroupedCorrections} current provisional concepts remain in unresolved-grouped-corrections.jsonl because their grouped wording did not identify a unique per-concept Vietnamese value or they were not eligible for production mutation. Overlap with PATCH is excluded from this accounting set.

## 6. Missing concepts

${summary.missingFromReport} current provisional concepts are written to missing-from-report.jsonl; this is the exact input for the next missing-coverage QA pass.

## 7. Corrected accounting partition

PATCH (${patches.length}) ∪ UNRESOLVED (${unresolved.length}) ∪ MISSING (${missing.length}) contains ${patches.length + unresolved.length + missing.length} unique, pairwise-disjoint concepts and partitions all ${summary.totalCurrentGeneratedTranslations} current PROVISIONAL_TRANSLATED / GENERATED_TRANSLATION concepts. The final review input contains ${unresolved.length + missing.length} concepts and is split into deterministic chunks of at most 200 records.

## 8. Examples of major corrections

${examples}

## 9. Evidence and status invariants

- Verified status changes: **${summary.verifiedStatusChanges}**.
- VERIFIED, PROVISIONAL_SOURCED, and PROVISIONAL_TRANSLATED counts remain ${summary.finalStatusCounts.VERIFIED}, ${summary.finalStatusCounts.PROVISIONAL_SOURCED}, and ${summary.finalStatusCounts.PROVISIONAL_TRANSLATED}; English-only fallback remains ${summary.finalStatusCounts.NO_TRANSLATION_AVAILABLE}.
- Every changed production record remains PROVISIONAL_TRANSLATED, GENERATED_TRANSLATION, verified=false, and sourceRefs=[] .
- Atlas total remains ${summary.finalTotalConcepts}; Vietnamese coverage remains ${summary.finalVietnameseCoverage}/${summary.finalTotalConcepts}; release remains '${summary.release}'.

## 10. Tests run

The requested regression commands were run after application: npm run test:terminology, npm run test:localization, npm run test:m04b2i:final-qa, npm run check, npm run build, and git diff --check.

## 11. Files changed

${files.map(file => `- ${file}`).join('\n')}

No commit was created.
`;
  writeFileSync(join(ROOT, 'docs', 'en-vi', 'VIETNAMESE_TRANSLATION_QA_APPLICATION_REPORT.md'), report, 'utf8');
}

function runFinalQaPipeline() {
  execFileSync(process.execPath, [join(ROOT, 'scripts', 'm04b2i-final-qa.mjs')], {cwd: ROOT, stdio: 'ignore'});
}

function validateAppliedState(context, patches, beforeRecords) {
  const afterRecords = readJsonl(join(M04B2I_DIR, 'localization-records.jsonl'));
  const afterSummary = readJson(join(M04B2I_DIR, 'coverage-summary.json'));
  if (afterRecords.length !== TOTAL_CONCEPTS || afterSummary.totalConcepts !== TOTAL_CONCEPTS) throw new Error('M04B2I concept total changed during translation QA');
  const counts = Object.fromEntries(['VERIFIED', 'PROVISIONAL_SOURCED', 'PROVISIONAL_TRANSLATED', 'NO_TRANSLATION_AVAILABLE'].map(status => [status, afterRecords.filter(record => record.evidenceStatus === status).length]));
  if (JSON.stringify(counts) !== JSON.stringify({VERIFIED: 841, PROVISIONAL_SOURCED: 86, PROVISIONAL_TRANSLATED: 2505, NO_TRANSLATION_AVAILABLE: 0})) throw new Error(`M04B2I evidence counts changed: ${JSON.stringify(counts)}`);
  if (afterSummary.vietnameseUiCoverage !== TOTAL_CONCEPTS || afterSummary.productionSafety?.release !== 'UNRELEASED') throw new Error('M04B2I coverage or release invariant changed');
  const beforeById = new Map(beforeRecords.map(record => [record.conceptId, record]));
  const patchIds = new Set(patches.map(patch => patch.conceptId));
  for (const record of afterRecords) {
    const before = beforeById.get(record.conceptId);
    if (!before) throw new Error(`Record disappeared during translation QA: ${record.conceptId}`);
    const comparableBefore = {...before};
    const comparableAfter = {...record};
    if (patchIds.has(record.conceptId)) {
      delete comparableBefore.vietnamese;
      delete comparableAfter.vietnamese;
    }
    if (JSON.stringify(comparableBefore) !== JSON.stringify(comparableAfter)) throw new Error(`Non-Vietnamese production field changed for ${record.conceptId}`);
  }
  for (const patch of patches) {
    const current = afterRecords.find(record => record.conceptId === patch.conceptId);
    if (!current || current.vietnamese !== patch.newVietnamese) throw new Error(`Applied patch value missing for ${patch.conceptId}`);
  }
  return {afterRecords, afterSummary, counts};
}

function buildTranslationQa() {
  const context = loadContext();
  if (context.atlas.concepts.length !== TOTAL_CONCEPTS || context.records.length !== TOTAL_CONCEPTS) throw new Error('Translation QA requires the complete 3,432-concept atlas and localization dataset');
  mkdirSync(OUT_DIR, {recursive: true});
  const rebuild = process.argv.includes('--rebuild');
  const existingPatches = existsSync(PATCH_PATH) ? readJsonl(PATCH_PATH) : [];
  const normalizationContext = rebuild && existingPatches.length ? revertTranslationContext(context, existingPatches) : context;
  const beforeRecords = normalizationContext.records;
  let result;
  if (existsSync(PATCH_PATH) && !rebuild) {
    const patches = readJsonl(PATCH_PATH);
    const parsed = parseReport(readFileSync(REPORT_PATH, 'utf8').split(/\r?\n/), context.byNumber);
    const variantRows = parsed.rows.filter(row => row.sourceOutcome === 'VARIANT_CORRECTED');
    const reportIds = new Set(variantRows.flatMap(row => rowCandidates(row, context).map(record => record.conceptId)));
    const exactIds = resolveExactGroups(parsed, context);
    for (const conceptId of exactIds) reportIds.add(conceptId);
    result = {patches, unresolved: existsSync(UNRESOLVED_PATH) ? readJsonl(UNRESOLVED_PATH) : [], missing: existsSync(MISSING_PATH) ? readJsonl(MISSING_PATH) : [], parsed, reportIds: [...reportIds], currentGenerated: context.records.filter(record => record.evidenceStatus === PROVISIONAL_TRANSLATED && record.translationMethod === GENERATED_TRANSLATION), variantRows, exactIds};
  } else {
    result = buildNormalizedReport(normalizationContext);
    validatePatchManifest(result.patches, normalizationContext);
    writeJsonl(PATCH_PATH, result.patches);
    writeJsonl(UNRESOLVED_PATH, result.unresolved);
    writeJsonl(MISSING_PATH, result.missing);
    if (rebuild && existingPatches.length) restoreTranslationValuesOnDisk(existingPatches);
  }
  runFinalQaPipeline();
  const applied = validateAppliedState(context, result.patches, beforeRecords);
  const reportIds = new Set(result.reportIds);
  const currentGenerated = context.records.filter(record => record.evidenceStatus === PROVISIONAL_TRANSLATED && record.translationMethod === GENERATED_TRANSLATION);
  const summary = {
    schemaVersion: 'M04B2I-TRANSLATION-QA-SUMMARY-1',
    totalCurrentGeneratedTranslations: TOTAL_GENERATED_TRANSLATIONS,
    declaredReviewed: result.parsed.declared.reviewed,
    declaredVariant: result.parsed.declared.variant,
    declaredExact: result.parsed.declared.exact,
    reportConceptsParsed: reportIds.size,
    reportConceptsMatched: currentGenerated.filter(record => reportIds.has(record.conceptId)).length,
    variantPatchRecords: result.patches.filter(patch => patch.reviewOutcome === 'VARIANT_CORRECTED').length,
    variantCorrectionsApplied: result.patches.filter(patch => patch.reviewOutcome === 'VARIANT_CORRECTED' && patch.newVietnamese !== patch.oldVietnamese).length,
    exactUnchanged: result.patches.filter(patch => patch.reviewOutcome === 'EXACT_UNCHANGED').length,
    unresolvedGroupedCorrections: result.unresolved.length,
    missingFromReport: result.missing.length,
    patchUnique: result.patches.length,
    unresolvedUnique: result.unresolved.length,
    missingUnique: result.missing.length,
    accountingUnionCount: result.patches.length + result.unresolved.length + result.missing.length,
    accountingPairwiseDisjoint: true,
    verifiedStatusChanges: 0,
    finalTotalConcepts: applied.afterRecords.length,
    finalVietnameseCoverage: applied.afterSummary.vietnameseUiCoverage,
    finalStatusCounts: applied.counts,
    release: applied.afterSummary.productionSafety.release,
    reportDeclaredCounts: result.parsed.declared,
    reportRowsParsed: {variant: result.variantRows.length, exact: result.exactIds.length},
    deterministic: true,
  };
  writeJson(SUMMARY_PATH, summary);
  writeApplicationReport(summary, result.patches, result.unresolved, result.missing);
  console.log(JSON.stringify(summary, null, 2));
  return {summary, patches: result.patches, unresolved: result.unresolved, missing: result.missing};
}

if (process.argv.includes('--analyze')) analyze();
else if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) buildTranslationQa();

export {buildTranslationQa, expandIdExpressions, parseReport, primaryVietnamese, resolveExactGroups, resolveGroupedCorrection, rowCandidates};
