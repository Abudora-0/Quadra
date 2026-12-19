// Accent colours are the ones in the app's themes.ts.

const lines = (...text) => text.join('\n')

const RESULT = ['Asha    91.7  A', 'Daniel  74.7  B', 'Omar    65.0  C']

const languages = [
  {
    name: 'Python', icon: 'python', file: 'grades.py', command: 'python grades.py', pack: 'Python pack, 33 MB download',
    accent: '#7BE08A',
    code: lines(
      'marks = {',
      '    "Asha": [92, 88, 95],',
      '    "Daniel": [74, 81, 69],',
      '    "Omar": [66, 71, 58],',
      '}',
      '',
      'def grade(score):',
      '    return "A" if score >= 85 else "B" if score >= 70 else "C"',
      '',
      'for name, scores in marks.items():',
      '    average = sum(scores) / len(scores)',
      '    print(f"{name:<8}{average:.1f}  {grade(average)}")',
    ),
  },
  {
    name: 'C', icon: 'c', file: 'grades.c', command: 'gcc grades.c -o grades && grades', pack: 'GCC pack, 99 MB download',
    accent: '#6EB1FF',
    code: lines(
      '#include <stdio.h>',
      '',
      'int main(void) {',
      '    const char *names[] = {"Asha", "Daniel", "Omar"};',
      '    int marks[][3] = {{92, 88, 95}, {74, 81, 69}, {66, 71, 58}};',
      '',
      '    for (int i = 0; i < 3; i++) {',
      '        double average = (marks[i][0] + marks[i][1] + marks[i][2]) / 3.0;',
      "        char grade = average >= 85 ? 'A' : average >= 70 ? 'B' : 'C';",
      '        printf("%-8s%.1f  %c\\n", names[i], average, grade);',
      '    }',
      '    return 0;',
      '}',
    ),
  },
  {
    name: 'C++', icon: 'cplusplus', file: 'grades.cpp', command: 'g++ grades.cpp -o grades && grades', pack: 'GCC pack, shared with C',
    accent: '#6C8CFF',
    code: lines(
      '#include <cstdio>',
      '#include <string>',
      '#include <vector>',
      '',
      'struct Student { std::string name; std::vector<int> marks; };',
      '',
      'int main() {',
      '    std::vector<Student> students = {',
      '        {"Asha", {92, 88, 95}}, {"Daniel", {74, 81, 69}}, {"Omar", {66, 71, 58}}};',
      '',
      '    for (const auto &s : students) {',
      '        double average = 0;',
      '        for (int mark : s.marks) average += mark / 3.0;',
      "        char grade = average >= 85 ? 'A' : average >= 70 ? 'B' : 'C';",
      '        std::printf("%-8s%.1f  %c\\n", s.name.c_str(), average, grade);',
      '    }',
      '}',
    ),
  },
  {
    name: 'C#', icon: 'csharp', file: 'Grades.cs', command: 'dotnet run Grades.cs', pack: '.NET SDK pack, 304 MB download',
    accent: '#B48CFF',
    code: lines(
      'var marks = new Dictionary<string, int[]> {',
      '    ["Asha"] = [92, 88, 95],',
      '    ["Daniel"] = [74, 81, 69],',
      '    ["Omar"] = [66, 71, 58],',
      '};',
      '',
      'foreach (var (name, scores) in marks)',
      '{',
      '    var average = scores.Average();',
      "    var grade = average >= 85 ? 'A' : average >= 70 ? 'B' : 'C';",
      '    Console.WriteLine($"{name,-8}{average:F1}  {grade}");',
      '}',
    ),
  },
  {
    name: 'Java', icon: 'java', file: 'Grades.java', command: 'javac Grades.java && java Grades', pack: 'JDK pack, 205 MB download',
    accent: '#FF7A6B',
    code: lines(
      'public class Grades {',
      '    public static void main(String[] args) {',
      '        String[] names = {"Asha", "Daniel", "Omar"};',
      '        int[][] marks = {{92, 88, 95}, {74, 81, 69}, {66, 71, 58}};',
      '',
      '        for (int i = 0; i < names.length; i++) {',
      '            double average = 0;',
      '            for (int mark : marks[i]) average += mark / 3.0;',
      "            char grade = average >= 85 ? 'A' : average >= 70 ? 'B' : 'C';",
      '            System.out.printf("%-8s%.1f  %c%n", names[i], average, grade);',
      '        }',
      '    }',
      '}',
    ),
  },
  {
    name: 'JavaScript', icon: 'javascript', file: 'grades.js', command: 'node grades.js', pack: 'Node pack, 41 MB download',
    accent: '#F5D547',
    code: lines(
      'const marks = {',
      '  Asha: [92, 88, 95],',
      '  Daniel: [74, 81, 69],',
      '  Omar: [66, 71, 58],',
      '}',
      '',
      'for (const [name, scores] of Object.entries(marks)) {',
      '  const average = scores.reduce((a, b) => a + b) / scores.length',
      "  const grade = average >= 85 ? 'A' : average >= 70 ? 'B' : 'C'",
      '  console.log(`${name.padEnd(8)}${average.toFixed(1)}  ${grade}`)',
      '}',
    ),
  },
  {
    name: 'TypeScript', icon: 'typescript', file: 'grades.ts', command: 'tsc grades.ts && node grades.js', pack: 'Node and TypeScript packs, 52 MB',
    accent: '#35B6F2',
    code: lines(
      'type Student = { name: string; scores: number[] }',
      '',
      'const students: Student[] = [',
      "  { name: 'Asha', scores: [92, 88, 95] },",
      "  { name: 'Daniel', scores: [74, 81, 69] },",
      "  { name: 'Omar', scores: [66, 71, 58] },",
      ']',
      '',
      'for (const { name, scores } of students) {',
      '  const average = scores.reduce((a, b) => a + b) / scores.length',
      "  const grade = average >= 85 ? 'A' : average >= 70 ? 'B' : 'C'",
      '  console.log(`${name.padEnd(8)}${average.toFixed(1)}  ${grade}`)',
      '}',
    ),
  },
  {
    name: 'PHP', icon: 'php', file: 'grades.php', command: 'php grades.php', pack: 'PHP pack, 34 MB download',
    accent: '#8E96FF',
    code: lines(
      '<?php',
      '$marks = [',
      "    'Asha' => [92, 88, 95],",
      "    'Daniel' => [74, 81, 69],",
      "    'Omar' => [66, 71, 58],",
      '];',
      '',
      'foreach ($marks as $name => $scores) {',
      '    $average = array_sum($scores) / count($scores);',
      "    $grade = $average >= 85 ? 'A' : ($average >= 70 ? 'B' : 'C');",
      '    printf("%-8s%.1f  %s\\n", $name, $average, $grade);',
      '}',
    ),
  },
  {
    name: 'HTML', icon: 'html5', file: 'index.html', command: 'Live preview', pack: 'Built in, no pack needed',
    accent: '#FF8A5C',
    code: lines(
      '<!doctype html>',
      '<main class="card">',
      '  <h1>Class average</h1>',
      '  <p id="average"></p>',
      '</main>',
      '',
      '<script>',
      '  const scores = [91.7, 74.7, 65.0]',
      '  const total = scores.reduce((a, b) => a + b)',
      "  document.querySelector('#average').textContent =",
      '    (total / scores.length).toFixed(1)',
      '</script>',
    ),
  },
]

