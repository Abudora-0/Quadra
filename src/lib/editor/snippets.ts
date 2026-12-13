/** Typing the first letters offers these. Python, JavaScript and TypeScript bring their own. */
import { completeFromList, snippetCompletion } from '@codemirror/autocomplete'
import { EditorState, type Extension } from '@codemirror/state'

type Snippet = [label: string, detail: string, body: string]

// ${name} marks a field, Tab moves to the next one
const loops: Snippet[] = [
  ['for', 'loop', 'for (int ${i} = 0; ${i} < ${n}; ${i}++) {\n\t${}\n}'],
  ['while', 'loop', 'while (${condition}) {\n\t${}\n}'],
  ['if', 'block', 'if (${condition}) {\n\t${}\n}'],
  ['ifelse', 'block', 'if (${condition}) {\n\t${}\n} else {\n\t\n}'],
  ['switch', 'block', 'switch (${value}) {\n\tcase ${1}:\n\t\t${}\n\t\tbreak;\n\tdefault:\n\t\tbreak;\n}'],
]

const sets: Record<string, Snippet[]> = {
  c: [
    ...loops,
    ['main', 'function', '#include <stdio.h>\n\nint main(void) {\n\t${}\n\treturn 0;\n}'],
    ['printf', 'print', 'printf("${%d}\\n", ${value});'],
    ['scanf', 'read', 'scanf("${%d}", &${value});'],
    ['struct', 'type', 'typedef struct {\n\t${}\n} ${Name};'],
  ],
  cpp: [
    ...loops,
    ['main', 'function', '#include <iostream>\n\nint main() {\n\t${}\n\treturn 0;\n}'],
    ['cout', 'print', 'std::cout << ${value} << std::endl;'],
    ['cin', 'read', 'std::cin >> ${value};'],
    ['class', 'type', 'class ${Name} {\npublic:\n\t${}\n};'],
  ],
  cs: [
    ...loops,
    ['foreach', 'loop', 'foreach (var ${item} in ${items})\n{\n\t${}\n}'],
    ['cw', 'print', 'Console.WriteLine(${value});'],
    ['cr', 'read', 'var ${line} = Console.ReadLine();'],
    ['class', 'type', 'class ${Name}\n{\n\t${}\n}'],
  ],
  java: [
    ...loops,
    ['foreach', 'loop', 'for (${String} ${item} : ${items}) {\n\t${}\n}'],
    ['main', 'method', 'public static void main(String[] args) {\n\t${}\n}'],
    ['sout', 'print', 'System.out.println(${value});'],
    ['scanner', 'read', 'java.util.Scanner ${in} = new java.util.Scanner(System.in);'],
    ['class', 'type', 'class ${Name} {\n\t${}\n}'],
  ],
  php: [
    ['for', 'loop', 'for ($${i} = 0; $${i} < ${n}; $${i}++) {\n\t${}\n}'],
    ['foreach', 'loop', 'foreach ($${items} as $${item}) {\n\t${}\n}'],
    ['while', 'loop', 'while (${condition}) {\n\t${}\n}'],
    ['if', 'block', 'if (${condition}) {\n\t${}\n}'],
    ['function', 'function', 'function ${name}(${arguments}) {\n\t${}\n}'],
    ['echo', 'print', 'echo ${value} . "\\n";'],
    ['class', 'type', 'class ${Name}\n{\n\t${}\n}'],
  ],
}

export function snippets(kind: keyof typeof sets): Extension {
  const source = completeFromList(
    sets[kind].map(([label, detail, body]) => snippetCompletion(body, { label, detail, type: 'keyword', boost: 1 })),
  )
  return EditorState.languageData.of(() => [{ autocomplete: source }])
}
