/** Practice exercises. A program is checked by running it with input and comparing what it prints. */

export type Lang = 'py' | 'js' | 'ts' | 'c' | 'cpp' | 'cs' | 'java' | 'php'

export interface Test {
  input: string
  expected: string
}

/** What a program has to read first, one item for each line of input */
export type Read =
  | { kind: 'line'; name: string }
  | { kind: 'int'; name: string }
  | { kind: 'numbers'; name: string }

export interface Exercise {
  id: string
  title: string
  level: 'Beginner' | 'Easy' | 'Medium'
  /** What to write, one paragraph for each entry */
  text: string[]
  hint: string
  tests: Test[]
  /** The starter reads these for the student */
  read: Read[]
  /** The comment at the top of the starter */
  task: string
  /** A last note for the starter, for input that does not fit one line each */
  then?: string
}

export interface PracticeLang {
  id: Lang
  /** The language's name in the rest of the app */
  name: string
  extension: string
  /** Packs the program needs, one of them missing means it cannot run */
  packs: string[]
}

export const LANGS: PracticeLang[] = [
  { id: 'py', name: 'Python', extension: 'py', packs: ['python'] },
  { id: 'js', name: 'JavaScript', extension: 'js', packs: ['node'] },
  { id: 'ts', name: 'TypeScript', extension: 'ts', packs: ['node', 'typescript'] },
  { id: 'c', name: 'C', extension: 'c', packs: ['gcc'] },
  { id: 'cpp', name: 'C++', extension: 'cpp', packs: ['gcc'] },
  { id: 'cs', name: 'C#', extension: 'cs', packs: ['dotnet'] },
  { id: 'java', name: 'Java', extension: 'java', packs: ['jdk'] },
  { id: 'php', name: 'PHP', extension: 'php', packs: ['php'] },
]

const test = (input: string | number | (string | number)[], expected: string | number | (string | number)[]): Test => {
  const text = (value: typeof input) => (Array.isArray(value) ? value.join('\n') : String(value))
  return { input: `${text(input)}\n`, expected: text(expected) }
}

const fizz = (n: number) =>
  Array.from({ length: n }, (_, i) => {
    const k = i + 1
    return k % 15 === 0 ? 'FizzBuzz' : k % 3 === 0 ? 'Fizz' : k % 5 === 0 ? 'Buzz' : k
  })

const fibonacci = (n: number) => {
  const out = [0, 1]
  while (out.length < n) out.push(out[out.length - 1] + out[out.length - 2])
  return out.slice(0, n).join(' ')
}

const table = (n: number) => Array.from({ length: 10 }, (_, i) => `${n} x ${i + 1} = ${n * (i + 1)}`)

