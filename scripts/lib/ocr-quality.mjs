// Deterministic Vietnamese OCR quality gate for Pro-Inspect data.
// Flags digits attached to Vietnamese words, broken mid-word dots, stray noise brackets,
// lone accented vowels, impossible consonant clusters / known Tesseract diacritic corruptions,
// leading lowercase fragments, repeated leading titles, and malformed mixed-case ALL-CAPS headings.

const VALID_ALPHA_DIGIT_TOKEN =
  /^(?:C[1-8]|T(?:1[0-2]|[1-9])|L[1-5]|S[1-5]|N(?:1[0-2]|[1-9])|V[1-3]|CN(?:1[0-2]|[1-9])|TA2|FMA\d+|FJ\d+M?|HMU_?2025|[23]D|p\.\d+|tr\.\d+|H\.\d+|\d+(?:mm|cm|m|ml|mg|g|kg|Hz)|[1-9]\d*[a-z]?)$/i;

const SUSPECT_OCR_WORDS =
  /(?:^|[^\p{L}])(?:rdnh|ddy|nhdnh|mdr|mdt|tir|gd\s+dọc|cơ\s+thé|dot\s+ngón|ngón\s+gân|0\s+chảo|ngc|cđ|đt|tiêp|tiệp|tiéu|tuyén|phéu|buỏng|ngoái|bảntayl|cing|dudi|hét|trảng|móm|tắm|càc|nhữngg|thảnh|cảnh\s+tay|căng\s+tay|cằng\s+tay|căng\s+chân|mau\s+chuyển|lô\s+b[iị]t|lo\s+b[iị]t|ban\s+tay|mang\s+gian|đốt\s+sông|mạc\s+chau|rôn\s+thận|rôn\s+phổi|ron\s+phôi|phế\s+quán|phế\s+quan|tỉnh\s+hoàn|nhãn\s+câu|bồn\s+mặt|hình\s+thẻ|chu\s+tạo|có\s+thé|thay\s+đồi|nước\s+tiéu|đường\s+di|dây\s+ching|dây\s+chang|6\s+mat|6\s+mắt|6\s+mũi|đầu\s+gân|dau\s+xa|tình\s+mạch|hôi\s+tràng|hỏi\s+tràng|dai\s+tràng|rong\s+roc|long\s+léo|nội\s+tiệt|san\s+sinh|hạ\s+đôi\s+thị|cuồi\s+cùng|chom|năm\s+ở|năm\s+o|năm\s+dọc|năm\s+ngang|năm\s+trong|năm\s+giữa|năm\s+trên|năm\s+dưới|năm\s+sau|năm\s+trước|nằm\s+ớ|tách\s+ra\s+ớ|chi\s+phôi|chỉ\s+phôi|than\s+kinh|thân\s+kinh|vả|dé|đè|trung\s+that|tắm\s+dưới\s+da|nguyên\s+uy|nguyên\s+uỷ|bảm\s+tận|khuyu|khớp\s+gôi|cỏ\s+tay|cỏ\s+chân|xương\s+don|xương\s+đon|mỏm\s+qua|mom\s+qua|lồ\.|h[0-9]|6\s+chao|é\s+chao|ó\s+chao|ô\s+chao|(?:Đinh|dinh)(?!\s+dưỡng)|nam\s+(?:ngay|ở|giữa|trong|ngoài|trước|sau|trên|dưới|sát|cạnh|dọc|ngang|lệch)|mat\s+(?:trước|sau|trong|ngoài|trên|dưới|khớp|cá)|xuong|khop|ranh(?!\s+giới)|mom|cung\s+mac|mac\s+treo|dong\s+mach|động\s+mach|tĩnh\s+mach|mach\s+chu|dot\s+song|gian\s+dot|ph[ôồ]i(?!\s+(?:thai|học))|buông|quyêt|nhât|thât|não\s+that|đốt\s+sống\s+that|hình\s+thê|có\s+thê|cơ\s+thê|thê\s+mỡ|tư\s+thê|khôi\s+mỡ|môi\s+(?:buồng|buông|bên|ngón|xương|đốt|mảnh)|chiêm|cua|băng\s+(?:cách|túi|vách|lan|myelin|nhau)|thang\s+xuông|xuông\s+(?:dưới|qua|tới)|đồ\s+vào|đồi\s+diện|tiều\s+não|thùy\s+châm|tủy\s+sông|dưới\s+don|câp\s+máu|chủ\s+yêu|dân\s+máu|cắng\s+tay|đôi\s+thị|hạ\s+đôi|khí\s+quán|Sun\s+chêm|hat\s+sụn|thầy\s+qua|nếp\s+gap|doc\s+theo|nip\s+trong|xuất\s+phat|ruot\s+thừa|chau\s+hông|ho\s+hap|làm\s+âm|bat\s+chéo|tong\s+ra|can\s+cơ|dng\s+phóng|ông\s+(?:cơ|mật)|cô\s+(?:chân|tụy)|doạn\s+cô|mạc\s+cô|đểt\s+sống|sống\s+cỏ|điền\s+hình|khúc\s+xa|nhân\s+cầu|môm\s+hạ|hạ\s+nào|sô\s+dạng|tạng\s+cd|ở\s+cồ|bờ\s+sac|hd\s+(?:lõm|chậu|sọ)|ho\s+(?:dưới|sọ)|hồ\s+(?:dưới|khoeo)|sung\s+trên|lỗ\s+tịt\s+của\s+lười|nứa\s+hình\s+nón|lông\s+ngực|động\s+mạch\s+gôi|đám\s+rôi|cơ\s+phều|tuân\s+hoàn|hệ\s+thông|đây\s+máu|phẫu\s+thuật\s+nồi|vai\s+trò\s+nồi|tiếp\s+nồi|mặt\s+nguyệt\s+của\s+6|6\s+màng|HE\s+TIẾT|Xuong\s+tran|Mom\s+vet|phần\s+đầu\s+tuy|đầu\s+tuy|đoạn\s+ngăn|bên\s+phai|phần\s+ba\s+trài|khoang\s+2,5)(?=[^\p{L}]|$)/iu;

