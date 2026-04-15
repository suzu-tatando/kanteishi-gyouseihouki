// Extract allQ and theme-card metadata from each HTML file
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const srcDir = path.resolve(__dirname, '..', '問題');
const outFile = path.resolve(__dirname, 'data.js');

const files = fs.readdirSync(srcDir).filter(f => f.endsWith('.html')).sort();

// Map filename -> short subject key
const subjects = [];

function parseFile(file) {
  const content = fs.readFileSync(path.join(srcDir, file), 'utf8');

  // Find the JS body of allQ = {...};
  const m = content.match(/const\s+allQ\s*=\s*(\{[\s\S]*?\n\})\s*;/);
  if (!m) throw new Error('allQ not found in ' + file);
  const jsLiteral = m[1];

  // Extract theme cards: startQuiz('KEY') -> name & icon
  const themeCards = [];
  const re = /<div class="theme-card(?: theme-all)?"[^>]*onclick="startQuiz\('([^']+)'\)"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/g;
  let mm;
  while ((mm = re.exec(content)) !== null) {
    const key = mm[1];
    if (key === 'ALL') continue;
    const inner = mm[2];
    const iconMatch = inner.match(/theme-icon[^>]*>([^<]+)</);
    const nameMatch = inner.match(/theme-name[^>]*>([^<]+)</);
    themeCards.push({
      key,
      icon: iconMatch ? iconMatch[1].trim() : '',
      name: nameMatch ? nameMatch[1].trim() : key
    });
  }

  // Safely eval the JS literal in an isolated context
  const ctx = {};
  vm.createContext(ctx);
  const allQ = vm.runInContext('(' + jsLiteral + ')', ctx);

  // Extract title
  const titleMatch = content.match(/<title>([^<]+)<\/title>/);
  const title = titleMatch ? titleMatch[1].trim() : file.replace('.html', '');

  return { file, title, themeCards, allQ };
}

const result = {};
let totalQ = 0;

for (const file of files) {
  const parsed = parseFile(file);
  // Build subject id from filename
  const subjectId = 'S' + (subjects.length + 1);
  subjects.push({ id: subjectId, file: parsed.file, title: parsed.title });

  const themes = [];
  for (const tc of parsed.themeCards) {
    const questions = parsed.allQ[tc.key];
    if (!Array.isArray(questions)) continue;
    // Filter out multiple-choice type questions for now (only 2 exist)
    const ox = questions.filter(q => q.type !== 'choice').map(q => ({
      q: q.q, a: q.a, y: q.y || '', exp: q.exp || ''
    }));
    if (ox.length === 0) continue;
    themes.push({
      themeKey: tc.key,
      icon: tc.icon,
      name: tc.name,
      questions: ox
    });
    totalQ += ox.length;
  }

  result[subjectId] = {
    title: parsed.title,
    file: parsed.file,
    themes
  };
}

// Write as a JS file so it works from file:// (no fetch CORS issues)
const js = 'const QUIZ_DATA = ' + JSON.stringify(result, null, 2) + ';\n';
fs.writeFileSync(outFile, js);

console.log('Files processed:', files.length);
console.log('Total questions:', totalQ);
console.log('Subjects:');
for (const sid of Object.keys(result)) {
  const r = result[sid];
  const cnt = r.themes.reduce((s, t) => s + t.questions.length, 0);
  console.log(`  ${sid}: ${r.title} (${r.themes.length} themes, ${cnt} questions)`);
}
