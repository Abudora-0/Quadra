/** Starter files. Java needs the class named after the file, so each takes the name. */
import { api } from '../api'
import { createEntry, findNode, openFile, project, report } from '../project.svelte'
import type { Language } from '../theme/themes'
import { ask } from '../ui/prompts.svelte'
import { parentOf, problemWith } from './actions'
import { mern } from './mern'

export const templateNames = ['Blank script', 'Class and main'] as const
export type Template = (typeof templateNames)[number]

type Source = (stem: string) => string
const lines = (...text: string[]) => `${text.join('\n')}\n`

const sources: Record<string, Partial<Record<Template, Source>>> = {
  Python: {
    'Blank script': () => lines('print("Hello, world!")'),
    'Class and main': () =>
      lines(
        'class Student:',
        '    def __init__(self, name, marks):',
        '        self.name = name',
        '        self.marks = marks',
        '',
        '    def average(self):',
        '        return sum(self.marks) / len(self.marks)',
        '',
        '',
        'def main():',
        '    student = Student("Asha", [82, 91, 78])',
        '    print(f"{student.name}: {student.average():.1f}")',
        '',
        '',
        'if __name__ == "__main__":',
        '    main()',
      ),
  },
  C: {
    'Blank script': () =>
      lines('#include <stdio.h>', '', 'int main(void) {', '    printf("Hello, world!\\n");', '    return 0;', '}'),
  },
  'C++': {
    'Blank script': () =>
      lines('#include <iostream>', '', 'int main() {', '    std::cout << "Hello, world!" << std::endl;', '    return 0;', '}'),
    'Class and main': () =>
      lines(
        '#include <iomanip>',
        '#include <iostream>',
        '#include <string>',
        '#include <vector>',
        '',
        'class Student {',
        'public:',
        '    Student(std::string name, std::vector<int> marks) : name(name), marks(marks) {}',
        '',
        '    double average() const {',
        '        double total = 0;',
        '        for (int mark : marks) total += mark;',
        '        return total / marks.size();',
        '    }',
        '',
        '    std::string name;',
        '',
        'private:',
        '    std::vector<int> marks;',
        '};',
        '',
        'int main() {',
        '    Student student("Asha", {82, 91, 78});',
        '    std::cout << student.name << ": " << std::fixed << std::setprecision(1) << student.average() << std::endl;',
        '    return 0;',
        '}',
      ),
  },
  'C#': {
    'Blank script': () => lines('Console.WriteLine("Hello, world!");'),
    'Class and main': () =>
      lines(
        'class Student(string name, int[] marks)',
        '{',
        '    public string Name => name;',
        '    public double Average() => marks.Average();',
        '}',
        '',
        'class Program',
        '{',
        '    static void Main()',
        '    {',
        '        var student = new Student("Asha", [82, 91, 78]);',
        '        Console.WriteLine($"{student.Name}: {student.Average():F1}");',
        '    }',
        '}',
      ),
  },
  Java: {
    'Blank script': (stem) =>
      lines(
        `public class ${stem} {`,
        '    public static void main(String[] args) {',
        '        System.out.println("Hello, world!");',
        '    }',
        '}',
      ),
    'Class and main': (stem) =>
      lines(
        `public class ${stem} {`,
        '    private final String name;',
        '    private final int[] marks;',
        '',
        `    ${stem}(String name, int[] marks) {`,
        '        this.name = name;',
        '        this.marks = marks;',
        '    }',
        '',
        '    double average() {',
        '        double total = 0;',
        '        for (int mark : marks) total += mark;',
        '        return total / marks.length;',
        '    }',
        '',
        '    public static void main(String[] args) {',
        `        ${stem} student = new ${stem}("Asha", new int[] {82, 91, 78});`,
        '        System.out.printf("%s: %.1f%n", student.name, student.average());',
        '    }',
        '}',
      ),
  },
  JavaScript: {
    'Blank script': () => lines("console.log('Hello, world!')"),
    'Class and main': () =>
      lines(
        'class Student {',
        '  constructor(name, marks) {',
        '    this.name = name',
        '    this.marks = marks',
        '  }',
        '',
        '  average() {',
        '    return this.marks.reduce((total, mark) => total + mark, 0) / this.marks.length',
        '  }',
        '}',
        '',
        'function main() {',
        "  const student = new Student('Asha', [82, 91, 78])",
        '  console.log(`${student.name}: ${student.average().toFixed(1)}`)',
        '}',
        '',
        'main()',
      ),
  },
  TypeScript: {
    'Blank script': () => lines("const name: string = 'world'", 'console.log(`Hello, ${name}!`)'),
    'Class and main': () =>
      lines(
        'class Student {',
        '  name: string',
        '  marks: number[]',
        '',
        '  constructor(name: string, marks: number[]) {',
        '    this.name = name',
        '    this.marks = marks',
        '  }',
        '',
        '  average(): number {',
        '    return this.marks.reduce((total, mark) => total + mark, 0) / this.marks.length',
        '  }',
        '}',
        '',
        'function main(): void {',
        "  const student = new Student('Asha', [82, 91, 78])",
        '  console.log(`${student.name}: ${student.average().toFixed(1)}`)',
        '}',
        '',
        'main()',
      ),
  },
  PHP: {
    'Blank script': () => lines('<?php', '', 'echo "Hello, world!\\n";'),
    'Class and main': () =>
      lines(
        '<?php',
        '',
        'class Student',
        '{',
        '    public function __construct(public string $name, private array $marks) {}',
        '',
        '    public function average(): float',
        '    {',
        '        return array_sum($this->marks) / count($this->marks);',
        '    }',
        '}',
        '',
        '$student = new Student("Asha", [82, 91, 78]);',
        'printf("%s: %.1f\\n", $student->name, $student->average());',
      ),
  },
  HTML: {
    'Blank script': () =>
      lines(
        '<!doctype html>',
        '<html lang="en">',
        '  <head>',
        '    <meta charset="utf-8">',
        '    <title>My page</title>',
        '  </head>',
        '  <body>',
        '    <h1>Hello, world!</h1>',
        '  </body>',
        '</html>',
      ),
  },
}