const STRIP_PARENS_RE = /\([^()]{1,100}\)/g;
const LEADING_REPEATED_TITLE_RE = /^(\p{Lu}[\p{L}\-–]{1,23}(?:\s+[\p{L}\-–]{1,15}){0,3})\s+\1(?=\s|[,.;:]|$)/iu;

export function findOcrGibberishIssues(text, options = {}) {
  if (!text || typeof text !== 'string') return [];
  const { allowLowercaseStart = false } = options;
  const trimmed = text.trim();
  const issues = [];

  // 0a. Leading lowercase fragment (unless explicitly allowed for noun-phrase dictionary labels)
  if (!allowLowercaseStart && /^\p{Ll}/u.test(trimmed)) {
    issues.push('leading_lowercase_fragment');
  }

  // 0b. Repeated leading title/phrase (e.g. "Thân xương Thân xương có...")
  const repMatch = trimmed.match(LEADING_REPEATED_TITLE_RE);
  if (repMatch) {
    issues.push(`repeated_leading_title:${repMatch[1]}`);
  }

  // 1. Stray noise characters / unmatched OCR brackets / leading or trailing orphan numbers
  if (/[¦~^_|#€]|\[[0-9a-z]/i.test(text) || /\[[^\]]*$/.test(text)) {
    issues.push('stray_bracket_or_noise_char');
  }
  if (/^0\s+\(/.test(trimmed) || /\b(?:tĩnh|động)\s+\d\s+\p{Lu}/u.test(trimmed)) {
    issues.push('stray_ocr_digit');
  }
  if (/\s\d{2,3}$/.test(trimmed) && !/(?:cm|mm|m|g|kg|ml|Hz|thứ|đốt|C\d|T\d|L\d|S\d|–\d)\s*\d{0,3}$/i.test(trimmed)) {
    issues.push('trailing_orphan_page_number');
  }

  // 2. Broken mid-word period (excluding p.XX, tr.XX, H.XX, m., v.v., GMHS.vn)
  const sanitizedDots = text
    .replace(/\b(?:p|tr|H)\.\d+/gi, ' ')
    .replace(/\bv\.v\./gi, ' ')
    .replace(/\bGMHS\.vn/gi, ' ')
    .replace(/\bm\.\s+/gi, ' ');
  if (/\p{L}\.\p{Ll}/u.test(sanitizedDots) || /\bLồ\./i.test(sanitizedDots)) {
    issues.push('mid_word_period');
  }

  // Strip parenthetical English/Latin spans before Vietnamese word checks
  const viOnly = text.replace(STRIP_PARENS_RE, ' ');

  // 2b. Doubled adjacent function words (e.g. "phần phần", "mạch mạch treo"; allow valid "mạch mạc" = choroidal)
  const dblMatch = viOnly.match(/\b(phần|của|các)\s+\1\b|\bmạch\s+mạch(?!\s+mạc(?!\s+treo)\b)\b/iu);
  if (dblMatch) {
    issues.push(`doubled_word:${dblMatch[0]}`);
  }

  // 2c. Standalone lowercase "va" outside parens used as unaccented "và" between Vietnamese words
  if (/(?:^|\s)va\s+\p{L}/u.test(viOnly)) {
    issues.push('ocr_corrupted_word:va');
  }

  // 3. Digits attached to Vietnamese letters (excluding valid anatomical/citation codes)
  const tokens = viOnly.split(/[\s,;:/()\-–—]+/).filter(Boolean);
  for (const tok of tokens) {
    const cleanTok = tok.replace(/^[.“"']+|[.”"'.!?]+$/g, '');
    if (!cleanTok) continue;
    if (
      /[0-9]/.test(cleanTok) &&
      /\p{L}/u.test(cleanTok) &&
      !VALID_ALPHA_DIGIT_TOKEN.test(cleanTok)
    ) {
      issues.push(`digit_in_word:${cleanTok}`);
      break;
    }
  }

  // 4. Stray lone vowels (e.g. "ĩ", "ì", "ỉ", "ị", lowercase "i"; Roman "I" is valid)
  if (/(?:^|\s)[ĩìỉịi](?:\s|$|[.,;:])/.test(viOnly)) {
    issues.push('lone_vowel_token');
  }

  // 5. Malformed mixed-case ALL-CAPS word (e.g. "XƯƠNG BÁNH CHè")
  if (/(?:^|[^\p{L}])\p{Lu}{2,}\p{Ll}+(?=[^\p{L}]|$)/u.test(viOnly.replace(/\b(?:TA2|FMA|HMU)\b/g, ''))) {
    issues.push('malformed_mixed_caps');
  }

  // 6. Known Vietnamese Tesseract OCR corruptions / impossible consonant clusters
  const m = viOnly.match(SUSPECT_OCR_WORDS);
  if (m) {
    issues.push(`ocr_corrupted_word:${m[0].trim()}`);
  }

  // 7. Subtle diacritic corruptions outside parens
  const subtleMatch = viOnly.match(
    /(?:^|[^\p{L}])(?:nam\s+(?:thấp|cao)|nén\s+dày|thiêt\s+yêu|đời\s+sông|rât\s+nhiêu|cân\s+thiệt|ôn\s+định|nước\s+tiêu|bề\s+thận|sợi\s+trun)(?=[^\p{L}]|$)/iu,
  );
  if (subtleMatch) {
    issues.push(`ocr_corrupted_word:${subtleMatch[0].trim()}`);
  }

  return issues;
}

export function isCleanVietnameseText(text, options) {
  return findOcrGibberishIssues(text, options).length === 0;
}