const $ = (id) => document.getElementById(id)

const escape = (text) => text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])

// Just enough colouring for these short samples: the first group that matches wins.
const TOKEN = new RegExp(
  [
    /(?<c>\/\/[^\n]*)/,
    /(?<s>f?"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`[^`]*`|<(?:stdio\.h|cstdio|string|vector)>)/,
    /(?<k>\b(?:def|for|in|if|else|return|const|var|public|class|static|void|int|double|char|struct|auto|foreach|type|new|of|as)\b|#include|<\?php|<\/?[a-z!][\w]*|>)/,
    /(?<y>\b(?:String|Student|Dictionary|Console|System|Object|std|string|number)\b)/,
    /(?<f>\b[A-Za-z_]\w*(?=\())/,
    /(?<n>\b\d+(?:\.\d+)?\b)/,
  ].map((part) => part.source).join('|'),
  'g',
)

function paint(source, html) {
  let out = ''
  let from = 0
  // A ">" is a tag end only in markup, anywhere else it is an operator
  for (const match of source.matchAll(TOKEN)) {
    const [kind, text] = Object.entries(match.groups).find(([, value]) => value !== undefined)
    if (text === '>' && !html) continue
    out += escape(source.slice(from, match.index)) + `<span class="${kind}">${escape(text)}</span>`
    from = match.index + text.length
  }
  return out + escape(source.slice(from))
}

const numbered = (language) =>
  language.code.split('\n').map((line) => `<span class="line">${paint(line, language.name === 'HTML')}</span>`).join('')

let current = languages[0]
let timers = []

function print(html) {
  $('output').insertAdjacentHTML('beforeend', html)
}

function run(animate) {
  timers.forEach(clearTimeout)
  $('output').innerHTML = `<div class="cmd">$ ${escape(current.command)}</div>`
  const rows = current.name === 'HTML'
    ? ['<div class="page">Class average<strong>77.1</strong></div>']
    : [...RESULT.map((row) => `<div>${row}</div>`), '<div class="done">Finished, exit code 0</div>']
  if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return rows.forEach(print)
  timers = rows.map((row, i) => setTimeout(print, 320 + i * 110, row))
}

function choose(language) {
  current = language
  const root = document.documentElement.style
  root.setProperty('--accent', language.accent)

  for (const chip of $('chips').children) chip.setAttribute('aria-pressed', chip.textContent === language.name)
  $('file').textContent = $('sheet-file').textContent = language.file
  $('pack').textContent = language.pack
  $('code').innerHTML = $('sheet-code').innerHTML = numbered(language)
  $('code').scrollTop = 0
  $('sheet-output').textContent = language.name === 'HTML'
    ? 'Class average\n77.1'
    : [`$ ${language.command}`, ...RESULT].join('\n')
  $('theme-name').textContent = `${language.name} theme`
  run(false)
}

// One colour line drawings of the language logos, as in the app
const LOGOS = {
  "python": "<g fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\"> <path stroke=\"currentColor\" d=\"M8.5 5.5h-3m6 0V3c0-.8-.7-1.5-1.5-1.5H7c-.8 0-1.5.7-1.5 1.5v2.5H3c-.8 0-1.5.7-1.5 1.5v2c0 .8.7 1.5 1.48 1.5\" /> <path stroke=\"currentColor\" d=\"M10.5 10.5h-3m-3 0V13c0 .8.7 1.5 1.5 1.5h3c.8 0 1.5-.7 1.5-1.5v-2.5H13c.8 0 1.5-.7 1.5-1.5V7c0-.8-.7-1.5-1.48-1.5H11.5c0 1.5 0 2-1 2h-2\" /> <path stroke=\"currentColor\" d=\"M2.98 10.5H4.5c0-1.5 0-2 1-2h2M7.5 3.5v0\" /> <path stroke=\"currentColor\" d=\"m 8.5,12.5 v 0\" /> </g>",
  "c": "<path fill=\"none\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" d=\"m 4.0559072,12.951629 c 2.7459832,2.734744 7.1981158,2.734744 9.9441188,0 l -1.789955,-1.782586 c -1.75742,1.750224 -4.6067879,1.750224 -6.3642294,0 -1.7574416,-1.7502236 -1.7574416,-4.587893 0,-6.338097 1.7574415,-1.750224 4.6068094,-1.750224 6.3642294,0 l 0.894977,-0.8912929 0.894978,-0.891293 c -2.746003,-2.73472867 -7.1981359,-2.73472867 -9.944119,0 -2.7459858,2.7347089 -2.7459858,7.1685599 2e-7,9.9032689 z\" clip-rule=\"evenodd\" />",
  "cplusplus": "<path fill=\"none\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" d=\"m 2.5559121,12.951629 c 2.7459832,2.734744 7.1981158,2.734744 9.9441189,0 l -1.789955,-1.782586 c -1.7574201,1.750224 -4.606788,1.750224 -6.3642295,0 -1.7574416,-1.7502236 -1.7574416,-4.587893 0,-6.338097 1.7574415,-1.750224 4.6068094,-1.750224 6.3642295,0 l 0.894977,-0.8912929 0.894978,-0.891293 c -2.7460031,-2.73472867 -7.198136,-2.73472867 -9.9441191,0 -2.74598585,2.7347089 -2.74598585,7.1685599 2e-7,9.9032689 z\" clip-rule=\"evenodd\" /> <path fill=\"none\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" d=\"M7.5 6v4M5.513524 7.9999996H9.51304M13.486476 5.9999996v4M11.5 7.9999992h3.999516\" />",
  "csharp": "<path fill=\"none\" stroke=\"currentColor\" d=\"m 6.665625,1.0107144 c 0.54375,0.090628 0.9125,0.6062693 0.821875,1.1500367 L 7.18125,3.9983098 h 2.971875 L 10.5125,1.8326156 c 0.09063,-0.5437673 0.60625,-0.9125291 1.15,-0.8219012 0.54375,0.090628 0.9125,0.6062693 0.821875,1.1500367 L 12.18125,3.9983098 H 14 c 0.553125,0 1,0.4468892 1,1.0000319 0,0.5531426 -0.446875,1.0000319 -1,1.0000319 H 11.846875 L 11.18125,9.9985013 H 13 c 0.553125,0 1,0.4468897 1,1.0000317 0,0.553143 -0.446875,1.000032 -1,1.000032 H 10.846875 L 10.4875,14.164259 c -0.09063,0.543768 -0.60625,0.912529 -1.15,0.821902 -0.54375,-0.09063 -0.9125,-0.60627 -0.821875,-1.150037 l 0.30625,-1.834434 h -2.975 L 5.4875,14.167384 c -0.090625,0.543768 -0.60625,0.91253 -1.15,0.821902 C 3.79375,14.898658 3.425,14.383016 3.515625,13.839249 L 3.81875,11.998565 H 2 c -0.553125,0 -1,-0.446889 -1,-1.000032 C 1,10.445391 1.446875,9.9985013 2,9.9985013 H 4.153125 L 4.81875,5.9983736 H 3 c -0.553125,0 -1,-0.4468893 -1,-1.0000319 C 2,4.445199 2.446875,3.9983098 3,3.9983098 H 5.153125 L 5.5125,1.8326156 C 5.603125,1.2888483 6.11875,0.9200865 6.6625,1.0107144 Z M 6.846875,5.9983736 6.18125,9.9985013 H 9.153125 L 9.81875,5.9983736 Z\" />",
  "java": "<path d=\"M3.5 7.5h7.2v3.2a3 3 0 01-3 3H6.5a3 3 0 01-3-3zM10.700 8.500h.8a1.600 1.600 0 010 3.200h-.8M2.500 14.500h9.400M6 2c-1.300 1 1.300 2 0 3.200M8.800 2.500c-1 .8 1 1.600 0 2.600\"/>",
  "javascript": "<g fill=\"none\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\"> <path d=\"M4.5 11c0 .828427.6715729 1.5 1.5 1.5.8284271 0 1.5-.671573 1.5-1.5V7.5M12.5 8.75C12.5 8.05964406 11.9627417 7.5 11.3 7.5L10.7 7.5C10.0372583 7.5 9.5 8.05964406 9.5 8.75 9.5 9.44035594 10.0372583 10 10.7 10L11.3 10C11.9627417 10 12.5 10.5596441 12.5 11.25 12.5 11.9403559 11.9627417 12.5 11.3 12.5L10.7 12.5C10.0372583 12.5 9.5 11.9403559 9.5 11.25\" /> <path d=\"m 4,1.5 h 8 c 1.385,0 2.5,1.115 2.5,2.5 v 8 c 0,1.385 -1.115,2.5 -2.5,2.5 H 4 C 2.615,14.5 1.5,13.385 1.5,12 V 4 C 1.5,2.615 2.615,1.5 4,1.5 Z\" /> </g>",
  "typescript": "<g fill=\"none\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\"> <path d=\"M4 1.5h8A2.5 2.5 0 0114.5 4v8a2.5 2.5 0 01-2.5 2.5H4A2.5 2.5 0 011.5 12V4A2.5 2.5 0 014 1.5\" /> <path d=\"M12.5 8.75c0-.69-.54-1.25-1.2-1.25h-.6c-.66 0-1.2.56-1.2 1.25S10.04 10 10.7 10h.6c.66 0 1.2.56 1.2 1.25s-.54 1.25-1.2 1.25h-.6c-.66 0-1.2-.56-1.2-1.25m-3-3.75v5M5 7.5h3\" /> </g>",
  "php": "<path fill=\"none\" stroke=\"currentColor\" stroke-linecap=\"round\" stroke-linejoin=\"round\" d=\"M0.5,12.5 L0.5,13.24 C0.5,14 1.27360724,14.5 2,14.5 C2.9375516,14.5 3.5,14 3.5,13.2445661 L3.5,6.00089968 C3.5,4.28551107 4.99401107,2.52263547 7.14960413,2.5 C9.49387886,2.5 11,4.0579782 11,5.5 C11.1657296,8.48962302 9.57820404,9.63684469 7.49621582,10.5 L7.49621582,14.5 L15.4979764,14.5 L15.4979764,9 C15.5394484,8.36478228 14.9387379,7.15595371 14.1308258,6.5 C13.1942239,5.80827275 12.0584852,5.50253264 11,5.5 M11.5,14.5 L11.5,11.5 M6,6.5 C6.27614237,6.5 6.5,6.27614237 6.5,6 C6.5,5.72385763 6.27614237,5.5 6,5.5 C5.72385763,5.5 5.5,5.72385763 5.5,6 C5.5,6.27614237 5.72385763,6.5 6,6.5 Z\" />",
  "html5": "<g fill=\"none\" stroke-linecap=\"round\" stroke-linejoin=\"round\"> <path stroke=\"currentColor\" d=\"M1.5 1.5h13L13 13l-5 2-5-2z\" /> <path stroke=\"currentColor\" d=\"M11 4.5H5l.25 3h5.5l-.25 3-2.5 1-2.5-1-.08-1\" /> </g>"
}

for (const language of languages) {
  const chip = document.createElement('button')
  chip.type = 'button'
  chip.textContent = language.name
  chip.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${LOGOS[language.icon]}</svg>`)
  chip.onclick = () => choose(language)
  $('chips').append(chip)
}
$('run').onclick = () => run(true)

// Show Python but keep the page's own accent until a language is picked
$('chips').firstChild.setAttribute('aria-pressed', 'true')
$('code').innerHTML = $('sheet-code').innerHTML = numbered(current)
$('sheet-output').textContent = [`$ ${current.command}`, ...RESULT].join('\n')
run(false)

// Download sizes in MB, from the app's pack list
const packs = [
  ['Python', 33, true],
  ['C and C++', 99],
  ['C#', 304],
  ['Java', 205],
  ['JavaScript', 41],
  ['TypeScript', 10],
  ['PHP', 34],
  ['MySQL (MariaDB)', 99],
  ['MongoDB', 874],
]
const APP_MB = 7
const largest = Math.max(...packs.map(([, mb]) => mb))

$('packs').innerHTML = packs
  .map(([name, mb, on]) => `<li><label>
    <input type="checkbox" value="${mb}" ${on ? 'checked' : ''}>
    <span>${name}</span>
    <span class="scale" aria-hidden="true"><i style="width:${(mb / largest) * 100}%"></i></span>
    <span class="mb">${mb} MB</span>
  </label></li>`)
  .join('')

function addUp() {
  const picked = [...$('packs').querySelectorAll('input:checked')]
  const total = picked.reduce((sum, box) => sum + Number(box.value), APP_MB)
  $('total').textContent = total < 1000 ? `${total} MB` : `${(total / 1000).toFixed(1)} GB`
  $('total-note').textContent = picked.length
    ? `Quadra and ${picked.length} ${picked.length === 1 ? 'pack' : 'packs'}, to download`
    : 'Quadra on its own, with SQLite, diagrams and live preview'
}
$('packs').onchange = addUp
addUp()

// Light the logo tile of the tool in the middle of the screen
const marks = document.querySelectorAll('.mark a')
const watcher = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue
      for (const mark of marks) mark.setAttribute('aria-current', mark.className === entry.target.dataset.tool)
    }
  },
  { rootMargin: '-45% 0px -45% 0px' },
)
marks[0].setAttribute('aria-current', 'true')
for (const article of document.querySelectorAll('.stack article')) watcher.observe(article)