export const templatesFor = (language: Language) => templateNames.filter((name) => sources[language.name]?.[name])

/** grades.py, or grades2.py when that is taken. */
function freeName(folder: string, file: string) {
  const dot = file.lastIndexOf('.')
  let name = file
  for (let n = 2; findNode(folder ? `${folder}/${name}` : name); n++) {
    name = `${file.slice(0, dot)}${n}${file.slice(dot)}`
  }
  return name
}

export function newFromTemplate(language: Language, template: Template) {
  const source = sources[language.name]?.[template]
  if (!source || !project.root) {
    report('Open a project folder first.')
    return
  }
  const folder = project.active ? parentOf(project.active) : ''
  ask({
    title: `New ${language.name} file`,
    text: folder ? `${template}, inside ${folder}` : template,
    value: freeName(folder, language.file),
    confirm: 'Create',
    submit: async (name) => {
      const problem = problemWith(name)
      if (problem) return problem
      const stem = name.split('/').pop()!.replace(/\.[^.]*$/, '')
      await createEntry(folder ? `${folder}/${name}` : name, false, source(stem))
    },
  })
}

const website: Record<string, string> = {
  'style.css': lines(
    'body {',
    '  margin: 0;',
    '  min-height: 100vh;',
    '  display: grid;',
    '  place-items: center;',
    '  font-family: "Segoe UI", sans-serif;',
    '  background: #f4f4f5;',
    '  color: #1f2023;',
    '}',
    '',
    '.card {',
    '  width: min(380px, 90vw);',
    '  box-sizing: border-box;',
    '  padding: 28px;',
    '  border: 1px solid #e1e2e5;',
    '  border-radius: 20px;',
    '  background: #fff;',
    '}',
    '',
    '.average {',
    '  font-size: 64px;',
    '  font-weight: 700;',
    '  margin: 8px 0 18px;',
    '}',
    '',
    'li {',
    '  display: flex;',
    '  justify-content: space-between;',
    '  padding: 6px 0;',
    '}',
    '',
    'ul {',
    '  list-style: none;',
    '  margin: 0;',
    '  padding: 0;',
    '}',
  ),
  'app.js': lines(
    'const students = [',
    "  { name: 'Sara', mark: 83 },",
    "  { name: 'Omar', mark: 74 },",
    ']',
    '',
    'const average = students.reduce((sum, s) => sum + s.mark, 0) / students.length',
    "document.querySelector('#average').textContent = average.toFixed(1)",
    '',
    'for (const student of students) {',
    "  const row = document.createElement('li')",
    '  row.textContent = student.name',
    "  row.append(Object.assign(document.createElement('strong'), { textContent: student.mark }))",
    "  document.querySelector('#students').append(row)",
    '}',
    '',
    "console.log('average computed:', average.toFixed(1))",
  ),
  // Last, so it is the file left open
  'index.html': lines(
    '<!doctype html>',
    '<html lang="en">',
    '  <head>',
    '    <meta charset="utf-8">',
    '    <meta name="viewport" content="width=device-width, initial-scale=1">',
    '    <title>Class average</title>',
    '    <link rel="stylesheet" href="style.css">',
    '  </head>',
    '  <body>',
    '    <main class="card">',
    '      <h1>Class average</h1>',
    '      <p class="average" id="average"></p>',
    '      <ul id="students"></ul>',
    '    </main>',
    '    <script src="app.js"></script>',
    '  </body>',
    '</html>',
  ),
}

/** Write a set of files and open the last one. `folder` is tried first, then folder2 and so on. */
async function createFiles(files: Record<string, string>, folder: (n: number) => string) {
  if (!project.root) return
  try {
    let n = 1
    while (Object.keys(files).some((name) => findNode(folder(n) + name))) n++
    for (const [name, text] of Object.entries(files)) {
      const path = folder(n) + name
      // Hidden in the tree, so writing it must not open a tab
      if (name.startsWith('.')) {
        await api.createEntry(project.root, path, false)
        await api.writeFile(project.root, path, { text, bom: false, crlf: false })
      } else await createEntry(path, false, text)
    }
    await openFile(folder(n) + Object.keys(files).at(-1))
  } catch (error) {
    report(error)
  }
}

/** From an extension, in a folder named after it */
export function createFromExtension(name: string, files: Record<string, string>) {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'template'
  return createFiles(files, (n) => (n === 1 ? `${slug}/` : `${slug}${n}/`))
}

/** A small page to start from, in its own folder if the project already has one. */
export const createWebsite = () => createFiles(website, (n) => ['', 'website/'][n - 1] ?? `website${n - 1}/`)

/** Always in a folder of its own, as it brings a package.json */
export const createMern = () => createFiles(mern, (n) => (n === 1 ? 'mern-app/' : `mern-app${n}/`))
