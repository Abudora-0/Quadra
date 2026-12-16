/** Practice exercises. A program is checked by running it with input and comparing what it prints. */

export type Lang = 'py' | 'js'

export interface Test {
  input: string
  expected: string
}

export interface Exercise {
  id: string
  title: string
  level: 'Beginner' | 'Easy' | 'Medium'
  /** What to write, one paragraph for each entry */
  text: string[]
  hint: string
  tests: Test[]
  starters: Record<Lang, string>
}

export const LANGS: { id: Lang; name: string; pack: string }[] = [
  { id: 'py', name: 'Python', pack: 'python' },
  { id: 'js', name: 'JavaScript', pack: 'node' },
]

const readJs = "const lines = require('fs').readFileSync(0, 'utf8').split('\\n')\n"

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
    hint: 'In Python, name = input() reads one line. print(f"Hello, {name}!") joins the pieces.',
    tests: [test('Ann', 'Hello, Ann!'), test('Ravi Kumar', 'Hello, Ravi Kumar!'), test('Zoe', 'Hello, Zoe!')],
    starters: {
      py: '# Read a name and greet it\nname = input()\n',
      js: `${readJs}const name = lines[0]\n`,
    },
  },
  {
    id: 'sum-two',
    title: 'Add two numbers',
    level: 'Beginner',
    text: ['Two whole numbers are given, each on its own line. Print their sum.'],
    hint: 'input() gives text. Turn it into a number with int(...) before adding.',
    tests: [test([3, 4], 7), test([-5, 12], 7), test([100, 250], 350), test([0, 0], 0)],
    starters: {
      py: '# Two numbers, one per line. Print their sum.\na = int(input())\nb = int(input())\n',
      js: `${readJs}const a = Number(lines[0])\nconst b = Number(lines[1])\n`,
    },
  },
  {
    id: 'even-odd',
    title: 'Even or odd',
    level: 'Beginner',
    text: ['Read a whole number. Print Even if it divides by 2 with nothing left over, otherwise print Odd.'],
    hint: 'The remainder operator % gives what is left over: 7 % 2 is 1.',
    tests: [test(4, 'Even'), test(7, 'Odd'), test(0, 'Even'), test(-3, 'Odd')],
    starters: {
      py: '# Print Even or Odd\nn = int(input())\n',
      js: `${readJs}const n = Number(lines[0])\n`,
    },
  },
  {
    id: 'largest-of-three',
    title: 'The largest of three',
    level: 'Beginner',
    text: ['Three whole numbers are given, one on each line. Print the largest one.'],
    hint: 'Python has max(a, b, c). Or compare them with if and elif.',
    tests: [test([3, 9, 5], 9), test([10, 10, 2], 10), test([-1, -5, -3], -1), test([7, 1, 8], 8)],
    starters: {
      py: '# Print the largest of three numbers\na = int(input())\nb = int(input())\nc = int(input())\n',
      js: `${readJs}const [a, b, c] = lines.slice(0, 3).map(Number)\n`,
    },
  },
  {
    id: 'factorial',
    title: 'Factorial',
    level: 'Easy',
    text: ['Read n. Print n factorial, which is 1 x 2 x 3 x ... x n. The factorial of 0 is 1.'],
    hint: 'Start with result = 1 and multiply it by each number from 1 to n in a loop.',
    tests: [test(5, 120), test(0, 1), test(1, 1), test(10, 3628800)],
    starters: {
      py: '# Print n factorial\nn = int(input())\n',
      js: `${readJs}const n = Number(lines[0])\n`,
    },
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
    tests: [test(5, fizz(5)), test(15, fizz(15)), test(1, fizz(1)), test(20, fizz(20))],
    starters: {
      py: '# FizzBuzz from 1 to n\nn = int(input())\n',
      js: `${readJs}const n = Number(lines[0])\n`,
    },
  },
  {
    id: 'reverse-text',
    title: 'Reverse a line',
    level: 'Easy',
    text: ['Read one line of text. Print it backwards.'],
    hint: 'In Python, text[::-1] is the text backwards. In JavaScript, split(""), reverse() and join("").',
    tests: [test('hello', 'olleh'), test('Quadra', 'ardauQ'), test('a', 'a'), test('race car', 'rac ecar')],
    starters: {
      py: '# Print the line backwards\ntext = input()\n',
      js: `${readJs}const text = lines[0]\n`,
    },
  },
  {
    id: 'count-vowels',
    title: 'Count the vowels',
    level: 'Easy',
    text: ['Read one line of text. Print how many vowels (a, e, i, o, u, in any case) it has.'],
    hint: 'Loop over the letters. Turn the text to lower case first, so A and a count the same.',
    tests: [test('hello', 2), test('Quadra', 3), test('rhythm', 0), test('AEIOU aeiou', 10)],
    starters: {
      py: '# Count the vowels in a line\ntext = input()\n',
      js: `${readJs}const text = lines[0]\n`,
    },
  },
  {
    id: 'palindrome',
    title: 'Palindrome',
    level: 'Easy',
    text: [
      'A palindrome reads the same backwards. Read one word and print Yes if it is a palindrome, otherwise No.',
      'Capital letters count the same as small ones.',
    ],
    hint: 'Compare the word, in lower case, with the same word reversed.',
    tests: [test('level', 'Yes'), test('Quadra', 'No'), test('Madam', 'Yes'), test('a', 'Yes')],
    starters: {
      py: '# Print Yes or No\nword = input()\n',
      js: `${readJs}const word = lines[0]\n`,
    },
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
    tests: [test(2000, 'Yes'), test(1900, 'No'), test(2024, 'Yes'), test(2023, 'No')],
    starters: {
      py: '# Print Yes or No\nyear = int(input())\n',
      js: `${readJs}const year = Number(lines[0])\n`,
    },
  },
  {
    id: 'digit-sum',
    title: 'Sum of the digits',
    level: 'Easy',
    text: ['Read a positive whole number. Print the sum of its digits. For 123 that is 1 + 2 + 3 = 6.'],
    hint: 'Read it as text and add up each character as a number, or use n % 10 and n // 10 in a loop.',
    tests: [test(123, 6), test(9, 9), test(9999, 36), test(1000, 1)],
    starters: {
      py: '# Print the sum of the digits\nn = input()\n',
      js: `${readJs}const n = lines[0]\n`,
    },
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
    tests: [test(2, 'Prime'), test(15, 'Not prime'), test(97, 'Prime'), test(1, 'Not prime'), test(100, 'Not prime')],
    starters: {
      py: '# Print Prime or Not prime\nn = int(input())\n',
      js: `${readJs}const n = Number(lines[0])\n`,
    },
  },
  {
    id: 'average-marks',
    title: 'Average marks',
    level: 'Medium',
    text: [
      'The first line says how many marks follow. Then each mark comes on its own line.',
      'Print the average with exactly two digits after the point.',
    ],
    hint: 'In Python, f"{value:.2f}" prints two decimals. In JavaScript, value.toFixed(2).',
    tests: [test([3, 80, 90, 70], '80.00'), test([2, 85, 86], '85.50'), test([4, 1, 2, 2, 2], '1.75'), test([1, 100], '100.00')],
    starters: {
      py: '# Print the average with two decimals\ncount = int(input())\n',
      js: `${readJs}const count = Number(lines[0])\n`,
    },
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
    tests: [test(1, fibonacci(1)), test(2, fibonacci(2)), test(8, fibonacci(8)), test(10, fibonacci(10))],
    starters: {
      py: '# Print the first n Fibonacci numbers on one line\nn = int(input())\n',
      js: `${readJs}const n = Number(lines[0])\n`,
    },
  },
  {
    id: 'word-count',
    title: 'Count the words',
    level: 'Medium',
    text: ['Read one line of text. Print how many words it has. Words are parts separated by spaces, and extra spaces do not matter.'],
    hint: 'split() with no argument in Python splits on any run of spaces. In JavaScript use trim().split(/\\s+/).',
    tests: [test('hello world', 2), test('  one   two three ', 3), test('single', 1), test('a b c d e f', 6)],
    starters: {
      py: '# Print the number of words\ntext = input()\n',
      js: `${readJs}const text = lines[0]\n`,
    },
  },
  {
    id: 'sort-numbers',
    title: 'Sort the numbers',
    level: 'Medium',
    text: ['Read one line of whole numbers separated by spaces. Print them from smallest to largest on one line, again with spaces.'],
    hint: 'Turn each piece into a number before sorting, or 10 will sort before 2 as text.',
    tests: [test('5 3 9 1', '1 3 5 9'), test('10 2 33 4', '2 4 10 33'), test('7', '7'), test('-1 -5 0', '-5 -1 0')],
    starters: {
      py: '# Print the numbers sorted\nnumbers = [int(x) for x in input().split()]\n',
      js: `${readJs}const numbers = lines[0].trim().split(/\\s+/).map(Number)\n`,
    },
  },
  {
    id: 'times-table',
    title: 'Times table',
    level: 'Medium',
    text: ['Read n. Print its times table from 1 to 10, one line for each, written like this:', '3 x 1 = 3'],
    hint: 'Loop from 1 to 10 and print n, " x ", i, " = " and n * i. An f-string makes this short.',
    tests: [test(3, table(3)), test(7, table(7)), test(12, table(12))],
    starters: {
      py: '# Print the times table of n\nn = int(input())\n',
      js: `${readJs}const n = Number(lines[0])\n`,
    },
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
