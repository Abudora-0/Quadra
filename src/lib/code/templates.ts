/** Starter files. Java needs the class named after the file, so each takes the name. */
import { createEntry, findNode, project, report } from '../project.svelte'
import type { Language } from '../theme/themes'
import { ask } from '../ui/prompts.svelte'
import { parentOf, problemWith } from './actions'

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
