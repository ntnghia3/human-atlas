import {existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {SYSTEMS} from '../app/anatomy.ts';
import {
  classifyInspectArchetype,
  computeRelatedConceptIds,
  detectBilateralPairs,
  detectSideFromName,
  resolvePrimarySystem,
} from '../app/pro-inspect/classify.ts';
import {mirrorTextLaterality} from '../app/pro-inspect/mirror.ts';
import {findOcrGibberishIssues} from './lib/ocr-quality.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OCR_CACHE_DIR = resolve(ROOT, '.local-sources/ocr-cache');
const GLOSSARY_PATH = resolve(ROOT, '.local-sources/hmu-2025-glossary.jsonl');
const ATLAS_PATH = resolve(ROOT, 'public/models/atlas.json');
const LOC_CATALOG_PATH = resolve(
  ROOT,
  'data/terminology/research/m04b2i/localization-catalog.json',
);
const CURATED_MUSCLE_TABLES_PATH = resolve(
  ROOT,
  'data/pro-inspect/curated-muscle-tables.json',
);
const DATA_DIR = resolve(ROOT, 'data/pro-inspect');
const REPORT_PATH = resolve(ROOT, 'docs/en-vi/PRO_INSPECT_COVERAGE_REPORT.md');
const IGNORED_DATA_FILES = new Set(['index.json', 'curated-muscle-tables.json']);

const STARTER_IDS = new Set([
  'FMA24474',
  'FMA24475',
  'FMA37684',
  'FMA37685',
  'FMA7088',
  'FMA3768',
]);

// ---------- Text Normalization & Deterministic OCR Cleanup ----------

const OCR_VI_REPLACEMENTS = [
  [/\bnguyên\s*u[yỷ]\b/gi, 'nguyên ủy'],
  [/\bb[ảa]m\s*tận\b/gi, 'bám tận'],
  [/\bcảnh\s*tay\b/gi, 'cánh tay'],
  [/\bc[ăa]ng\s*tay\b/gi, 'cẳng tay'],
  [/\bcằng\s*tay\b/gi, 'cẳng tay'],
  [/\bcắng\s*tay\b/gi, 'cẳng tay'],
  [/\bc[ăa]ng\s*chân\b/gi, 'cẳng chân'],
  [/\bcằng\s*chân\b/gi, 'cẳng chân'],
  [/\bthan\s+(xương|não|đốt|cơ)\b/gi, 'thân $1'],
  [/\bth[âa]n\s*kinh\b/gi, 'thần kinh'],
  [/\bchi\s*ph[ôố]i\b/gi, 'chi phối'],
  [/\bchỉ\s*ph[ôố]i\b/gi, 'chi phối'],
  [/\bdây\s*ch[ăẳ]ng\b/gi, 'dây chằng'],
  [/\b[6éóô]\s*ch[aả]o\b/gi, 'ổ chảo'],
  [/\bh[ồô]\s+(trên\s+gai|dưới\s+gai|dưới\s+vai|quay|vẹt|khuỷu|chậu|sọ)/gi, 'hố $1'],
  [/\b(?:hd|ho|hồ)\s+(lõm|chậu|sọ|dưới\s+lưỡi|dưới\s+hàm|khoeo)\b/gi, 'hố $1'],
  [/\b(tuần\s+hoàn|động\s+mạch|tĩnh\s+mạch|màng|thùy|cuống|rốn|đỉnh|định|đáy|nền|mặt|các\s+mặt|hai|mỗi|lên|từ|với)\s+ph[ôồố]i\b/gi, '$1 phổi'],
  [/\bph[ôồố]i\s+(trái|phải|có|nằm)\b/gi, 'phổi $1'],
  [/\bkhuyu\b/gi, 'khuỷu'],
  [/\bkhớp\s*gôi\b/gi, 'khớp gối'],
  [/\bđộng\s*mạch\s*gôi\b/gi, 'động mạch gối'],
  [/\bc[ỏo]\s*tay\b/gi, 'cổ tay'],
  [/\bc[ỏo]\s*chân\b/gi, 'cổ chân'],
  [/\bcô\s+(chân|tụy)\b/gi, 'cổ $1'],
  [/\b(đoạn|mạc)\s+cô\b/gi, '$1 cổ'],
  [/\bxương\s*d[oò]n\b/gi, 'xương đòn'],
  [/\bxương\s*đon\b/gi, 'xương đòn'],
  [/\bdưới\s+don\b/gi, 'dưới đòn'],
  [/\bm[ỏo]m\s*qua\b/gi, 'mỏm quạ'],
  [/\bxương\s*c[ảa]nh\s*tay\b/gi, 'xương cánh tay'],
  [/\bng[ảa]n\s*c[ơo]\b/gi, 'ngăn cơ'],
  [/\bđ[ộo]ng\s*tac\b/gi, 'động tác'],
  [/\bgi[ảa]i\s*ph[ầẫ]u\b/gi, 'giải phẫu'],
  [/\bt[ĩi]nh\s*m[ạa]ch\b/gi, 'tĩnh mạch'],
  [/\bđ[ộo]ng\s*m[ạa]ch\b/gi, 'động mạch'],
  [/\bdong\s*mach\b/gi, 'động mạch'],
  [/\bmach\s+chu\b/gi, 'mạch chủ'],
  [/\b[ôo]\s*c[ốô]i\b/gi, 'ổ cối'],
  [/\bm[ảa]o\s*ch[ậa]u\b/gi, 'mào chậu'],
  [/\b(hai|của|ở|bờ|rốn|cực|mạc|cuống|bể|tuyến\s+thượng)\s+th[ạa]n\b/gi, '$1 thận'],
  [/\bth[ạa]n\s+(trái|phải|lớn|nằm|có|được)\b/gi, 'thận $1'],
  [/\bb[àa]ng\s*quang\b/gi, 'bàng quang'],
  [/\bni[ệe]u\s*qu[ảa]n\b/gi, 'niệu quản'],
  [/\b(?:m[ặa]t|mat)\s*(trước|sau|trên|dưới|trong|ngoài|khớp|cá)\b/gi, 'mặt $1'],
  [/\bb[ờơ]\s*(trên|dưới|trong|ngoài)\b/gi, 'bờ $1'],
  [/\bbờ\s*sac\b/gi, 'bờ sắc'],
  [/\bch[ủu]\s*y[ếe]u\b/gi, 'chủ yếu'],
  [/\bng[ơo]n\s*c[áa]i\b/gi, 'ngón cái'],
  [/\bm[ỏo]m\s*c[ùu]ng\s*vai\b/gi, 'mỏm cùng vai'],
  [/\b([Cc])o\s+(ngực|lưng|thang|delta|cánh|nhị|tam|chậu|thắt|may|tứ|khép|thon|lược|duỗi|gấp|sấp|ngửa|nâng|trám|tròn|dưới|trên|chày|mác|bụng|gan|khoeo|thẳng|chéo|ngang|cắn|thái|chân|vòng|mũi|cười|gò|mút|cơ)\b/g, '$1ơ $2'],
  [/\bc[ơo]\s+([A-Z])/g, 'cơ $1'],
  [/\b(\d+)\s*\/\s*(\d+)\b/g, '$1/$2'],
  [/\[6i\s+củ/gi, 'lồi củ'],
  [/\[\d+\w*\s*/g, ''],
  [/\bH6\b/g, 'Hố'],
  [/\brdnh\b/gi, 'rãnh'],
  [/\branh\s+(tận|gian|vành|mạch|thần|cơ|động|tĩnh)\b/gi, 'rãnh $1'],
  [/\bddy\b/gi, 'dây'],
  [/\bnhdnh\b/gi, 'nhánh'],
  [/\bmdr\s+khớp/gi, 'mặt khớp'],
  [/\bti[êệ]p\s*khớp/gi, 'tiếp khớp'],
  [/\bti[ếe]p\s*xúc/gi, 'tiếp xúc'],
  [/\btiéu\b/gi, 'tiểu'],
  [/\btuyén\b/gi, 'tuyến'],
  [/\bphéu\b/gi, 'phễu'],
  [/\bcơ\s*phều\b/gi, 'cơ phễu'],
  [/\bbu[ỏô]ng\b/gi, 'buồng'],
  [/\bngoái\b/gi, 'ngoài'],
  [/\bcing\s*tay\b/gi, 'cẳng tay'],
  [/\bdudi\b/gi, 'duỗi'],
  [/\bh[ầa]u\s*hét\b/gi, 'hầu hết'],
  [/\btrảng\b/gi, 'tràng'],
  [/\bm[óo]m\b/gi, 'mỏm'],
  [/\btắm\s+(?:dưới|trên|sợi|mô)/gi, 'tấm $1'],
  [/\bcàc\b/gi, 'các'],
  [/\bthảnh\b/gi, 'thành'],
  [/\bmau\s+chuyển/gi, 'mấu chuyển'],
  [/\bl[ôo]\s+b[iị]t\b/gi, 'lỗ bịt'],
  [/\bban\s+tay/gi, 'bàn tay'],
  [/\bmang\s+gian/gi, 'màng gian'],
  [/\b(?:đốt|dot)\s+s[ôo]ng\b/gi, 'đốt sống'],
  [/\bgian\s+dot\b/gi, 'gian đốt'],
  [/\bđểt\s+sống\b/gi, 'đốt sống'],
  [/\bsống\s+cỏ\b/gi, 'sống cổ'],
  [/\bđiền\s+hình\b/gi, 'điển hình'],
  [/\bmạc\s+chau\b/gi, 'mạc chậu'],
  [/\bchau\s+hông\b/gi, 'chậu hông'],
  [/\brôn\s+thận\b/gi, 'rốn thận'],
  [/\b(?:rôn|ron)\s+ph[ôổ]i\b/gi, 'rốn phổi'],
  [/\bphế\s+qu[áa]n\b/gi, 'phế quản'],
  [/\bkhí\s+quán\b/gi, 'khí quản'],
  [/\btỉnh\s+hoàn\b/gi, 'tinh hoàn'],
  [/\bnh[ãâ]n\s+c[âầ]u\b/gi, 'nhãn cầu'],
  [/\bcung\s+mac\b/gi, 'củng mạc'],
  [/\bmac\s+treo\b/gi, 'mạc treo'],
  [/\bbồn\s+mặt\b/gi, 'bốn mặt'],
  [/\bhình\s+th[ẻê]\b/gi, 'hình thể'],
  [/\bchu\s+tạo\b/gi, 'cấu tạo'],
  [/\bcó\s+th[éê]\b/gi, 'có thể'],
  [/\bcơ\s+th[éê]\b/gi, 'cơ thể'],
  [/\btư\s+thê\b/gi, 'tư thế'],
  [/\bthay\s+đồi\b/gi, 'thay đổi'],
  [/\bnước\s+tiéu\b/gi, 'nước tiểu'],
  [/\bđường\s+di\b/gi, 'đường đi'],
  [/\bdây\s+ch[ia]ng\b/gi, 'dây chằng'],
  [/\b[06]\s+(mắt|mat|mũi|chảo|cối|màng\s+phổi)/gi, 'ổ $1'],
  [/\bổ\s+mat\b/gi, 'ổ mắt'],
  [/\b(?:đầu|ngón)\s+gân\b/gi, m => m.replace(/gân$/i, 'gần')],
  [/\bdot\s+ngón\b/gi, 'đốt ngón'],
  [/\btir\s+đầu\b/gi, 'tứ đầu'],
  [/\bgd\s+dọc\b/gi, 'gờ dọc'],
  [/\bmdt\s+khớp\b/gi, 'mặt khớp'],
  [/\bdau\s+(xa|gần|trên|dưới|ngoài|trong)\b/gi, 'đầu $1'],
  [/\btình\s+mạch\b/gi, 'tĩnh mạch'],
  [/\bh[ôỏ]i\s+tràng\b/gi, 'hồi tràng'],
  [/\bdai\s+tràng\b/gi, 'đại tràng'],
  [/\bruot\s+thừa\b/gi, 'ruột thừa'],
  [/\brong\s+roc\b/gi, 'ròng rọc'],
  [/\blong\s+léo\b/gi, 'lỏng lẻo'],
  [/\bnội\s+tiệt\b/gi, 'nội tiết'],
  [/\bsan\s+sinh\b/gi, 'sản sinh'],
  [/\bhạ\s+đôi\s+thị\b/gi, 'hạ đồi thị'],
  [/\bhạ\s+đôi\b/gi, 'hạ đồi'],
  [/\bđôi\s+thị\b/gi, 'đồi thị'],
  [/\bđồi\s+diện\b/gi, 'đối diện'],
  [/\bcuồi\s+cùng\b/gi, 'cuối cùng'],
  [/\bchom\b/gi, 'chỏm'],
  [/\bchòm(?=,|\s+xương|\s+và)/gi, 'chỏm'],
  [/\b(n[ăa]m)\s+(thấp|cao|ngay|ở|o|ớ|dọc|ngang|trong|ngoài|giữa|trên|dưới|sau|trước|sát|cạnh|lệch)\b/gi, (_, _v, prep) => `nằm ${prep === 'o' || prep === 'ớ' ? 'ở' : prep}`],
  [/\btách\s+ra\s+ớ\b/gi, 'tách ra ở'],
  [/\bvả\b/gi, 'và'],
  [/\bva\s+(được|sau|trước|trong|ngoài|trên|dưới|lọc|đội|phần|động|tĩnh|mỏm|sụn|thận|còn|dải|là|các|hai|ba|tận|ở)\b/gi, 'và $1'],
  [/\bcua\s+(động|tĩnh|thần|xương|cơ|mặt|khớp|ổ|lỗ|hố|rãnh|phổi|tim)\b/gi, 'của $1'],
  [/\bdé\b/gi, 'để'],
  [/\btrung\s+that\b/gi, 'trung thất'],
  [/\bkhôi\s+mỡ\b/gi, 'khối mỡ'],
  [/\bthê\s+mỡ\b/gi, 'thể mỡ'],
  [/\bchi[êé]m\b/gi, 'chiếm'],
  [/\bphân\s+trước\b/gi, 'phần trước'],
  [/\bphản\s+mặt\b/gi, 'phần mắt'],
  [/\bt[ịi]\s+giác\b/gi, 'thị giác'],
  [/\bcuồng\s+tuyến/gi, 'cuống tuyến'],
  [/\bthực\s+quán\b/gi, 'thực quản'],
  [/\bhạch\s+sinh\s+ba\b/gi, 'hạch sinh ba'],
  [/\b([đd]inh|[đd]ịnh)(?!\s+dưỡng)(?=\s+(?:[\uE000-\uE0FF0-9]+\s+)?(?:xương|bánh\s+chè|phổi|tim|cơ|sụn|nằm|hướng|của)\b)/gi, 'đỉnh'],
  [/\b(thùy|một|các|ở|với|kéo\s+dài|gần|xương)\s+(?:đinh|dinh)\b/gi, '$1 đỉnh'],
  [/\bxuong\b/gi, 'xương'],
  [/\bkhop\b/gi, 'khớp'],
  [/\bmôi\s+(buồng|buông|bên|ngón|xương|đốt|mảnh|sụn|phổi|thùy|nhánh)\b/gi, 'mỗi $1'],
  [/\bbuông\b/gi, 'buồng'],
  [/\bquyêt\b/gi, 'quyết'],
  [/\bnhât\b/gi, 'nhất'],
  [/\bthât\b/gi, 'thất'],
  [/\bnão\s+that\b/gi, 'não thất'],
  [/\bđốt\s+sống\s+that\b/gi, 'đốt sống thắt'],
  [/\bđồ\s+vào\b/gi, 'đổ vào'],
  [/\btiều\s+não\b/gi, 'tiểu não'],
  [/\bthùy\s+châm\b/gi, 'thùy chẩm'],
  [/\btủy\s+sông\b/gi, 'tủy sống'],
  [/\bdân\s+máu\b/gi, 'dẫn máu'],
  [/\bcâp\s+máu\b/gi, 'cấp máu'],
  [/\bnhiêu\s+vùng\b/gi, 'nhiều vùng'],
  [/\b(?:sun|sụn)\s+chêm\b/gi, 'sụn chêm'],
  [/\bhat\s+sụn\b/gi, 'hạt sụn'],
  [/\bthầy\s+qua\b/gi, 'thấy qua'],
  [/\bnếp\s+gap\b/gi, 'nếp gấp'],
  [/\bdoc\s+theo\b/gi, 'dọc theo'],
  [/\bxuất\s+phat\b/gi, 'xuất phát'],
  [/\bho\s+hap\b/gi, 'hô hấp'],
  [/\btong\s+ra\b/gi, 'tống ra'],
  [/\bcan\s+cơ\b/gi, 'cân cơ'],
  [/\bdng\s+phóng\b/gi, 'ống phóng'],
  [/\bông\s+(cơ|mật|dẫn)\b/gi, 'ống $1'],
  [/\bkhúc\s+xa\b/gi, 'khúc xạ'],
  [/\bđám\s+rôi\b/gi, 'đám rối'],
  [/\btuân\s+hoàn\b/gi, 'tuần hoàn'],
  [/\bhệ\s+thông\b/gi, 'hệ thống'],
  [/\bđây\s+máu\b/gi, 'đẩy máu'],
  [/\bthang\s+xuông\b/gi, 'thẳng xuống'],
  [/\bxuông\s+(dưới|qua|tới)\b/gi, 'xuống $1'],
  [/\bbăng\s+(cách|túi|vách|lan|myelin)\b/gi, 'bằng $1'],
  [/\bsung\s+trên\b/gi, 'sừng trên'],
  [/\b(?:phần\s+)?đầu\s+tuy\b/gi, m => m.replace(/tuy$/i, 'tụy')],
  [/\blông\s+ngực\b/gi, 'lồng ngực'],
  [/\bnứa\s+hình\s+nón\b/gi, 'nửa hình nón'],
  [/\b(tiếp|vai\s+trò|phẫu\s+thuật)\s+nồi\b/gi, '$1 nối'],
  [/\blỗ\s+tịt\s+của\s+lười\b/gi, 'lỗ tịt của lưỡi'],
  [/\bmôm\s+hạ\b/gi, 'mỏm hạ'],
  [/\bhạ\s+nào\b/gi, 'hạ não'],
  [/\bsô\s+dạng\b/gi, 'số dạng'],
  [/\btạng\s+cd\b/gi, 'tạng cổ'],
  [/\bở\s+cồ\b/gi, 'ở cổ'],
  [/\bđoạn\s+ngăn\b/gi, 'đoạn ngắn'],
  [/\bbên\s+phai\b/gi, 'bên phải'],
  [/\bphần\s+ba\s+trài\b/gi, 'phần ba trái'],
  [/\bkhoang\s+2,5\b/gi, 'khoảng 2,5'],
  [/\bnén\s+dày\b/gi, 'nền dày'],
  [/\bthi[êế]t\s+y[êế]u\b/gi, 'thiết yếu'],
  [/\bđời\s+sông\b/gi, 'đời sống'],
  [/\brât\s+nhi[êề]u\b/gi, 'rất nhiều'],
  [/\bcân\s+thi[ệế]t\b/gi, 'cần thiết'],
  [/\bôn\s+định\b/gi, 'ổn định'],
  [/\bnước\s+tiêu\b/gi, 'nước tiểu'],
  [/\bbề\s+thận\b/gi, 'bể thận'],
  [/\bsợi\s+trun\b/gi, 'sợi chun'],
  [/\bbằng\s+lan\s+sóng\b/gi, 'bằng làn sóng'],
  [/(\p{L}+)\.(\p{Ll}{2,})/gu, '$1 $2'],
];

function toUnicodeWordBoundary(re) {
  const src = re.source
    .replace(/^\\b/, '(?<!\\p{L})')
    .replace(/\\b$/, '(?!\\p{L})')
    .replace(/(?<=[(|^])\\b/g, '(?<!\\p{L})')
    .replace(/\\b(?=[)|$])/g, '(?!\\p{L})');
  const flags = re.flags.includes('u') ? re.flags : `${re.flags}u`;
  return new RegExp(src, flags);
}

const UNICODE_OCR_VI_REPLACEMENTS = OCR_VI_REPLACEMENTS.map(([re, rep]) => [
  toUnicodeWordBoundary(re),
  rep,
]);

const PAREN_ASCII_SPAN_RE = /\([A-Za-z0-9\s\-–,.;:/'&%+]+\)/g;

function applyCasePreserving(text, re, rep) {
  if (typeof rep === 'function') return text.replace(re, rep);
  return text.replace(re, (...args) => {
    const match = args[0];
    const groups = args.slice(1, -2);
    let out = rep.replace(/\$(\d)/g, (_, idx) => groups[Number(idx) - 1] ?? '');
    const hasLower = /\p{Ll}/u.test(match);
    const hasUpper = /\p{Lu}/u.test(match);
    if (hasUpper && !hasLower && (match.match(/\p{Lu}/gu) || []).length >= 2) {
      return out.toLocaleUpperCase('vi-VN');
    }
    if (/^\p{Lu}/u.test(match) && /^\p{Ll}/u.test(out)) {
      out = out.charAt(0).toLocaleUpperCase('vi-VN') + out.slice(1);
    }
    return out;
  });
}

function cleanOcrText(raw) {
  if (!raw) return '';
  let text = String(raw)
    .replace(/\uFFFD/g, '')
    .replace(/\u2044/g, '/')
    .replace(/[|¦•■□▪●◆◇►◄~_^`#]+/g, ' ')
    .replace(/GMHS\.vn[^\n]*/gi, ' ')
    .replace(/Thư\s*Viện\s*Ebook\s*Y\s*Khoa/gi, ' ')
    .replace(/\(\s*(?:Các\s*)?H\.\s*[\d,;.\s vàvài]+[^)]*\)/gi, ' ')
    .replace(/\(\s*xem\s+bài[^)]*\)/gi, ' ')
    .replace(/\[\d+(?:\s*,\s*\d+)*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Protect ASCII parenthetical English/Latin spans from Vietnamese OCR replacements
  const maskedSpans = [];
  text = text.replace(PAREN_ASCII_SPAN_RE, m => {
    const token = `\uE000${maskedSpans.length}\uE001`;
    maskedSpans.push(m);
    return token;
  });

  for (const [re, rep] of UNICODE_OCR_VI_REPLACEMENTS) {
    text = applyCasePreserving(text, re, rep);
  }

  text = text.replace(/\uE000(\d+)\uE001/g, (_, idx) => maskedSpans[Number(idx)] ?? '');

  return text
    .replace(/\s+([,.;:)!?])/g, '$1')
    .replace(/([(])\s+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTextbookBoilerplate(text) {
  let out = String(text || '')
    .replace(/^Chương\s+\d+\s+[^.]{0,80}?\s+Bài\s+\d+\s+[^().]{2,60}(?:\([^)]*\))?\s*/i, '')
    .replace(/^Bài\s+\d+\s+[\p{Lu}\s\-–,]{2,60}(?:\([^)]*\))?\s*/iu, '')
    .replace(/^(?:VỊ TRÍ,?\s*KÍCH THƯỚC,?\s*HÌNH THỂ NGOÀI VÀ LIÊN QUAN|VỊ TRÍ VÀ PHÂN CHIA|HÌNH THỂ NGOÀI|NGUYÊN ỦY,?\s*ĐƯỜNG ĐI,?\s*TẬN CÙNG(?:\s+VÀ\s+LIÊN QUAN)?|PHÂN NHÁNH(?:\s+VÀ\s+TIẾP NỐI)?|LIÊN QUAN)\s*[:.]?\s*/i, '')
    .replace(/^(?:Đường\s+đi(?:,\s*phân\s+đoạn)?(?:\s+và\s+(?:liên\s+quan|tận\s+cùng))?|Liên\s+quan(?:\s+đoạn\s+\p{L}+)?|Nhánh\s+bên(?:\s+và\s+tiếp\s+nối)?|Nguyên\s+ủy,?\s*đường\s+đi(?:\s+và\s+tận\s+cùng)?)\s+(?=\p{Lu})/iu, '')
    .replace(/^\p{Ll}{2,}(?:,\s*[\p{Ll}\s]{2,20}){1,3}\s+(?=\p{Lu})/u, '')
    .trim();

  // Remove duplicated consecutive leading heading/title (e.g. "Thân xương Thân xương có...")
  out = out.replace(
    /^(\p{Lu}[\p{L}\-–]{1,23}(?:\s+[\p{L}\-–]{1,15}){0,3})\s+\1(?=\s|[,.;:]|$)/iu,
    '$1',
  );
  return out.trim();
}

function normalizeHeadingTitle(rawHeading) {
  const cleaned = cleanOcrText(rawHeading)
    .replace(/^\d+(?:\.\d+)*\.\s*/, '')
    .replace(/\(\s*(?:Các\s*)?H\.\s*[^)]*\)/gi, '')
    .replace(/\(\s*Bảng\s*\d+[^)]*\)/gi, '')
    .trim();
  if (!cleaned) return '';

  // Normalize ALL-CAPS or malformed mixed-caps Vietnamese part while preserving parenthetical EN
  const parenPart = cleaned.match(/\([^()]+\)\s*$/)?.[0] ?? '';
  let viPart = (parenPart ? cleaned.slice(0, cleaned.length - parenPart.length) : cleaned).trim();

  const upperCount = (viPart.match(/\p{Lu}/gu) || []).length;
  const letterCount = (viPart.match(/\p{L}/gu) || []).length || 1;
  const hasMalformedMixedCaps = /(?:^|[^\p{L}])\p{Lu}{2,}\p{Ll}+(?=[^\p{L}]|$)/u.test(viPart);
  if (upperCount / letterCount > 0.55 || hasMalformedMixedCaps) {
    const romanRe = /^(?:I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)$/;
    const words = viPart.split(/\s+/).map((w, idx) => {
      if (romanRe.test(w)) return w;
      const low = w.toLocaleLowerCase('vi-VN');
      return idx === 0 ? low.charAt(0).toLocaleUpperCase('vi-VN') + low.slice(1) : low;
    });
    viPart = words.join(' ');
  } else {
    viPart = viPart.charAt(0).toLocaleUpperCase('vi-VN') + viPart.slice(1);
  }

  const normalizedParen = parenPart
    ? ` (${parenPart.slice(1, -1).trim().toLowerCase()})`
    : '';
  return `${viPart}${normalizedParen}`.trim();
}

function clampSummary(raw, maxLen = 210) {
  const clean = cleanOcrText(raw).replace(/^[:;,\-.\s]+/, '').trim();
  if (!clean) return '';
  if (clean.length <= maxLen) return clean;
  // Prefer ending at sentence/clause boundary inside [90, maxLen]
  const slice = clean.slice(0, maxLen);
  const punctIdx = Math.max(
    slice.lastIndexOf('. '),
    slice.lastIndexOf('; '),
    slice.lastIndexOf(', '),
  );
  if (punctIdx >= 80) {
    return `${slice.slice(0, punctIdx).trim()}.`;
  }
  const spaceIdx = slice.lastIndexOf(' ');
  const cut = spaceIdx > 40 ? slice.slice(0, spaceIdx) : slice.slice(0, maxLen - 1);
  return `${cut.replace(/[,;:\s]+$/, '')}…`;
}

function normalizeMatchKey(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripLateralityEn(name) {
  return normalizeMatchKey(name)
    .replace(/\b(left|right|bilateral)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripLateralityVi(name) {
  return normalizeMatchKey(name)
    .replace(/\b(trai|phai|ben trai|ben phai|hai ben)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeConceptCandidates(enName, viName) {
  const keys = new Set();
  const add = s => {
    const k = normalizeMatchKey(s);
    if (k && k.length >= 3) keys.add(k);
  };
  add(enName);
  add(stripLateralityEn(enName));
  if (viName) {
    for (const part of viName.split(/;|,/)) {
      add(part);
      add(stripLateralityVi(part));
    }
  }
  // Common singular/plural & TA2 synonyms
  const enLower = enName.toLowerCase();
  if (/\bmusculus\b|\bmuscle\b/.test(enLower)) {
    add(enLower.replace(/\bmuscle\b/g, ''));
    add(stripLateralityEn(enLower).replace(/\bmuscle\b/g, ''));
  }
  if (/^bony\s+/.test(enLower)) add(enLower.replace(/^bony\s+/, ''));
  if (/\b(clavicle|scapula|humerus|radius|ulna|femur|tibia|fibula|patella|sternum|sacrum|coccyx|mandible|maxilla|cranium|pelvis|hip bone|rib)\b/.test(enLower)) {
    add(stripLateralityEn(enLower));
  }
  // Specific common synonyms & group mappings between BodyParts3D/FMA and HMU 2025
  const SYNONYMS = {
    'pelvic girdle': ['xuong chau', 'hip bone'],
    'hip bone': ['xuong chau'],
    'innominate bone': ['xuong chau'],
    'breastbone': ['xuong uc', 'sternum'],
    'manubrium': ['xuong uc', 'can uc'],
    'body of sternum': ['xuong uc', 'than uc'],
    'xiphoid process': ['xuong uc', 'mom mui kiem'],
    'collarbone': ['xuong don', 'clavicle'],
    'shoulder blade': ['xuong vai', 'scapula'],
    'kneecap': ['xuong banh che', 'patella'],
    'shinbone': ['xuong chay', 'tibia'],
    'jawbone': ['xuong ham duoi', 'mandible'],
    'rib': ['xuong suon', 'cac xuong suon'],
    'true rib': ['xuong suon'],
    'false rib': ['xuong suon'],
    'floating rib': ['xuong suon'],
    'typical rib': ['xuong suon'],
    'atypical rib': ['xuong suon'],
    'costal cartilage': ['xuong suon', 'sun suon'],
    'cervical vertebra': ['dot song co', 'cac dot song co'],
    'thoracic vertebra': ['dot song nguc', 'cac dot song nguc'],
    'lumbar vertebra': ['dot song that lung', 'cac dot song that lung'],
    'atlas': ['dot doi', 'dot song co'],
    'axis': ['dot truc', 'dot song co'],
    'brain': ['dai nao', 'cerebrum', 'nao'],
    'heart': ['tim'],
    'kidney': ['than'],
    'liver': ['gan'],
    'stomach': ['da day'],
    'pancreas': ['tuy'],
    'spleen': ['lach', 'ty'],
    'lung': ['phoi'],
    'trachea': ['khi quan'],
    'larynx': ['thanh quan'],
    'pharynx': ['hau'],
    'esophagus': ['thuc quan'],
    'duodenum': ['ta trang'],
    'jejunum': ['hong trang'],
    'ileum': ['hoi trang'],
    'cecum': ['manh trang'],
    'appendix': ['ruot thua'],
    'colon': ['ket trang', 'ruot gia'],
    'rectum': ['truc trang'],
    'gallbladder': ['tui mat'],
    'urinary bladder': ['bang quang'],
    'urethra': ['nieu dao'],
    'ureter': ['nieu quan'],
    'testis': ['tinh hoan'],
    'epididymis': ['mao tinh'],
    'prostate': ['tuyen tien liet'],
    'deferent duct': ['ong dan tinh', 'ductus deferens'],
    'thyroid gland': ['tuyen giap'],
    'adrenal gland': ['tuyen thuong than', 'suprarenal'],
    'pituitary gland': ['tuyen yen'],
    'thymus': ['tuyen uc'],
    'spinal cord': ['tuy song'],
    'brainstem': ['than nao'],
    'cerebellum': ['tieu nao'],
    'diencephalon': ['gian nao'],
    'cerebrum': ['dai nao'],
    'tongue': ['luoi'],
    'diaphragm': ['co hoanh'],
    'pectoralis major': ['co nguc lon'],
    'pectoralis minor': ['co nguc be', 'co nguc nho'],
    'serratus anterior': ['co rang truoc'],
    'latissimus dorsi': ['co lung rong'],
    'trapezius': ['co thang'],
    'deltoid': ['co delta'],
    'biceps brachii': ['co nhi dau canh tay'],
    'triceps brachii': ['co tam dau canh tay'],
    'brachialis': ['co canh tay'],
    'coracobrachialis': ['co qua canh tay'],
    'brachioradialis': ['co canh tay quay'],
    'rectus abdominis': ['co thang bung'],
    'external oblique': ['co cheo bung ngoai'],
    'internal oblique': ['co cheo bung trong'],
    'transversus abdominis': ['co ngang bung'],
    'gluteus maximus': ['co mong lon'],
    'gluteus medius': ['co mong nho', 'co mong nhe'],
    'gluteus minimus': ['co mong be'],
    'piriformis': ['co hinh le'],
    'sartorius': ['co may'],
    'rectus femoris': ['co thang dui'],
    'vastus lateralis': ['co rong ngoai'],
    'vastus medialis': ['co rong trong'],
    'vastus intermedius': ['co rong giua'],
    'quadriceps femoris': ['co tu dau dui'],
    'biceps femoris': ['co nhi dau dui'],
    'semitendinosus': ['co ban gan'],
    'semimembranosus': ['co ban mang'],
    'gracilis': ['co thon'],
    'pectineus': ['co luoc'],
    'adductor longus': ['co khep dai'],
    'adductor brevis': ['co khep ngan'],
    'adductor magnus': ['co khep lon'],
    'gastrocnemius': ['co bung chan'],
    'soleus': ['co dep'],
    'tibialis anterior': ['co chay truoc'],
    'tibialis posterior': ['co chay sau'],
    'sternocleidomastoid': ['co uc don chum'],
    'masseter': ['co can'],
    'temporalis': ['co thai duong'],
    'iliopsoas': ['co that lung chau'],
    'psoas major': ['co that lung lon'],
    'iliacus': ['co chau'],
    'arch of aorta': ['cung dong mach chu'],
    'ascending aorta': ['dong mach chu len'],
    'thoracic aorta': ['dong mach chu nguc'],
    'abdominal aorta': ['dong mach chu bung'],
    'descending aorta': ['dong mach chu xuong'],
    'superior vena cava': ['tinh mach chu tren'],
    'inferior vena cava': ['tinh mach chu duoi'],
    'brachial plexus': ['dam roi canh tay'],
    'sciatic nerve': ['than kinh ngoi'],
    'femoral nerve': ['than kinh dui'],
    'median nerve': ['than kinh giua'],
    'ulnar nerve': ['than kinh tru'],
    'radial nerve': ['than kinh quay'],
    'vagus nerve': ['than kinh lang thang'],
    'optic nerve': ['than kinh thi giac'],
    'facial nerve': ['than kinh mat'],
    'trigeminal nerve': ['than kinh sinh ba'],
  };
  const stripped = stripLateralityEn(enName);
  if (SYNONYMS[stripped]) {
    for (const s of SYNONYMS[stripped]) add(s);
  }
  // Pattern-based group mappings for numbered bones/ribs/vertebrae/phalanges/metacarpals/metatarsals/intercostals
  if (/\brib\b|\bcostal cartilage\b/.test(stripped)) add('xuong suon');
  if (/\bvertebra\b/.test(stripped)) {
    if (/cervical|\bc\d/.test(stripped)) add('dot song co');
    else if (/thoracic|\bt\d/.test(stripped)) add('dot song nguc');
    else if (/lumbar|\bl\d/.test(stripped)) add('dot song that lung');
    add('cot song');
  }
  if (/\bphalanx\b/.test(stripped)) {
    if (/\b(foot|toe|great toe)\b/.test(stripped)) {
      add('cac xuong dot ngon chan');
    } else if (/\b(hand|thumb|finger)\b/.test(stripped)) {
      add('cac xuong dot ngon tay');
    }
  }
  if (/\bmetacarpal\b/.test(stripped)) {
    add('cac xuong dot ban tay');
  }
  if (/\bmetatarsal\b/.test(stripped)) {
    add('cac xuong dot ban chan');
  }
  if (/\bintercostal muscle\b/.test(stripped)) {
    add('co gian suon');
    add('cac co nguc');
  }
  if (/\bgastrocnemius\b/.test(stripped)) add('co bung chan');
  if (/\bhead of .*biceps brachii\b/.test(stripped)) add('co nhi dau canh tay');
  if (/\bhead of .*triceps brachii\b/.test(stripped)) add('co tam dau canh tay');
  if (/\bhead of .*biceps femoris\b/.test(stripped)) add('co nhi dau dui');
  if (/\bpart of .*deltoid\b/.test(stripped)) add('co delta');
  if (/\bpart of .*trapezius\b/.test(stripped)) add('co thang');
  if (/\bpart of .*pectoralis major\b/.test(stripped)) add('co nguc lon');
  return [...keys];
}

// ---------- Read OCR Cache (TSV + Hybrid JSON) ----------

function readTsvWords(tsvPath) {
  if (!existsSync(tsvPath)) return [];
  const raw = readFileSync(tsvPath, 'utf8').split(/\r?\n/);
  const words = [];
  for (let i = 1; i < raw.length; i++) {
    const cols = raw[i].split('\t');
    if (cols.length < 12) continue;
    const text = cols[11].trim();
    if (!text) continue;
    words.push({
      block: Number(cols[2]),
      par: Number(cols[3]),
      line: Number(cols[4]),
      left: Number(cols[6]),
      top: Number(cols[7]),
      width: Number(cols[8]),
      height: Number(cols[9]),
      text,
    });
  }
  return words;
}

function tsvWordsToLines(words) {
  const byKey = new Map();
  for (const w of words) {
    const key = `${w.block}:${w.par}:${w.line}`;
    if (!byKey.has(key)) {
      byKey.set(key, {block: w.block, par: w.par, top: w.top, left: w.left, words: []});
    }
    byKey.get(key).words.push(w);
  }
  return [...byKey.values()]
    .map(line => ({
      block: line.block,
      par: line.par,
      top: line.top,
      left: line.left,
      text: line.words.map(w => w.text).join(' '),
    }))
    .sort((a, b) => a.top - b.top || a.left - b.left);
}

function joinLinesPreservingParagraphs(lines) {
  if (!lines.length) return '';
  let out = lines[0].text.trim();
  for (let i = 1; i < lines.length; i++) {
    const prev = lines[i - 1];
    const cur = lines[i];
    const prevTrim = prev.text.trim();
    const curTrim = cur.text.trim();
    if (!curTrim) continue;
    const isParaBreak =
      /^Hình\s+\d+\./i.test(prevTrim) ||
      ((prev.block !== cur.block || prev.par !== cur.par) &&
        !/[-,;:–]$/.test(prevTrim) &&
        /^\p{Lu}/u.test(curTrim));
    out += (isParaBreak ? '\n' : ' ') + curTrim;
  }
  return out;
}

function splitCleanSentences(text) {
  return String(text || '')
    .split(/\n+/)
    .flatMap(para => cleanOcrText(para).split(/(?<=[.!?])\s+/))
    .map(s => s.trim())
    .filter(s => s.length >= 25);
}

function isCleanHeadingText(text) {
  if (!text) return false;
  const t = text.trim();
  if (t.length < 4 || t.length > 130) return false;
  if (/^\d{5,}/.test(t)) return false;
  if (/^0\d\s+[a-z]/i.test(t)) return false;
  return /^\d+(?:\.\d+)*\.\s+[A-ZĐÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸa-z]/.test(
    t,
  );
}

function extractHeadingNames(headingText) {
  const normalized = normalizeHeadingTitle(headingText);
  const parenMatches = [...normalized.matchAll(/\(([^()]{2,80})\)/g)].map(m => m[1].trim());
  const viTitle = normalized.replace(/\([^()]*\)/g, '').replace(/\s+/g, ' ').trim();
  const enTitle = parenMatches.find(p => /[a-z]{3,}/i.test(p) && !/^H\.|^Bảng|^xem/i.test(p)) ?? '';
  return {viTitle, enTitle, raw: normalized};
}

function patchTextWithVietOcr(rawText, rawHits) {
  let out = rawText;
  for (const hit of rawHits || []) {
    const viet = (hit.vietocr_left || '').trim();
    const tsv = (hit.tsv_left || '').trim();
    if (!viet || !tsv || viet.length < 3) continue;
    // tsv_left contains surrounding context; replace the last N words matching vietocr_left word count
    const vietWordCount = viet.split(/\s+/).length;
    const tsvWords = tsv.split(/\s+/).filter(Boolean);
    if (tsvWords.length < vietWordCount) continue;
    const tsvTail = tsvWords.slice(-vietWordCount).join(' ');
    if (tsvTail.length >= 4 && tsvTail !== viet && out.includes(tsvTail)) {
      out = out.replace(tsvTail, viet);
    }
  }
  return out;
}

function loadAllOcrPages() {
  const hybridFiles = readdirSync(OCR_CACHE_DIR)
    .filter(f => f.endsWith('.hybrid.json'))
    .sort();
  const pages = [];
  for (const file of hybridFiles) {
    const hybrid = JSON.parse(readFileSync(join(OCR_CACHE_DIR, file), 'utf8'));
    const tsvPath = join(OCR_CACHE_DIR, file.replace(/\.hybrid\.json$/, '.tsv'));
    const words = readTsvWords(tsvPath);
    const lines = tsvWordsToLines(words);
    const cleanHeadings = (hybrid.headings ?? [])
      .map(h => ({...h, text: cleanOcrText(h.text)}))
      .filter(h => isCleanHeadingText(h.text));
    const joinedRaw = joinLinesPreservingParagraphs(lines);
    const vietPatched = patchTextWithVietOcr(joinedRaw, hybrid.raw_hits);
    const patchedLines = lines.map(l => ({
      ...l,
      text: patchTextWithVietOcr(l.text, hybrid.raw_hits),
    }));
    pages.push({
      pdfPage: hybrid.pdf_page,
      printedPage: hybrid.printed_page ?? hybrid.pdf_page,
      chapter: hybrid.chapter ?? '',
      headings: cleanHeadings,
      rawHits: hybrid.raw_hits ?? [],
      words,
      lines: patchedLines,
      fullText: cleanOcrText(vietPatched),
      fullTextWithParas: vietPatched,
    });
  }
  return pages;
}

// ---------- Chapter / System Compatibility ----------

function chapterPrefix(chapter) {
  const m = String(chapter || '').match(/^Chương\s+(\d+)/i);
  return m ? Number(m[1]) : 0;
}

function isSectionCompatibleWithSystem(sec, system) {
  const chNum = chapterPrefix(sec.chapter);
  const lowChap = String(sec.chapter || '').toLowerCase();
  const lowHead = `${sec.viTitle || ''} ${sec.enTitle || ''}`.toLowerCase();
  switch (system) {
    case 'skeletal':
      return chNum === 2 || /xương|sọ|cột sống|hàm|thanh quản|tai/.test(lowChap);
    case 'connective':
      return chNum === 2 || chNum === 3 || chNum === 10 || /khớp|mạc|bụng và phúc mạc/.test(lowChap);
    case 'muscular':
      return chNum === 3 || /hệ cơ|thanh quản|hầu|miệng|mắt/.test(lowChap);
    case 'cardiac':
      return chNum === 4;
    case 'arterial':
      return (
        chNum === 4 ||
        ((chNum === 7 || chNum === 8 || chNum === 9 || chNum === 10) &&
          /động mạch|artery|arterial|vòng nối|mạch máu/.test(lowHead))
      );
    case 'venous':
      return (
        chNum === 4 ||
        ((chNum === 7 || chNum === 8 || chNum === 9 || chNum === 10) &&
          /tĩnh mạch|vein|venous|xoang tĩnh mạch|mạch máu/.test(lowHead))
      );
    case 'lymphatic':
      return (chNum === 4 && /bạch huyết|đại cương/.test(lowChap)) || chNum === 6 || chNum === 9 || chNum === 10;
    case 'nervous':
      return chNum === 5;
    case 'sensory':
      return (chNum === 5 && /tai|mắt/.test(lowChap)) || chNum === 1 || chNum === 9 || chNum === 10;
    case 'endocrine':
      return chNum === 6 || /tụy/.test(lowChap);
    case 'urinary':
      return chNum === 7;
    case 'reproductive':
      return chNum === 8;
    case 'respiratory':
      return chNum === 9;
    case 'digestive':
      return chNum === 10 || /hầu/.test(lowChap);
    case 'integumentary':
      return chNum === 1 || /miệng/.test(lowChap);
    default:
      return true;
  }
}

// ---------- Muscle Table Parser (Chapter 3: p.126..201) ----------

function groupWordsIntoVisualRows(words) {
  const sorted = [...words].sort((a, b) => a.top - b.top || a.left - b.left);
  const rows = [];
  for (const w of sorted) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(w.top - last.top) < 28) {
      last.words.push(w);
    } else {
      rows.push({top: w.top, words: [w]});
    }
  }
  for (const r of rows) r.words.sort((a, b) => a.left - b.left);
  return rows;
}

function parseMuscleTables(pages) {
  const muscleRecords = [];
  let activeCols = null;
  let activeTableTitle = '';
  let activeChapter = '';

  const pMap = new Map(pages.map(p => [p.pdfPage, p]));
  for (let pNum = 126; pNum <= 201; pNum++) {
    const page = pMap.get(pNum);
    if (!page) continue;
    const rows = groupWordsIntoVisualRows(page.words);

    // If continuing a table from previous page, verify this page actually has table rows (words in col2 & col3) before a Figure/Heading
    if (activeCols) {
      const hasHeaderOnPage = rows.some(r => {
        const c1 = r.words.find(w => /^co$/i.test(normalizeMatchKey(w.text)) && w.left <= 520);
        const c2 = r.words.find(w => /^nguyen$/i.test(normalizeMatchKey(w.text)) && w.left >= 550);
        return Boolean(c1 && c2);
      });
      if (!hasHeaderOnPage) {
        let multiColRows = 0;
        for (const r of rows) {
          if (r.top > 1800) break;
          const inC2 = r.words.some(w => w.left >= activeCols.x2 && w.left < activeCols.x3);
          const inC3 = r.words.some(w => w.left >= activeCols.x3 && w.left < activeCols.x4);
          if (inC2 && inC3) multiColRows++;
        }
        if (multiColRows < 2) activeCols = null;
      }
    }

    let currentRecord = null;
    const flushRecord = () => {
      if (!currentRecord) return;
      const nameRaw = cleanOcrText(currentRecord.col1.join(' '));
      const origRaw = cleanOcrText(currentRecord.col2.join(' '));
      const insRaw = cleanOcrText(currentRecord.col3.join(' '));
      const innRaw = cleanOcrText((currentRecord.colInnerv ?? []).join(' '));
      const actRaw = cleanOcrText(currentRecord.col4.join(' '));
      if (nameRaw && (origRaw || insRaw || actRaw)) {
        const parenEn = nameRaw.match(/\(([a-z][a-z\s\-]{2,55})\)/i)?.[1]?.trim() ?? '';
        const nameVi = nameRaw
          .replace(/\([^)]*\)/g, '')
          .replace(/\s+(?:Gồm|Có hai|Có ba)\b[\s\S]*/i, '')
          .trim();
        if (nameVi.length >= 3 && /^(?:Cơ|Phần|Nhóm|Bó)/i.test(nameVi)) {
          muscleRecords.push({
            nameVi,
            nameEn: parenEn,
            origin: clampSummary(origRaw, 210),
            insertion: clampSummary(insRaw, 210),
            ...(innRaw ? {innervation: clampSummary(innRaw, 210)} : {}),
            action: clampSummary(actRaw, 210),
            sourcePage: page.printedPage,
            chapter: activeChapter || page.chapter,
            tableTitle: activeTableTitle,
          });
        }
      }
      currentRecord = null;
    };

    for (const r of rows) {
      const rowText = r.words.map(w => w.text).join(' ');
      if (/^\d{2,3}$/.test(rowText.trim()) && r.top > 2650) continue;
      if (/GMHS\.vn|Thư Viện Ebook/i.test(rowText)) continue;

      if (/^B[ảaá]ng\s+\d+\./i.test(rowText)) {
        flushRecord();
        activeTableTitle = cleanOcrText(rowText);
        activeChapter = page.chapter;
        activeCols = null;
        continue;
      }

      // Detect header row: Cơ | Nguyên ủy | Bám tận | (optional Thần kinh chi phối) | Động tác / Tác dụng
      const hasCol1 = r.words.find(w => /^co$/i.test(normalizeMatchKey(w.text)) && w.left <= 520);
      const hasCol2 = r.words.find(
        w => /^nguyen$/i.test(normalizeMatchKey(w.text)) && w.left >= 550,
      );
      const hasCol3 = r.words.find(
        w => /^bam$/i.test(normalizeMatchKey(w.text)) && w.left >= 880,
      );
      const hasCol4 = r.words.find(
        w => /^(dong|pong|tac)$/i.test(normalizeMatchKey(w.text)) && w.left >= 1500,
      );
      if (hasCol1 && hasCol2 && hasCol3 && hasCol4 && r.words.length <= 14) {
        flushRecord();
        const x2 = Math.max(460, hasCol2.left - 185);
        const x3 = Math.max(x2 + 180, hasCol3.left - 185);
        const hasInnerv = r.words.find(
          w => /^than$/i.test(normalizeMatchKey(w.text)) && w.left > hasCol3.left && w.left < hasCol4.left,
        );
        const xInnerv = hasInnerv ? Math.max(x3 + 150, hasInnerv.left - 60) : null;
        const x4 = Math.max((xInnerv ?? x3) + 150, hasCol4.left - 125);
        activeCols = {x2, x3, xInnerv, x4};
        continue;
      }

      // Detect genuine end of table (numbered heading, figure caption, or continuous indented prose paragraph)
      const hasPipe = r.words.some(w => w.text === '|');
      let maxWordGap = 0;
      for (let i = 1; i < r.words.length; i++) {
        const g = r.words[i].left - r.words[i - 1].left;
        if (g > maxWordGap) maxWordGap = g;
      }
      const isProseStart =
        activeCols &&
        !hasPipe &&
        r.words.length >= 10 &&
        r.words[0].left >= 270 &&
        r.words[0].left <= 420 &&
        maxWordGap < 260 &&
        !/^(?:Cơ|Co|Các cơ|Mô|Đầu|Phần|Bó)\b/i.test(cleanOcrText(rowText));

      if (isCleanHeadingText(rowText) || /^Hình\s+\d+\./i.test(rowText) || isProseStart) {
        flushRecord();
        activeCols = null;
        continue;
      }

      if (!activeCols) continue;

      const c1 = [];
      const c2 = [];
      const c3 = [];
      const cInnerv = [];
      const c4 = [];
      for (const w of r.words) {
        if (w.text === '|') continue;
        if (w.left < activeCols.x2) c1.push(w.text);
        else if (w.left < activeCols.x3) c2.push(w.text);
        else if (activeCols.xInnerv && w.left < activeCols.xInnerv) c3.push(w.text);
        else if (!activeCols.xInnerv && w.left < activeCols.x4) c3.push(w.text);
        else if (activeCols.xInnerv && w.left < activeCols.x4) cInnerv.push(w.text);
        else c4.push(w.text);
      }

      const c1Clean = cleanOcrText(c1.join(' ')).replace(/^[.,\-•:;*]+\s*/, '').trim();
      const startsNewMuscle =
        /^Cơ\s+[a-zđàáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹ]/i.test(
          c1Clean,
        ) &&
        c1Clean.split(/\s+/).length >= 2 &&
        !/^Cơ\s+này\b|^Cơ\s+trên\b|^Cơ\s+dưới\b/i.test(c1Clean);

      if (startsNewMuscle) {
        flushRecord();
        currentRecord = {col1: c1, col2: c2, col3: c3, colInnerv: cInnerv, col4: c4};
      } else if (currentRecord) {
        if (c1.length) currentRecord.col1.push(...c1);
        if (c2.length) currentRecord.col2.push(...c2);
        if (c3.length) currentRecord.col3.push(...c3);
        if (cInnerv.length) currentRecord.colInnerv.push(...cInnerv);
        if (c4.length) currentRecord.col4.push(...c4);
      }
    }
    flushRecord();
  }

  return muscleRecords;
}

// Parse regional muscle innervation & blood supply statements from Chapter 3 prose
function parseChapter3InnervationCues(pages) {
  const cues = [];
  const pMap = new Map(pages.map(p => [p.pdfPage, p]));
  for (let pNum = 126; pNum <= 201; pNum++) {
    const page = pMap.get(pNum);
    if (!page) continue;
    const sentences = page.fullText.split(/(?<=[.;])\s+/);
    for (const s of sentences) {
      if (/(?:chi phối|vận động|thần kinh|cấp máu|động mạch)/i.test(s) && s.length >= 24) {
        cues.push({
          page: page.printedPage,
          chapter: page.chapter,
          text: s,
          norm: normalizeMatchKey(s),
        });
      }
    }
  }
  return cues;
}

// ---------- Build Sections from All Chapters ----------

function buildTextbookSections(pages, glossaryEntries) {
  const sections = [];
  let activeChapter = '';
  let activeMajor = null;
  let activeSub = null;

  const pageToActiveSection = new Map();

  const startSection = (chapter, headingText, page) => {
    const {viTitle, enTitle, raw} = extractHeadingNames(headingText);
    const ambiguousEn = /^(phalanges|metacarpals|metatarsals|sesamoid bones)$/i.test(enTitle.trim());
    const sec = {
      chapter,
      sectionHeading: raw,
      viTitle,
      enTitle: ambiguousEn ? '' : enTitle,
      keys: normalizeConceptCandidates(ambiguousEn ? '' : enTitle, viTitle),
      pages: new Set([page.printedPage]),
      pdfPages: new Set([page.pdfPage]),
      sentences: [],
      glossaryItems: [],
    };
    sections.push(sec);
    return sec;
  };

  for (const page of pages) {
    if (page.chapter !== activeChapter) {
      activeChapter = page.chapter;
      // Also create a chapter/lesson-level section from "Bài X: <Title>"
      const lessonMatch = activeChapter.match(/Bài\s+\d+\s*:\s*([^/]+)$/i);
      const chapTitle = lessonMatch ? lessonMatch[1].trim() : activeChapter.replace(/^Chương\s+\d+\s*:\s*/i, '').trim();
      if (chapTitle) {
        activeMajor = startSection(activeChapter, chapTitle, page);
        activeSub = activeMajor;
      } else {
        activeMajor = null;
        activeSub = null;
      }
    }

    if (page.headings.length === 0) {
      if (activeSub) {
        activeSub.pages.add(page.printedPage);
        activeSub.pdfPages.add(page.pdfPage);
      }
      if (activeMajor && activeMajor !== activeSub) {
        activeMajor.pages.add(page.printedPage);
        activeMajor.pdfPages.add(page.pdfPage);
      }
      if (page.fullTextWithParas) {
        const sents = splitCleanSentences(page.fullTextWithParas);
        if (activeSub) activeSub.sentences.push(...sents.map(s => ({page: page.printedPage, text: s})));
        if (activeMajor && activeMajor !== activeSub) {
          activeMajor.sentences.push(...sents.map(s => ({page: page.printedPage, text: s})));
        }
      }
      pageToActiveSection.set(page.pdfPage, activeSub ?? activeMajor);
      continue;
    }

    // Split page lines roughly across headings on the page
    const headingLineIndices = page.headings
      .map(h => ({
        heading: h,
        idx: Math.max(
          0,
          page.lines.findIndex(l =>
            normalizeMatchKey(l.text).includes(normalizeMatchKey(h.text).slice(0, 18)),
          ),
        ),
      }))
      .sort((a, b) => a.idx - b.idx);

    const firstIdx = headingLineIndices[0]?.idx ?? page.lines.length;
    if (firstIdx > 0 && activeSub) {
      const preText = joinLinesPreservingParagraphs(page.lines.slice(0, firstIdx));
      if (preText) {
        const sents = splitCleanSentences(preText);
        activeSub.sentences.push(...sents.map(s => ({page: page.printedPage, text: s})));
      }
    }

    for (let i = 0; i < headingLineIndices.length; i++) {
      const cur = headingLineIndices[i];
      const nextIdx = headingLineIndices[i + 1]?.idx ?? page.lines.length;
      const isMajor = /^\d+\.\s+/.test(cur.heading.text);
      const sec = startSection(page.chapter, cur.heading.text, page);
      if (isMajor) {
        activeMajor = sec;
      }
      activeSub = sec;

      const bodyLines = page.lines.slice(cur.idx + 1, nextIdx);
      const headingLineObj = page.lines[cur.idx];
      const headingLineRaw = headingLineObj?.text ?? '';
      const headingLineCleaned = cleanOcrText(headingLineRaw);
      if (headingLineCleaned.length > cur.heading.text.length + 12) {
        const leadText = headingLineRaw.replace(/^\d+(?:\.\d+)*\.\s*/, '').trim();
        if (leadText) {
          bodyLines.unshift({...headingLineObj, text: leadText});
        }
      }

      const sliceText = joinLinesPreservingParagraphs(bodyLines);
      if (sliceText) {
        const sents = splitCleanSentences(sliceText);
        sec.sentences.push(...sents.map(s => ({page: page.printedPage, text: s})));
        if (!isMajor && activeMajor) {
          activeMajor.pages.add(page.printedPage);
          activeMajor.sentences.push(...sents.map(s => ({page: page.printedPage, text: s})));
        }
      }
    }
    pageToActiveSection.set(page.pdfPage, activeSub ?? activeMajor);
  }

  // Also parse inline named vascular/neural/muscle paragraphs (e.g. "Động mạch ngực trên (superior thoracic artery): ...")
  const inlineSections = [];
  for (const page of pages) {
    const chNum = chapterPrefix(page.chapter);
    if (chNum !== 3 && chNum !== 4 && chNum !== 5 && chNum !== 7 && chNum !== 8 && chNum !== 9 && chNum !== 10) {
      continue;
    }
    const text = page.fullText;
    const regex =
      /((?:Động mạch|Tĩnh mạch|Thần kinh|Nhánh|Thân|Đám rối|Dây chằng|Cơ|Tuyến|Sụn|Hạch)\s+[^().:;]{2,55})\s*\(\s*([a-z][a-z\s\-]{2,55})\s*\)\s*[:.]\s*([^.]{15,320}\.)/gi;
    for (const m of text.matchAll(regex)) {
      const viTitle = cleanOcrText(m[1]);
      const enTitle = cleanOcrText(m[2]);
      const desc = cleanOcrText(m[3]);
      if (/^H\.|^xem/i.test(enTitle)) continue;
      inlineSections.push({
        chapter: page.chapter,
        sectionHeading: `${viTitle} (${enTitle})`,
        viTitle,
        enTitle,
        keys: normalizeConceptCandidates(enTitle, viTitle),
        pages: new Set([page.printedPage]),
        pdfPages: new Set([page.pdfPage]),
        sentences: [{page: page.printedPage, text: desc}],
        glossaryItems: [],
        isInline: true,
      });
    }
  }

  // Attach glossary entries to sections by normalized heading or page fallback
  const sectionByNormHeading = new Map();
  for (const s of sections) {
    const k = normalizeMatchKey(s.sectionHeading);
    if (k && !sectionByNormHeading.has(k)) sectionByNormHeading.set(k, s);
    const kVi = normalizeMatchKey(s.viTitle);
    if (kVi && !sectionByNormHeading.has(kVi)) sectionByNormHeading.set(kVi, s);
  }

  for (const g of glossaryEntries) {
    const rawHead = String(g.section_heading || '').split('>')[0].trim();
    const {viTitle} = extractHeadingNames(rawHead);
    const target =
      sectionByNormHeading.get(normalizeMatchKey(rawHead)) ??
      sectionByNormHeading.get(normalizeMatchKey(viTitle)) ??
      pageToActiveSection.get(g.pdf_page);
    if (target) {
      target.glossaryItems.push(g);
    }
  }

  return {sections: [...sections, ...inlineSections]};
}

// ---------- Structured Fact Extractors (with OCR Gibberish Gate & Deduplication) ----------

function cleanFactCandidate(rawText) {
  const stripped = stripTextbookBoilerplate(cleanOcrText(rawText));
  const clamped = clampSummary(stripped, 210);
  if (!clamped || clamped.length < 16) return '';
  if (/^\p{Ll}/u.test(clamped)) return '';
  if (clamped.split(/\s+/).length < 4) return '';
  if (findOcrGibberishIssues(clamped).length > 0) return '';
  return clamped;
}

function pickFact(sentences, testRegex, usedTexts = new Set()) {
  for (const s of sentences) {
    if (!testRegex.test(s.text)) continue;
    const vi = cleanFactCandidate(s.text);
    if (!vi || usedTexts.has(vi)) continue;
    usedTexts.add(vi);
    return {vi, sourcePage: s.page};
  }
  return undefined;
}

function extractVascularNeuralFacts(sec) {
  const sents = sec.sentences;
  if (!sents.length) return undefined;
  const used = new Set();
  const facts = {};
  const origin = pickFact(
    sents,
    /(?:nguyên\s*ủy|tách\s*ra\s*từ|bắt\s*đầu\s*từ|khởi\s*nguồn|hợp\s*thành\s*bởi|do\s+các\s+nhánh|xuất\s*phát\s*từ|nối\s*tiếp)/i,
    used,
  );
  const course = pickFact(
    sents,
    /(?:chạy\s+(?:lên|xuống|ra|vào|dọc|theo|ngang|chếch)|đi\s+(?:qua|dọc|từ|xuống|lên|vào)|uốn\s*cong|liên\s*quan)/i,
    used,
  );
  const branches = pickFact(
    sents,
    /(?:nhánh\s*bên|nhánh\s*tận|chia\s*(?:thành|ra|làm)|tách\s*ra\s*(?:\d+|hai|ba|bốn|năm|sáu|các)?\s*nhánh|phân\s*nhánh)/i,
    used,
  );
  const territory = pickFact(
    sents,
    /(?:cấp\s*máu|nuôi\s*dưỡng|chi\s*phối|vận\s*động|cảm\s*giác|dẫn\s*lưu|nhận\s*máu)/i,
    used,
  );

  if (origin) facts.originOrRoot = origin;
  if (course) facts.course = course;
  if (branches) facts.branches = branches;
  if (territory) facts.territory = territory;

  if (Object.keys(facts).length === 0) {
    const fallback = pickFact(sents, /./, used);
    if (fallback) facts.course = fallback;
  }
  return Object.keys(facts).length > 0 ? facts : undefined;
}

const SUBLANDMARK_LOCATION_BLOCKLIST =
  /^(?:Rãnh|Mỏm|Củ|Hố|Lỗ|Khuyết|Diện|Mặt khớp|Bờ|Gờ|Mào|Đường|Chỏm|Cổ|Lồi cầu|Các chỏm|Các cơ|Cơ|Động mạch|Tĩnh mạch|Thần kinh|Nhánh|Nếu|Khi|Gãy|Trật|Sự bài tiết|Thân xương)\b/i;

function extractSkeletalOrganFacts(sec) {
  const sents = sec.sentences;
  if (!sents.length) return undefined;
  const used = new Set();
  const facts = {};

  // Strict location rule: only consider the opening 4 sentences of the section
  // and exclude sub-landmark or clinical sentences.
  const openingSents = sents
    .slice(0, 5)
    .filter(s => !SUBLANDMARK_LOCATION_BLOCKLIST.test(stripTextbookBoilerplate(cleanOcrText(s.text))));
  const location = pickFact(
    openingSents,
    /(?:nằm\s+(?:ở|trong|dưới|trên|sau|trước|giữa|lệch|dọc|sau)|vị\s*trí|đối\s*chiếu|ngang\s*mức|chiếm\s+(?:phần|toàn\s+bộ)|là\s+(?:một\s+)?(?:xương|tạng|cơ\s*quan|bể\s*chứa|túi|ống|tuyến)[^.]{0,80}(?:nằm|ở|trong|dưới|trên))/i,
    used,
  );
  const morphology = pickFact(
    sents,
    /(?:hình\s+(?:tam\s*giác|trụ|lăng\s*trụ|nón|chữ|thoi|cầu|quả|vòm|dẹt|ống|móng|yên|tháp|bầu\s*dục|hạt\s*đậu)|gồm\s+(?:hai|ba|bốn|\d+)|có\s+(?:các\s+)?(?:mặt|bờ|góc|đầu|thân|thùy|buồng|ngăn)|là\s+một\s+(?:xương|cơ\s*quan|tuyến|ống|túi|cặp\s+xương))/i,
    used,
  );
  const relations = pickFact(
    sents,
    /(?:liên\s*quan|phía\s+(?:trước|sau|trên|dưới|trong|ngoài)|tiếp\s*khớp|khớp\s+với|ngăn\s*cách|đè\s*lên|nằm\s+sát)/i,
    used,
  );
  const fnSummary = pickFact(
    sents,
    /(?:chức\s*năng|vai\s*trò|có\s*tác\s*dụng|bảo\s*vệ|sản\s*xuất|tiết\s+(?:hormone|mật|dịch|men)|lọc\s+máu|hấp\s*thu|dẫn\s*khí|trao\s*đổi\s*khí|chứa\s+nước\s+tiểu|bơm\s+máu)/i,
    used,
  );

  if (location) facts.location = location;
  if (morphology) facts.morphology = morphology;
  if (relations) facts.relations = relations;
  if (fnSummary) facts.functionSummary = fnSummary;

  if (Object.keys(facts).length === 0) {
    const fallback = pickFact(sents, /./, used);
    if (fallback) facts.morphology = fallback;
  }
  return Object.keys(facts).length > 0 ? facts : undefined;
}

// ---------- Landmark Filter & Classifier for Unplaced Items ----------

const NON_LANDMARK_NOISE =
  /\b(fracture|dislocation|injury|lesion|pain|syndrome|disease|tumor|cancer|infection|surgery|clinical|palpable|x-ray|radiograph|photograph|figure|table|percent|million|embryo|fetus|fetal|week|month|year|chapter|section|anatomy|gãy|trật khớp|chấn thương|viêm|ung thư|bệnh lý|phẫu thuật|lâm sàng|hình\s*\d+|bảng\s*\d+|thai nhi|phôi thai)\b/i;

function classifyDetailCategory(en, vi, system) {
  const s = `${en} ${vi}`.toLowerCase();
  if (system === 'arterial' || system === 'venous' || system === 'nervous' || system === 'lymphatic') {
    return 'branch';
  }
  if (/\b(valve|ventricle|atrium|auricle|cusp|leaflet|van|tâm thất|tâm nhĩ)\b/i.test(s)) {
    return 'chamber_valve';
  }
  if (/\b(fossa|groove|sulcus|notch|incisura|depression|hố|rãnh|khuyết|ấn)\b/i.test(s)) {
    return 'fossa_groove';
  }
  if (/\b(foramen|foramina|canal|meatus|hiatus|aperture|ostium|lỗ|ống|khe|lỗ mở)\b/i.test(s)) {
    return 'foramen_canal';
  }
  if (/\b(head|condyle|epicondyle|facet|glenoid|acetabulum|trochlea|capitulum|articular|chỏm|lồi cầu|diện khớp|ổ chảo|ổ cối|ròng rọc)\b/i.test(s)) {
    return 'articular';
  }
  if (/\b(border|margin|crest|ridge|line|linea|margo|crista|bờ|mào|đường)\b/i.test(s)) {
    return 'border';
  }
  if (/\b(surface|facies|mặt)\b/i.test(s)) {
    return 'surface';
  }
  if (/\b(lobe|segment|cortex|medulla|layer|zone|thùy|phân thùy|vỏ|tủy|lớp|vùng)\b/i.test(s)) {
    return 'layer_zone';
  }
  return 'landmark';
}

function buildUnplacedGlossaryLandmarks(sec, conceptNameEn, conceptNameVi, system, side) {
  const selfNormEn = stripLateralityEn(conceptNameEn);
  const selfNormVi = stripLateralityVi(conceptNameVi);
  const seen = new Set();
  const items = [];

  for (const g of sec.glossaryItems) {
    const en = cleanOcrText(g.en || '');
    let vi = cleanOcrText(g.vi || '');
    if (!en || !vi) continue;
    if (en.length < 3 || en.length > 68 || vi.length < 3 || vi.length > 72) continue;
    if (NON_LANDMARK_NOISE.test(en) || NON_LANDMARK_NOISE.test(vi)) continue;
    // Skip sentence fragments (usually start with lowercase conjunctions/verbs or have many words)
    if (vi.split(/\s+/).length > 10 || en.split(/\s+/).length > 9) continue;
    if (/^(khi|nếu|nhưng|vì|tuy|trong đó|là một|có thể|được gọi)/i.test(vi)) continue;

    const kEn = stripLateralityEn(en);
    const kVi = stripLateralityVi(vi);
    if (!kEn || !kVi) continue;
    if (kEn === selfNormEn || kVi === selfNormVi) continue;
    const dedupeKey = `${kEn}::${kVi}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    // Capitalize first char cleanly and pass OCR quality gate
    const dispVi = capitalizeFirstVi(vi);
    const dispEn = en.charAt(0).toUpperCase() + en.slice(1);
    if (findOcrGibberishIssues(dispVi, {allowLowercaseStart: true}).length > 0) continue;
    const page = g.printed_page ?? g.pdf_page ?? [...sec.pages][0];
    const sideEn = side === 'left' ? 'left' : side === 'right' ? 'right' : '';
    const sideVi = side === 'left' ? 'bên trái' : side === 'right' ? 'bên phải' : '';

    const summaryVi = clampSummary(
      `Mốc giải phẫu "${dispVi}" thuộc ${conceptNameVi}${sideVi ? ` (${sideVi})` : ''}, tham chiếu giáo trình Giải phẫu người YHN 2025.`,
      210,
    );
    if (findOcrGibberishIssues(summaryVi, {allowLowercaseStart: true}).length > 0) continue;

    items.push({
      id: `hmu:${normalizeMatchKey(en).replace(/\s+/g, '-')}-${items.length + 1}`,
      regionCode: 0,
      placementStatus: 'unplaced',
      nameVi: dispVi,
      nameEn: dispEn,
      ...(g.latin_or_alt ? {nameLatin: g.latin_or_alt} : {}),
      category: classifyDetailCategory(dispEn, dispVi, system),
      summaryVi,
      summaryEn: clampSummary(
        `Anatomical landmark "${dispEn}" of ${conceptNameEn}${sideEn ? ` (${sideEn})` : ''}, referenced from HMU 2025 textbook.`,
        210,
      ),
      relatedConceptIds: [],
      sourceRef: `HMU_2025 p.${page}`,
    });

    if (items.length >= 24) break;
  }
  return items;
}

// ---------- 3D BBox Verified Bone Linking for Muscles & Connective ----------

function bboxDistance(partsA, partsB) {
  if (!partsA.length || !partsB.length) return Infinity;
  let minD = Infinity;
  for (const a of partsA) {
    for (const b of partsB) {
      let d2 = 0;
      for (let k = 0; k < 3; k++) {
        const gap = Math.max(
          0,
          a.bounds[0][k] - b.bounds[1][k],
          b.bounds[0][k] - a.bounds[1][k],
        );
        d2 += gap * gap;
      }
      if (d2 < minD) minD = d2;
    }
  }
  return Math.sqrt(minD);
}

const BONE_MENTION_RULES = [
  {regex: /xương\s*đòn/i, enKeys: ['clavicle']},
  {regex: /xương\s*vai|mỏm\s*quạ|gai\s*vai|ổ\s*chảo|mỏm\s*cùng\s*vai/i, enKeys: ['scapula']},
  {regex: /xương\s*cánh\s*tay|mỏm\s*trên\s*lồi\s*cầu|rãnh\s*gian\s*củ/i, enKeys: ['humerus']},
  {regex: /xương\s*quay|lồi\s*củ\s*quay/i, enKeys: ['radius']},
  {regex: /xương\s*trụ|mỏm\s*khuỷu|mỏm\s*vẹt/i, enKeys: ['ulna']},
  {regex: /xương\s*ức|cán\s*ức|mũi\s*kiếm/i, enKeys: ['sternum']},
  {regex: /xương\s*sườn|sụn\s*sườn/i, enKeys: ['rib']},
  {regex: /đốt\s*sống|mỏm\s*gai|cột\s*sống/i, enKeys: ['vertebra', 'sacrum']},
  {regex: /xương\s*chậu|mào\s*chậu|gai\s*chậu|xương\s*mu|xương\s*ngồi|củ\s*ngồi|ổ\s*cối/i, enKeys: ['hip bone', 'ilium', 'ischium', 'pubis', 'pelvic girdle']},
  {regex: /xương\s*cùng/i, enKeys: ['sacrum']},
  {regex: /xương\s*đùi|mấu\s*chuyển|đường\s*ráp|lồi\s*cầu\s*(?:ngoài|trong)\s*xương\s*đùi/i, enKeys: ['femur']},
  {regex: /xương\s*bánh\s*chè/i, enKeys: ['patella']},
  {regex: /xương\s*chày|mâm\s*chày|lồi\s*củ\s*chày/i, enKeys: ['tibia']},
  {regex: /xương\s*mác|chỏm\s*mác/i, enKeys: ['fibula']},
  {regex: /xương\s*gót/i, enKeys: ['calcaneus']},
  {regex: /xương\s*sên/i, enKeys: ['talus']},
  {regex: /xương\s*hàm\s*dưới|góc\s*hàm/i, enKeys: ['mandible']},
  {regex: /xương\s*hàm\s*trên/i, enKeys: ['maxilla']},
  {regex: /xương\s*thái\s*dương|mỏm\s*chũm/i, enKeys: ['temporal bone']},
  {regex: /xương\s*chẩm/i, enKeys: ['occipital bone']},
  {regex: /xương\s*gò\s*má|cung\s*gò\s*má/i, enKeys: ['zygomatic bone']},
  {regex: /xương\s*móng/i, enKeys: ['hyoid bone']},
  {regex: /xương\s*thuyền/i, enKeys: ['scaphoid', 'navicular']},
  {regex: /xương\s*thang/i, enKeys: ['trapezium']},
  {regex: /xương\s*cả/i, enKeys: ['capitate']},
  {regex: /xương\s*móc/i, enKeys: ['hamate']},
  {regex: /xương\s*đậu/i, enKeys: ['pisiform']},
  {regex: /đốt\s*bàn\s*tay/i, enKeys: ['metacarpal']},
  {regex: /đốt\s*bàn\s*chân/i, enKeys: ['metatarsal']},
];

function findAttachmentBoneIds(
  muscleConcept,
  muscleParts,
  muscleSide,
  text,
  skeletalConcepts,
  partsByConcept,
) {
  if (!text || !muscleParts.length) return [];
  const wantedBoneKeys = new Set();
  for (const rule of BONE_MENTION_RULES) {
    if (rule.regex.test(text)) {
      for (const k of rule.enKeys) wantedBoneKeys.add(k);
    }
  }
  if (wantedBoneKeys.size === 0) return [];

  const matches = [];
  for (const sk of skeletalConcepts) {
    if (sk.id === muscleConcept.id) continue;
    if (sk.elements.length > 25) continue;
    const skSide = detectSideFromName(sk.name);
    // Side compatibility: left muscle -> left or midline bone; right -> right or midline
    if (
      (muscleSide === 'left' && skSide === 'right') ||
      (muscleSide === 'right' && skSide === 'left')
    ) {
      continue;
    }
    const stripped = stripLateralityEn(sk.name);
    let matchedKey = false;
    for (const k of wantedBoneKeys) {
      if (stripped === k || stripped.startsWith(`${k} `) || stripped.endsWith(` ${k}`)) {
        matchedKey = true;
        break;
      }
    }
    if (!matchedKey) continue;
    const skParts = partsByConcept.get(sk.id) ?? [];
    const dist = bboxDistance(muscleParts, skParts);
    if (dist <= 0.14) {
      matches.push({id: sk.id, dist, sideBoost: skSide === muscleSide ? 0 : 0.02});
    }
  }

  return matches
    .sort((a, b) => a.dist + a.sideBoost - (b.dist + b.sideBoost))
    .slice(0, 6)
    .map(m => m.id);
}

// ---------- Orientation Guide Helper ----------

function capitalizeFirstVi(text) {
  const s = String(text || '').trim();
  if (!s) return '';
  return s.charAt(0).toLocaleUpperCase('vi-VN') + s.slice(1);
}

function makeOrientationGuide(side, nameEn, nameVi, sec) {
  const dispVi = capitalizeFirstVi(nameVi);
  const dispEn = nameEn ? nameEn.charAt(0).toUpperCase() + nameEn.slice(1) : '';
  // Check if section mentions clean orientation cues
  const rawCue = sec?.sentences.find(s => {
    const cleaned = cleanFactCandidate(s.text);
    return (
      cleaned &&
      /(?:hướng\s+(?:ra|vào|lên|xuống)|mặt\s+(?:trước|sau)|bờ\s+(?:trước|sau|trong|ngoài)|nằm\s+(?:ở|bên|lệch)|mỏm\s+tim|đáy\s+tim)/i.test(
        cleaned,
      )
    );
  });
  const cueText = rawCue ? cleanFactCandidate(rawCue.text) : '';
  if (side === 'left') {
    return {
      side: 'left',
      summaryVi: clampSummary(
        `${dispVi} nằm ở nửa TRÁI cơ thể (+X). Ở góc nhìn trước (Anterior), bên trái nằm ở phía phải màn hình.${cueText ? ` ${cueText}` : ''}`,
        215,
      ),
      summaryEn: clampSummary(
        `${dispEn} is on the anatomical LEFT side (+X). In anterior view, anatomical left appears on the right side of the screen.`,
        215,
      ),
    };
  }
  if (side === 'right') {
    return {
      side: 'right',
      summaryVi: clampSummary(
        `${dispVi} nằm ở nửa PHẢI cơ thể (−X). Ở góc nhìn trước (Anterior), bên phải nằm ở phía trái màn hình.${cueText ? ` ${cueText}` : ''}`,
        215,
      ),
      summaryEn: clampSummary(
        `${dispEn} is on the anatomical RIGHT side (−X). In anterior view, anatomical right appears on the left side of the screen.`,
        215,
      ),
    };
  }
  if (side === 'bilateral') {
    return {
      side: 'bilateral',
      summaryVi: clampSummary(
        `${dispVi} gồm hai bên đối xứng Trái (+X) và Phải (−X). Dùng nút L/R để kiểm tra định hướng giải phẫu.`,
        215,
      ),
      summaryEn: clampSummary(
        `${dispEn} is a bilateral paired structure spanning Left (+X) and Right (−X). Use the L/R indicator to orient.`,
        215,
      ),
    };
  }
  return {
    side: 'midline',
    summaryVi: clampSummary(
      `${dispVi} định hướng theo trục chuẩn: mặt trước +Z, phía đầu +Y.${cueText ? ` ${cueText}` : ''}`,
      215,
    ),
    summaryEn: clampSummary(
      `${dispEn} oriented to standard anatomical axes: anterior +Z, superior +Y.`,
      215,
    ),
  };
}

// ---------- Multi-Part Tier B Builder ----------

function buildSubpartDetails(concept, conceptParts, conceptsById, locById, conceptNameVi, sec) {
  const primarySystem = resolvePrimarySystem(conceptParts, concept);
  const page = sec ? [...sec.pages][0] : undefined;
  return conceptParts.map((part, idx) => {
    const memberConcept = conceptsById.get(part.conceptId) ?? {
      id: part.conceptId,
      name: part.name,
      elements: [part.id],
    };
    const loc = locById.get(memberConcept.id);
    const nameEn = memberConcept.name;
    const nameVi = loc?.vietnamese || memberConcept.name;
    const ta2 = loc?.provenance?.find(p => p.locator?.entryId && /^TA2:/i.test(p.locator.entryId))
      ?.locator?.entryId;

    const cx = (part.bounds[0][0] + part.bounds[1][0]) * 0.5;
    const cy = (part.bounds[0][1] + part.bounds[1][1]) * 0.5;
    const cz = (part.bounds[0][2] + part.bounds[1][2]) * 0.5;
    const radialLen = Math.hypot(cx, cz);
    const pinNormal =
      radialLen > 1e-4
        ? [Number((cx / radialLen).toFixed(4)), 0.12, Number((cz / radialLen).toFixed(4))]
        : [0, 0.2, 0.98];

    const category = classifyDetailCategory(nameEn, nameVi, primarySystem);
    const srcRef = page ? `HMU_2025 p.${page}` : 'BodyParts3D · TA2';

    return {
      id: `part:${part.id}`,
      regionCode: idx + 1,
      partId: part.id,
      placementStatus: 'subpart_mesh',
      ...(ta2 ? {ta2Id: ta2} : {}),
      fmaId: part.conceptId,
      nameVi,
      nameEn,
      category,
      summaryVi: clampSummary(
        `Thành phần "${nameVi}" thuộc ${conceptNameVi} (${part.system}).`,
        210,
      ),
      summaryEn: clampSummary(
        `Sub-part "${nameEn}" of ${concept.name} (${part.system}).`,
        210,
      ),
      pinLocalPos: [Number(cx.toFixed(5)), Number(cy.toFixed(5)), Number(cz.toFixed(5))],
      pinNormal,
      relatedConceptIds: [],
      sourceRef: srcRef,
    };
  });
}

// ---------- Main Pipeline ----------

function main() {
  mkdirSync(DATA_DIR, {recursive: true});
  mkdirSync(dirname(REPORT_PATH), {recursive: true});

  const atlas = JSON.parse(readFileSync(ATLAS_PATH, 'utf8'));
  const locCatalog = JSON.parse(readFileSync(LOC_CATALOG_PATH, 'utf8'));
  const glossaryEntries = readFileSync(GLOSSARY_PATH, 'utf8')
    .split(/\r?\n/)
    .filter(Boolean)
    .map(l => JSON.parse(l));

  const locById = new Map(locCatalog.records.map(r => [r.conceptId, r]));
  const partById = new Map(atlas.parts.map(p => [p.id, p]));
  const conceptsById = new Map(atlas.concepts.map(c => [c.id, c]));
  const partsByConcept = new Map(
    atlas.concepts.map(c => [c.id, c.elements.map(id => partById.get(id)).filter(Boolean)]),
  );
  const bilateralPairs = detectBilateralPairs(atlas);
  const skeletalConcepts = atlas.concepts.filter(c => {
    const ps = partsByConcept.get(c.id) ?? [];
    return resolvePrimarySystem(ps, c) === 'skeletal';
  });

  // Snapshot baseline counts (original 6 starter curated files before pipeline)
  const existingFiles = new Set(
    readdirSync(DATA_DIR)
      .filter(f => f.endsWith('.json') && !IGNORED_DATA_FILES.has(f))
      .map(f => f.replace(/\.json$/i, '')),
  );
  const beforeBySystem = Object.fromEntries(SYSTEMS.map(s => [s.id, 0]));
  for (const cid of STARTER_IDS) {
    if (!existingFiles.has(cid)) continue;
    const sys = resolvePrimarySystem(partsByConcept.get(cid) ?? [], conceptsById.get(cid));
    beforeBySystem[sys] = (beforeBySystem[sys] ?? 0) + 1;
  }

  console.log('Loading OCR cache pages (no re-OCR, VietOCR-patched)...');
  const pages = loadAllOcrPages();
  console.log(`Loaded ${pages.length} OCR cache pages and ${glossaryEntries.length} glossary rows.`);

  // Load curated Chapter 3 muscle tables (clean Vietnamese + accurate per-muscle innervation)
  const curatedMuscleDoc = JSON.parse(readFileSync(CURATED_MUSCLE_TABLES_PATH, 'utf8'));
  const curatedMuscles = curatedMuscleDoc.muscles ?? [];
  const rawMuscleRows = parseMuscleTables(pages);
  const {sections} = buildTextbookSections(pages, glossaryEntries);
  console.log(
    `Loaded ${curatedMuscles.length} curated muscle rows (OCR table ref: ${rawMuscleRows.length}), ${sections.length} textbook sections.`,
  );

  // Index curated muscles first, then fall back to clean OCR table rows only if gate passes
  const muscleByKey = new Map();
  for (const m of curatedMuscles) {
    const keys = [
      ...normalizeConceptCandidates(m.nameEn, m.nameVi),
      ...(m.aliases ?? []).flatMap(a => normalizeConceptCandidates(a, a)),
    ];
    for (const k of keys) {
      if (!muscleByKey.has(k)) muscleByKey.set(k, {...m, isCurated: true});
    }
  }
  for (const m of rawMuscleRows) {
    const allClean = [m.origin, m.insertion, m.action, m.innervation || ''].every(
      t => !t || findOcrGibberishIssues(t).length === 0,
    );
    if (!allClean) continue;
    for (const k of normalizeConceptCandidates(m.nameEn, m.nameVi)) {
      if (!muscleByKey.has(k)) muscleByKey.set(k, {...m, isCurated: false});
    }
  }

  // Index textbook sections by normalized keys
  const sectionsByKey = new Map();
  for (const s of sections) {
    for (const k of s.keys) {
      if (!sectionsByKey.has(k)) sectionsByKey.set(k, []);
      sectionsByKey.get(k).push(s);
    }
  }

  const findBestSectionForConcept = (concept, system, locRecord) => {
    const keys = normalizeConceptCandidates(concept.name, locRecord?.vietnamese || '');
    // Only use HMU provenance section locator when translation is DIRECT_SOURCE / MULTI_AUTHORITY
    // (CONTROLLED_DERIVED records inherit component locators like "right" -> "left main bronchus").
    if (
      locRecord?.translationMethod === 'DIRECT_SOURCE' ||
      locRecord?.translationMethod === 'MULTI_AUTHORITY'
    ) {
      const hmuLoc = (locRecord?.provenance ?? []).find(p => /HMU/i.test(p.sourceId || ''))?.locator;
      if (hmuLoc?.section) {
        const {viTitle, enTitle} = extractHeadingNames(hmuLoc.section);
        keys.unshift(...normalizeConceptCandidates(enTitle, viTitle));
      }
    }

    const candidates = [];
    for (const k of keys) {
      const list = sectionsByKey.get(k);
      if (!list) continue;
      for (const sec of list) {
        if (!isSectionCompatibleWithSystem(sec, system)) continue;
        // Score: prefer non-inline sections with glossary items and sentences
        const score =
          (sec.isInline ? 10 : 40) +
          Math.min(30, sec.glossaryItems.length * 3) +
          Math.min(20, sec.sentences.length * 2) +
          (k === normalizeMatchKey(sec.enTitle) || k === normalizeMatchKey(sec.viTitle) ? 25 : 0);
        candidates.push({sec, score});
      }
    }
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => b.score - a.score);
    return candidates[0].sec;
  };

  const findMuscleRowForConcept = (concept, locRecord) => {
    const keys = normalizeConceptCandidates(concept.name, locRecord?.vietnamese || '');
    for (const k of keys) {
      const hit = muscleByKey.get(k);
      if (hit) return hit;
    }
    return null;
  };

  const findInnervationAndBloodForMuscle = (muscleRow, sec) => {
    let innervation;
    let bloodSupply;

    // 1. Authoritative per-muscle innervation from curated-muscle-tables.json or explicit 5th table column
    if (muscleRow?.innervation && findOcrGibberishIssues(muscleRow.innervation).length === 0) {
      innervation = {
        vi: muscleRow.innervation,
        sourcePage: muscleRow.sourcePage,
      };
    }

    // 2. Strict Innervation Safety Rule: only apply regional fallback for truly uniform compartments
    // with zero exceptions (never blanket-assign gluteal/anterior thigh/arm/forearm anterior/hand).
    if (!innervation) {
      const tableLower = `${muscleRow?.tableTitle ?? ''} ${sec?.chapter ?? ''}`.toLowerCase();
      const uniformCompartmentRules = [
        {test: /cẳng chân sau/i, vi: 'Thần kinh chày.', page: 150},
        {test: /cẳng tay sau/i, vi: 'Thần kinh quay.', page: 136},
        {test: /cơ mặt/i, vi: 'Thần kinh mặt (TK sọ VII).', page: 156},
        {test: /cơ nhai/i, vi: 'Thần kinh hàm dưới (TK V3).', page: 160},
      ];
      for (const rule of uniformCompartmentRules) {
        if (rule.test.test(tableLower)) {
          innervation = {vi: rule.vi, sourcePage: rule.page};
          break;
        }
      }
    }

    if (sec) {
      bloodSupply = pickFact(sec.sentences, /(?:động\s*mạch|cấp\s*máu|mạch\s*máu)/i);
    }
    return {innervation, bloodSupply};
  };

  const statsBySystem = {};
  for (const s of SYSTEMS) {
    statsBySystem[s.id] = {
      total: 0,
      before: beforeBySystem[s.id] ?? 0,
      after: 0,
      surface_mapped: 0,
      subpart_interactive: 0,
      textbook_structured: 0,
      hasStructuredFacts: 0,
      subpartMeshDetails: 0,
      unplacedDetails: 0,
    };
  }

  // First pass: extract concept-level matched payloads (before bilateral mirroring fallback)
  const payloadByConceptId = new Map();

  for (const concept of atlas.concepts) {
    const cParts = partsByConcept.get(concept.id) ?? [];
    const system = resolvePrimarySystem(cParts, concept);
    const archetype = classifyInspectArchetype(concept, cParts);
    const side = detectSideFromName(concept.name);
    const bilateralPairId = bilateralPairs.get(concept.id);
    const loc = locById.get(concept.id);
    const nameVi = loc?.vietnamese || concept.name;

    statsBySystem[system].total++;

    // Handle 6 starter files safely: preserve 100% of existing geometry, pins, details
    if (STARTER_IDS.has(concept.id) && existingFiles.has(concept.id)) {
      const existing = JSON.parse(readFileSync(join(DATA_DIR, `${concept.id}.json`), 'utf8'));
      const isHeart = concept.id === 'FMA7088';
      const sec = findBestSectionForConcept(concept, existing.system || system, loc);
      const muscleRow = existing.system === 'muscular' ? findMuscleRowForConcept(concept, loc) : null;

      let structuredFacts;
      if (muscleRow) {
        const {innervation, bloodSupply} = findInnervationAndBloodForMuscle(muscleRow, sec);
        structuredFacts = {
          ...(muscleRow.origin ? {origin: {vi: muscleRow.origin, sourcePage: muscleRow.sourcePage}} : {}),
          ...(muscleRow.insertion ? {insertion: {vi: muscleRow.insertion, sourcePage: muscleRow.sourcePage}} : {}),
          ...(muscleRow.action ? {action: {vi: muscleRow.action, sourcePage: muscleRow.sourcePage}} : {}),
          ...(innervation ? {innervation} : {}),
          ...(bloodSupply ? {bloodSupply} : {}),
        };
      } else if (sec) {
        structuredFacts =
          existing.inspectArchetype === 'vascular_neural_tree'
            ? extractVascularNeuralFacts(sec)
            : extractSkeletalOrganFacts(sec);
      }

      const hmu2025Ref = sec
        ? {
            chapter: sec.chapter,
            sectionHeading: sec.sectionHeading,
            pages: [...sec.pages].sort((a, b) => a - b).slice(0, 8),
          }
        : undefined;

      const enrichedDetails = (existing.details ?? []).map(d => ({
        ...d,
        placementStatus:
          d.placementStatus ?? (isHeart ? 'subpart_mesh' : 'surface_mapped'),
      }));

      const updated = {
        ...existing,
        coverageTier: isHeart ? 'subpart_interactive' : 'surface_mapped',
        ...(structuredFacts && Object.keys(structuredFacts).length > 0 ? {structuredFacts} : {}),
        ...(hmu2025Ref ? {hmu2025Ref} : {}),
        details: enrichedDetails,
      };
      payloadByConceptId.set(concept.id, updated);
      continue;
    }

    const sec = findBestSectionForConcept(concept, system, loc);
    const muscleRow =
      system === 'muscular' || system === 'connective'
        ? findMuscleRowForConcept(concept, loc)
        : null;

    // Group 2: Vascular / Neural
    let structuredFacts;
    if (system === 'muscular' || (system === 'connective' && archetype === 'muscle_attachment')) {
      if (muscleRow) {
        const {innervation, bloodSupply} = findInnervationAndBloodForMuscle(muscleRow, sec);
        structuredFacts = {
          ...(muscleRow.origin ? {origin: {vi: muscleRow.origin, sourcePage: muscleRow.sourcePage}} : {}),
          ...(muscleRow.insertion ? {insertion: {vi: muscleRow.insertion, sourcePage: muscleRow.sourcePage}} : {}),
          ...(muscleRow.action ? {action: {vi: muscleRow.action, sourcePage: muscleRow.sourcePage}} : {}),
          ...(innervation ? {innervation} : {}),
          ...(bloodSupply ? {bloodSupply} : {}),
        };
      } else if (sec) {
        const used = new Set();
        const origin = pickFact(sec.sentences, /(?:nguyên\s*ủy|bám\s+vào|xuất\s*phát)/i, used);
        const insertion = pickFact(sec.sentences, /(?:bám\s*tận|tận\s*cùng\s+(?:ở|vào)|bám\s*vào\s*(?:lồi|mấu|xương|gân))/i, used);
        const action = pickFact(sec.sentences, /(?:động\s*tác|tác\s*dụng|gây\s*nên|gấp|duỗi|khép|giạng|xoay|nâng|hạ)/i, used);
        const bloodSupply = pickFact(sec.sentences, /(?:cấp\s*máu|động\s*mạch)/i, used);
        const candidate = {
          ...(origin ? {origin} : {}),
          ...(insertion ? {insertion} : {}),
          ...(action ? {action} : {}),
          ...(bloodSupply ? {bloodSupply} : {}),
        };
        if (Object.keys(candidate).length > 0) structuredFacts = candidate;
      }
    } else if (
      system === 'arterial' ||
      system === 'venous' ||
      system === 'lymphatic' ||
      archetype === 'vascular_neural_tree'
    ) {
      if (sec) structuredFacts = extractVascularNeuralFacts(sec);
    } else {
      if (sec) structuredFacts = extractSkeletalOrganFacts(sec);
    }

    // Related concept IDs (3D bbox verified attachment bones for muscular/connective, else proximity)
    let relatedConceptIds = [];
    if (system === 'muscular' || system === 'connective') {
      const attachText = `${structuredFacts?.origin?.vi ?? ''} ${structuredFacts?.insertion?.vi ?? ''}`;
      relatedConceptIds = findAttachmentBoneIds(
        concept,
        cParts,
        side,
        attachText,
        skeletalConcepts,
        partsByConcept,
      );
    }
    if (relatedConceptIds.length === 0) {
      relatedConceptIds = computeRelatedConceptIds(atlas, concept, cParts, 6);
    }

    // Details generation
    let details = [];
    let coverageTier = 'textbook_structured';

    if (cParts.length >= 2) {
      // Group 2/3 Tier B: true multi-part interactive subparts
      details = buildSubpartDetails(concept, cParts, conceptsById, locById, nameVi, sec);
      coverageTier = 'subpart_interactive';
    } else if (sec && (system === 'skeletal' || system === 'connective' || archetype === 'surface_regions')) {
      // Group 4: single-part bones/joints/solid organs -> unplaced HMU 2025 glossary landmarks
      details = buildUnplacedGlossaryLandmarks(sec, concept.name, nameVi, system, side);
      coverageTier = 'textbook_structured';
    } else if (sec && (system === 'digestive' || system === 'respiratory' || system === 'urinary' || system === 'reproductive' || system === 'endocrine' || system === 'sensory' || system === 'cardiac' || system === 'lymphatic' || system === 'integumentary')) {
      details = buildUnplacedGlossaryLandmarks(sec, concept.name, nameVi, system, side);
      coverageTier = 'textbook_structured';
    }

    // Only emit a JSON file if it has real value (Tier B subparts OR HMU 2025 facts/landmarks)
    const hasFacts = Boolean(structuredFacts && Object.keys(structuredFacts).length > 0);
    const hasDetails = details.length > 0;
    if (!hasFacts && !hasDetails) continue;

    const pagesArr = sec
      ? [...sec.pages].sort((a, b) => a - b).slice(0, 8)
      : muscleRow?.sourcePage
        ? [muscleRow.sourcePage]
        : [];
    const hmu2025Ref =
      sec || muscleRow
        ? {
            chapter: sec?.chapter || muscleRow?.chapter || 'Chương 3: Hệ Cơ',
            sectionHeading: normalizeHeadingTitle(
              sec?.sectionHeading ||
                muscleRow?.tableTitle ||
                `${nameVi} (${concept.name})`,
            ),
            pages: pagesArr,
          }
        : undefined;

    const orientationGuide = makeOrientationGuide(side, concept.name, nameVi, sec);
    if (findOcrGibberishIssues(orientationGuide.summaryVi).length > 0) {
      const dispVi = capitalizeFirstVi(nameVi);
      orientationGuide.summaryVi = clampSummary(
        side === 'left'
          ? `${dispVi} nằm ở nửa TRÁI cơ thể (+X). Ở góc nhìn trước (Anterior), bên trái nằm ở phía phải màn hình.`
          : side === 'right'
            ? `${dispVi} nằm ở nửa PHẢI cơ thể (−X). Ở góc nhìn trước (Anterior), bên phải nằm ở phía trái màn hình.`
            : `${dispVi} định hướng theo trục giải phẫu chuẩn: mặt trước +Z, phía đầu +Y.`,
        215,
      );
    }

    payloadByConceptId.set(concept.id, {
      schemaVersion: 1,
      conceptId: concept.id,
      ...(cParts.length === 1 ? {partId: cParts[0].id} : {}),
      system,
      inspectArchetype: archetype,
      coverageTier,
      ...(bilateralPairId ? {bilateralPairId} : {}),
      orientationGuide,
      ...(hasFacts ? {structuredFacts} : {}),
      ...(hmu2025Ref ? {hmu2025Ref} : {}),
      ...(relatedConceptIds.length > 0 ? {relatedConceptIds} : {}),
      details,
    });
  }

  // Second pass: propagate HMU 2025 facts/landmarks across bilateral pairs if one side matched and the other didn't
  for (const [cid, oppId] of bilateralPairs.entries()) {
    if (STARTER_IDS.has(oppId)) continue;
    const src = payloadByConceptId.get(cid);
    if (!src) continue;
    const oppConcept = conceptsById.get(oppId);
    if (!oppConcept) continue;
    const oppLoc = locById.get(oppId);
    const oppParts = partsByConcept.get(oppId) ?? [];
    const oppSide = detectSideFromName(oppConcept.name);
    const oppNameVi = oppLoc?.vietnamese || oppConcept.name;
    const existingOpp = payloadByConceptId.get(oppId);

    if (!existingOpp && src.structuredFacts) {
      const mirroredFacts = {};
      for (const [k, f] of Object.entries(src.structuredFacts)) {
        if (f) {
          mirroredFacts[k] = {
            vi: mirrorTextLaterality(f.vi, 'vi'),
            ...(f.en ? {en: mirrorTextLaterality(f.en, 'en')} : {}),
            ...(f.sourcePage !== undefined ? {sourcePage: f.sourcePage} : {}),
          };
        }
      }
      const mirroredRelated = (src.relatedConceptIds ?? []).map(
        r => bilateralPairs.get(r) ?? r,
      );
      const mirroredDetails =
        oppParts.length >= 2
          ? buildSubpartDetails(oppConcept, oppParts, conceptsById, locById, oppNameVi, null)
          : src.details.map(d => ({
              ...d,
              nameVi: mirrorTextLaterality(d.nameVi, 'vi'),
              nameEn: mirrorTextLaterality(d.nameEn, 'en'),
              summaryVi: mirrorTextLaterality(d.summaryVi, 'vi'),
              summaryEn: mirrorTextLaterality(d.summaryEn, 'en'),
              relatedConceptIds: d.relatedConceptIds.map(r => bilateralPairs.get(r) ?? r),
            }));
      payloadByConceptId.set(oppId, {
        schemaVersion: 1,
        conceptId: oppId,
        ...(oppParts.length === 1 ? {partId: oppParts[0].id} : {}),
        system: src.system,
        inspectArchetype: src.inspectArchetype,
        coverageTier: oppParts.length >= 2 ? 'subpart_interactive' : src.coverageTier,
        bilateralPairId: cid,
        orientationGuide: makeOrientationGuide(oppSide, oppConcept.name, oppNameVi, null),
        structuredFacts: mirroredFacts,
        ...(src.hmu2025Ref ? {hmu2025Ref: src.hmu2025Ref} : {}),
        ...(mirroredRelated.length > 0 ? {relatedConceptIds: mirroredRelated} : {}),
        details: mirroredDetails,
      });
    } else if (existingOpp && !existingOpp.structuredFacts && src.structuredFacts) {
      const mirroredFacts = {};
      for (const [k, f] of Object.entries(src.structuredFacts)) {
        if (f) {
          mirroredFacts[k] = {
            vi: mirrorTextLaterality(f.vi, 'vi'),
            ...(f.en ? {en: mirrorTextLaterality(f.en, 'en')} : {}),
            ...(f.sourcePage !== undefined ? {sourcePage: f.sourcePage} : {}),
          };
        }
      }
      existingOpp.structuredFacts = mirroredFacts;
      if (!existingOpp.hmu2025Ref && src.hmu2025Ref) {
        existingOpp.hmu2025Ref = src.hmu2025Ref;
      }
      if (!existingOpp.details.length && src.details.length && oppParts.length === 1) {
        existingOpp.details = src.details
          .filter(d => d.placementStatus === 'unplaced')
          .map(d => ({
            ...d,
            nameVi: mirrorTextLaterality(d.nameVi, 'vi'),
            nameEn: mirrorTextLaterality(d.nameEn, 'en'),
            summaryVi: mirrorTextLaterality(d.summaryVi, 'vi'),
            summaryEn: mirrorTextLaterality(d.summaryEn, 'en'),
          }));
      }
    }
  }

  // Remove stale non-starter generated JSONs before writing deterministic output
  for (const dir of [DATA_DIR, resolve(ROOT, 'public/pro-inspect')]) {
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir)) {
      if (!f.endsWith('.json') || IGNORED_DATA_FILES.has(f)) continue;
      const cid = f.replace(/\.json$/i, '');
      if (!STARTER_IDS.has(cid) && !payloadByConceptId.has(cid)) {
        unlinkSync(join(dir, f));
      }
    }
  }

  // Write all files and tally coverage per 15 systems (grouped consistently by primary atlas system)
  for (const [cid, payload] of payloadByConceptId.entries()) {
    writeFileSync(join(DATA_DIR, `${cid}.json`), `${JSON.stringify(payload)}\n`);
    const sys = payload.system || resolvePrimarySystem(partsByConcept.get(cid) ?? [], conceptsById.get(cid));
    const row = statsBySystem[sys];
    row.after++;
    row[payload.coverageTier]++;
    if (payload.structuredFacts && Object.keys(payload.structuredFacts).length > 0) {
      row.hasStructuredFacts++;
    }
    for (const d of payload.details) {
      if (d.placementStatus === 'subpart_mesh') row.subpartMeshDetails++;
      else if (d.placementStatus === 'unplaced') row.unplacedDetails++;
    }
  }

  // Build coverage report markdown
  let totalConcepts = 0;
  let totalBefore = 0;
  let totalAfter = 0;
  let totalSurface = 0;
  let totalSubpart = 0;
  let totalTextbook = 0;
  let totalFacts = 0;
  let totalSubDetails = 0;
  let totalUnplaced = 0;

  const tableLines = [
    '| System ID | System Name | Total Concepts | Before JSON | After JSON | Coverage % | `surface_mapped` | `subpart_interactive` | `textbook_structured` | With `structuredFacts` | `subpart_mesh` details | `unplaced` landmarks |',
    '|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
  ];

  for (const s of SYSTEMS) {
    const r = statsBySystem[s.id];
    const pct = r.total > 0 ? ((r.after / r.total) * 100).toFixed(1) : '0.0';
    totalConcepts += r.total;
    totalBefore += r.before;
    totalAfter += r.after;
    totalSurface += r.surface_mapped;
    totalSubpart += r.subpart_interactive;
    totalTextbook += r.textbook_structured;
    totalFacts += r.hasStructuredFacts;
    totalSubDetails += r.subpartMeshDetails;
    totalUnplaced += r.unplacedDetails;

    tableLines.push(
      `| \`${s.id}\` | ${s.name} | ${r.total} | ${r.before} | ${r.after} | ${pct}% | ${r.surface_mapped} | ${r.subpart_interactive} | ${r.textbook_structured} | ${r.hasStructuredFacts} | ${r.subpartMeshDetails} | ${r.unplacedDetails} |`,
    );
  }
  const totalPct = totalConcepts > 0 ? ((totalAfter / totalConcepts) * 100).toFixed(1) : '0.0';
  tableLines.push(
    `| **TOTAL** | **All 15 Systems** | **${totalConcepts}** | **${totalBefore}** | **${totalAfter}** | **${totalPct}%** | **${totalSurface}** | **${totalSubpart}** | **${totalTextbook}** | **${totalFacts}** | **${totalSubDetails}** | **${totalUnplaced}** |`,
  );

  const report = [
    '# Pro-Inspect 15-System Coverage Report (HMU 2025 + Tier B)',
    '',
    `Generated deterministically at \`${new Date().toISOString()}\` from \`.local-sources/ocr-cache/\`, \`.local-sources/hmu-2025-glossary.jsonl\`, \`public/models/atlas.json\`, and \`localization-catalog.json\` (without re-running OCR).`,
    '',
    '## Safety Guarantees',
    '- **No fake 3D coordinates:** Single-mesh structures without manual surface painting use `placementStatus: "unplaced"` and omit `faceRegionRle` / `pinLocalPos`.',
    '- **Starter preservation:** All 6 starter files (`FMA24474`, `FMA24475`, `FMA37684`, `FMA37685`, `FMA7088`, `FMA3768`) keep their original `faceRegionRle`, pins, and curated annotations intact.',
    '- **Copyright & bundle safety:** Structured facts and summaries are concise metadata (<= 220 chars) and all JSONs are lazy-loaded outside `dist/assets/index-*.js`.',
    '',
    '## Coverage by System (Before vs After)',
    '',
    ...tableLines,
    '',
  ].join('\n');

  writeFileSync(REPORT_PATH, `${report}\n`);
  console.log(`Populated ${payloadByConceptId.size} concept JSONs (${totalPct}% of ${totalConcepts}).`);
  console.log(`Wrote coverage report to ${REPORT_PATH}`);
}

main();
