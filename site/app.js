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

for (const language of languages) {
  const chip = document.createElement('button')
  chip.type = 'button'
  chip.textContent = language.name
  chip.insertAdjacentHTML('afterbegin', `<img src="img/lang/${language.icon}-original.svg" alt="">`)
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