export const exercises: Exercise[] = [
  {
    id: 'hello-name',
    title: 'Say hello',
    level: 'Beginner',
    text: ['Read a name and print Hello, followed by the name and an exclamation mark.'],
    hint: 'The name is already read for you. Print three pieces joined together: Hello and a comma, the name, then the exclamation mark.',
    read: [{ kind: 'line', name: 'name' }],
    task: 'Read a name and greet it',
    tests: [test('Ann', 'Hello, Ann!'), test('Ravi Kumar', 'Hello, Ravi Kumar!'), test('Zoe', 'Hello, Zoe!')],
  },
  {
    id: 'sum-two',
    title: 'Add two numbers',
    level: 'Beginner',
    text: ['Two whole numbers are given, each on its own line. Print their sum.'],
    hint: 'Both numbers are already read for you. Add them with + and print the result.',
    read: [{ kind: 'int', name: 'a' }, { kind: 'int', name: 'b' }],
    task: 'Print the sum of the two numbers',
    tests: [test([3, 4], 7), test([-5, 12], 7), test([100, 250], 350), test([0, 0], 0)],
  },
  {
    id: 'even-odd',
    title: 'Even or odd',
    level: 'Beginner',
    text: ['Read a whole number. Print Even if it divides by 2 with nothing left over, otherwise print Odd.'],
    hint: 'The remainder operator % gives what is left over: 7 % 2 is 1.',
    read: [{ kind: 'int', name: 'n' }],
    task: 'Print Even or Odd',
    tests: [test(4, 'Even'), test(7, 'Odd'), test(0, 'Even'), test(-3, 'Odd')],
  },
  {
    id: 'largest-of-three',
    title: 'The largest of three',
    level: 'Beginner',
    text: ['Three whole numbers are given, one on each line. Print the largest one.'],
    hint: 'Start by taking the first number as the largest. Then compare it with each of the others.',
    read: [{ kind: 'int', name: 'a' }, { kind: 'int', name: 'b' }, { kind: 'int', name: 'c' }],
    task: 'Print the largest of the three numbers',
    tests: [test([3, 9, 5], 9), test([10, 10, 2], 10), test([-1, -5, -3], -1), test([7, 1, 8], 8)],
  },
  {
    id: 'factorial',
    title: 'Factorial',
    level: 'Easy',
    text: ['Read n. Print n factorial, which is 1 x 2 x 3 x ... x n. The factorial of 0 is 1.'],
    hint: 'Start with result = 1 and multiply it by each number from 1 to n in a loop.',
    read: [{ kind: 'int', name: 'n' }],
    task: 'Print n factorial',
    tests: [test(5, 120), test(0, 1), test(1, 1), test(10, 3628800)],
  },
  {
    id: 'fizzbuzz',
    title: 'FizzBuzz',
    level: 'Easy',
    text: [
      'Read n. Print the numbers from 1 to n, one on each line.',
      'But print Fizz for a multiple of 3, Buzz for a multiple of 5, and FizzBuzz for a multiple of both.',
    ],
    hint: 'Check for 15 first. A number that divides by 15 divides by 3 and 5 too.',
    read: [{ kind: 'int', name: 'n' }],
    task: 'FizzBuzz from 1 to n',
    tests: [test(5, fizz(5)), test(15, fizz(15)), test(1, fizz(1)), test(20, fizz(20))],
  },
  {
    id: 'reverse-text',
    title: 'Reverse a line',
    level: 'Easy',
    text: ['Read one line of text. Print it backwards.'],
    hint: 'Go through the letters from the last one to the first, and print or collect each.',
    read: [{ kind: 'line', name: 'text' }],
    task: 'Print the line backwards',
    tests: [test('hello', 'olleh'), test('Quadra', 'ardauQ'), test('a', 'a'), test('race car', 'rac ecar')],
  },
  {
    id: 'count-vowels',
    title: 'Count the vowels',
    level: 'Easy',
    text: ['Read one line of text. Print how many vowels (a, e, i, o, u, in any case) it has.'],
    hint: 'Loop over the letters. Turn each one to lower case first, so A and a count the same.',
    read: [{ kind: 'line', name: 'text' }],
    task: 'Print how many vowels the line has',
    tests: [test('hello', 2), test('Quadra', 3), test('rhythm', 0), test('AEIOU aeiou', 10)],
  },
  {
    id: 'palindrome',
    title: 'Palindrome',
    level: 'Easy',
    text: [
      'A palindrome reads the same backwards. Read one word and print Yes if it is a palindrome, otherwise No.',
      'Capital letters count the same as small ones.',
    ],
    hint: 'Compare the first letter with the last, the second with the one before it, and so on, all in lower case.',
    read: [{ kind: 'line', name: 'word' }],
    task: 'Print Yes if the word is a palindrome, otherwise No',
    tests: [test('level', 'Yes'), test('Quadra', 'No'), test('Madam', 'Yes'), test('a', 'Yes')],
  },
  {
    id: 'leap-year',
    title: 'Leap year',
    level: 'Easy',
    text: [
      'Read a year. Print Yes if it is a leap year, otherwise No.',
      'A year is a leap year when it divides by 4, except years that divide by 100, unless they also divide by 400.',
    ],
    hint: '2000 is a leap year, 1900 is not. Test the 400 and 100 rules before the 4 rule.',
    read: [{ kind: 'int', name: 'year' }],
    task: 'Print Yes if it is a leap year, otherwise No',
    tests: [test(2000, 'Yes'), test(1900, 'No'), test(2024, 'Yes'), test(2023, 'No')],
  },
  {
    id: 'digit-sum',
    title: 'Sum of the digits',
    level: 'Easy',
    text: ['Read a positive whole number. Print the sum of its digits. For 123 that is 1 + 2 + 3 = 6.'],
    hint: 'The number is read as text here. Go through its characters and add each one up as a number.',
    read: [{ kind: 'line', name: 'digits' }],
    task: 'Print the sum of the digits',
    tests: [test(123, 6), test(9, 9), test(9999, 36), test(1000, 1)],
  },
  {
    id: 'prime-check',
    title: 'Prime or not',
    level: 'Medium',
    text: [
      'Read a whole number. Print Prime if it is a prime number, otherwise Not prime.',
      'A prime has exactly two divisors, 1 and itself. The number 1 is not prime.',
    ],
    hint: 'Try dividing by every number from 2 up to the square root. If one divides evenly, it is not prime.',
    read: [{ kind: 'int', name: 'n' }],
    task: 'Print Prime or Not prime',
    tests: [test(2, 'Prime'), test(15, 'Not prime'), test(97, 'Prime'), test(1, 'Not prime'), test(100, 'Not prime')],
  },
  {
    id: 'average-marks',
    title: 'Average marks',
    level: 'Medium',
    text: [
      'The first line says how many marks follow. Then each mark comes on its own line.',
      'Print the average with exactly two digits after the point.',
    ],
    hint: 'Add the marks up in a loop, then divide by how many there are. Make sure the division keeps its decimals.',
    read: [{ kind: 'int', name: 'count' }],
    task: 'Print the average mark with two decimals',
    then: 'Then read that many marks, one on each line',
    tests: [test([3, 80, 90, 70], '80.00'), test([2, 85, 86], '85.50'), test([4, 1, 2, 2, 2], '1.75'), test([1, 100], '100.00')],
  },
  {
    id: 'fibonacci',
    title: 'Fibonacci numbers',
    level: 'Medium',
    text: [
      'Read n. Print the first n Fibonacci numbers on one line, with a space between them.',
      'The series starts 0 1 and each number after that is the sum of the two before it.',
    ],
    hint: 'Keep the last two numbers in two variables and update both in each turn of the loop.',
    read: [{ kind: 'int', name: 'n' }],
    task: 'Print the first n Fibonacci numbers on one line',
    tests: [test(1, fibonacci(1)), test(2, fibonacci(2)), test(8, fibonacci(8)), test(10, fibonacci(10))],
  },
  {
    id: 'word-count',
    title: 'Count the words',
    level: 'Medium',
    text: ['Read one line of text. Print how many words it has. Words are parts separated by spaces, and extra spaces do not matter.'],
    hint: 'Count the places where a word starts: a letter that comes first, or right after a space.',
    read: [{ kind: 'line', name: 'text' }],
    task: 'Print the number of words',
    tests: [test('hello world', 2), test('  one   two three ', 3), test('single', 1), test('a b c d e f', 6)],
  },
  {
    id: 'sort-numbers',
    title: 'Sort the numbers',
    level: 'Medium',
    text: ['Read one line of whole numbers separated by spaces. Print them from smallest to largest on one line, again with spaces.'],
    hint: 'The numbers are already read into a list. Most languages can sort one for you, but check it sorts them as numbers, not as text.',
    read: [{ kind: 'numbers', name: 'numbers' }],
    task: 'Print the numbers from smallest to largest on one line',
    tests: [test('5 3 9 1', '1 3 5 9'), test('10 2 33 4', '2 4 10 33'), test('7', '7'), test('-1 -5 0', '-5 -1 0')],
  },
  {
    id: 'times-table',
    title: 'Times table',
    level: 'Medium',
    text: ['Read n. Print its times table from 1 to 10, one line for each, written like this:', '3 x 1 = 3'],
    hint: 'Loop from 1 to 10 and print n, then x, the counter, the equals sign and n times the counter.',
    read: [{ kind: 'int', name: 'n' }],
    task: 'Print the times table of n',
    tests: [test(3, table(3)), test(7, table(7)), test(12, table(12))],
  },
]

