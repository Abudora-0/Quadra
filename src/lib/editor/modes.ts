/** Syntax colours for more languages, from CodeMirror's small stream parsers. */
import { StreamLanguage, type StreamParser } from '@codemirror/language'
import { dart, kotlin, scala } from '@codemirror/legacy-modes/mode/clike'
import { cmake } from '@codemirror/legacy-modes/mode/cmake'
import { diff } from '@codemirror/legacy-modes/mode/diff'
import { dockerFile } from '@codemirror/legacy-modes/mode/dockerfile'
import { go } from '@codemirror/legacy-modes/mode/go'
import { haskell } from '@codemirror/legacy-modes/mode/haskell'
import { lua } from '@codemirror/legacy-modes/mode/lua'
import { perl } from '@codemirror/legacy-modes/mode/perl'
import { powerShell } from '@codemirror/legacy-modes/mode/powershell'
import { properties } from '@codemirror/legacy-modes/mode/properties'
import { r } from '@codemirror/legacy-modes/mode/r'
import { ruby } from '@codemirror/legacy-modes/mode/ruby'
import { rust } from '@codemirror/legacy-modes/mode/rust'
import { shell } from '@codemirror/legacy-modes/mode/shell'
import { swift } from '@codemirror/legacy-modes/mode/swift'
import { toml } from '@codemirror/legacy-modes/mode/toml'
import { yaml } from '@codemirror/legacy-modes/mode/yaml'

/** The names an extension can use as its "syntax" */
const modes: Record<string, StreamParser<unknown>> = {
  dart, kotlin, scala, cmake, diff, dockerfile: dockerFile, go, haskell, lua, perl, powershell: powerShell,
  properties, r, ruby, rust, shell, swift, toml, yaml,
}

export const syntaxNames = Object.keys(modes)

/** Which syntax a file type gets without any extension */
const builtIn: Record<string, string> = {
  go: 'go', rs: 'rust', rb: 'ruby', lua: 'lua', sh: 'shell', bash: 'shell', zsh: 'shell', yml: 'yaml', yaml: 'yaml',
  toml: 'toml', ps1: 'powershell', psm1: 'powershell', pl: 'perl', pm: 'perl', r: 'r', hs: 'haskell', swift: 'swift',
  kt: 'kotlin', kts: 'kotlin', scala: 'scala', dart: 'dart', diff: 'diff', patch: 'diff', cmake: 'cmake',
  properties: 'properties', ini: 'properties', env: 'properties', dockerfile: 'dockerfile',
}

/** Filled by the extensions, which can name more file types */
let extra = (_extension: string) => undefined as string | undefined

export function syntaxFrom(source: typeof extra) {
  extra = source
}

const made = new Map<string, StreamLanguage<unknown>>()

/** The language for a file name, if one of the small parsers covers it */
export function streamLanguage(path: string) {
  const name = path.split(/[\\/]/).pop()!.toLowerCase()
  // Dockerfile has no extension
  const extension = name === 'dockerfile' ? 'dockerfile' : (name.split('.').pop() ?? '')
  const id = extra(extension) ?? builtIn[extension]
  if (!id || !modes[id]) return null
  if (!made.has(id)) made.set(id, StreamLanguage.define(modes[id]))
  return made.get(id)!
}