export const exerciseFor = (id: string) => exercises.find((one) => one.id === id)

/** Lines compared without trailing spaces, and without blank lines at the ends */
export const same = (got: string, expected: string) => {
  const clean = (text: string) =>
    text
      .replace(/\r/g, '')
      .split('\n')
      .map((line) => line.trimEnd())
      .join('\n')
      .trim()
  return clean(got) === clean(expected)
}

const identifier = (id: string) =>
  id
    .split('-')
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join('')

/** The file of an exercise. Java wants the class name in it, so it gets CamelCase. */
export function fileName(exercise: Exercise, lang: Lang) {
  const extension = LANGS.find((one) => one.id === lang)!.extension
  return `practice/${lang === 'java' ? identifier(exercise.id) : exercise.id}.${extension}`
}

const comment = (lang: Lang, text: string) => (lang === 'py' ? `# ${text}` : `// ${text}`)

/** The lines that read the input, one for each thing the program is given */
function reading(item: Read, index: number, lang: Lang): string {
  const { name } = item
  switch (lang) {
    case 'py':
      return item.kind === 'line' ? `${name} = input()` : item.kind === 'int' ? `${name} = int(input())` : `${name} = [int(x) for x in input().split()]`
    case 'js':
      return item.kind === 'line'
        ? `const ${name} = lines[${index}]`
        : item.kind === 'int'
          ? `const ${name} = Number(lines[${index}])`
          : `const ${name} = lines[${index}].trim().split(/\\s+/).map(Number)`
    case 'ts':
      return item.kind === 'line'
        ? `const ${name}: string = lines[${index}]`
        : item.kind === 'int'
          ? `const ${name}: number = Number(lines[${index}])`
          : `const ${name}: number[] = lines[${index}].trim().split(/\\s+/).map(Number)`
    case 'php':
      return item.kind === 'line'
        ? `$${name} = trim(fgets(STDIN));`
        : item.kind === 'int'
          ? `$${name} = (int) trim(fgets(STDIN));`
          : `$${name} = array_map('intval', preg_split('/\\s+/', trim(fgets(STDIN))));`
    case 'c':
      return item.kind === 'line'
        ? `    char ${name}[256];\n    fgets(${name}, sizeof ${name}, stdin);\n    ${name}[strcspn(${name}, "\\n")] = 0;`
        : item.kind === 'int'
          ? `    int ${name};\n    scanf("%d", &${name});`
          : `    int ${name}[100];\n    int count = 0;\n    while (scanf("%d", &${name}[count]) == 1) count++;`
    case 'cpp':
      return item.kind === 'line'
        ? `    string ${name};\n    getline(cin, ${name});`
        : item.kind === 'int'
          ? `    int ${name};\n    cin >> ${name};`
          : `    vector<int> ${name};\n    int x;\n    while (cin >> x) ${name}.push_back(x);`
    case 'cs':
      return item.kind === 'line'
        ? `string ${name} = Console.ReadLine()!;`
        : item.kind === 'int'
          ? `int ${name} = int.Parse(Console.ReadLine()!);`
          : `int[] ${name} = Console.ReadLine()!.Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(int.Parse).ToArray();`
    case 'java':
      return item.kind === 'line'
        ? `        String ${name} = in.nextLine();`
        : item.kind === 'int'
          ? `        int ${name} = in.nextInt();`
          : `        List<Integer> ${name} = new ArrayList<>();\n        while (in.hasNextInt()) ${name}.add(in.nextInt());`
  }
}

/** The code a student starts from: the task as a comment, and the lines that read the input */
export function starterFor(exercise: Exercise, lang: Lang): string {
  const { read, task, then } = exercise
  const body = read.map((item, index) => reading(item, index, lang)).join('\n')
  const note = then ? `${comment(lang, then)}\n` : ''
  const hasLine = read.some((item) => item.kind === 'line')
  const hasList = read.some((item) => item.kind === 'numbers')

  switch (lang) {
    case 'py':
      return `${comment(lang, task)}\n${body}\n${note}`
    case 'js':
      return `${comment(lang, task)}\nconst lines = require('fs').readFileSync(0, 'utf8').split('\\n')\n${body}\n${note}`
    case 'ts':
      return `${comment(lang, task)}\ndeclare const require: any\nconst lines: string[] = require('fs').readFileSync(0, 'utf8').split('\\n')\n${body}\n${note}`
    case 'php':
      return `<?php\n${comment(lang, task)}\n${body}\n${note}`
    case 'c':
      return `#include <stdio.h>\n${hasLine ? '#include <string.h>\n' : ''}\n${comment(lang, task)}\nint main(void) {\n${body}\n${then ? `    ${comment(lang, then)}\n` : ''}\n    return 0;\n}\n`
    case 'cpp':
      return `#include <iostream>\n${hasLine ? '#include <string>\n' : ''}${hasList ? '#include <vector>\n' : ''}using namespace std;\n\n${comment(lang, task)}\nint main() {\n${body}\n${then ? `    ${comment(lang, then)}\n` : ''}\n    return 0;\n}\n`
    case 'cs':
      return `using System;\n${hasList ? 'using System.Linq;\n' : ''}\n${comment(lang, task)}\n${body}\n${note}`
    case 'java':
      return `import java.util.*;\n\npublic class ${identifier(exercise.id)} {\n    public static void main(String[] args) {\n        ${comment(lang, task)}\n        Scanner in = new Scanner(System.in);\n${body}\n${then ? `        ${comment(lang, then)}\n` : ''}    }\n}\n`
  }
}
