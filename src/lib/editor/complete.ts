/**
 * Completion that needs no language server: the words in the file, the members of
 * well known objects, standard library names and the database's own tables.
 */
import {
  completeAnyWord,
  completeFromList,
  ifNotIn,
  snippetCompletion,
  type CompletionContext,
  type CompletionResult,
  type CompletionSource,
} from '@codemirror/autocomplete'
import { javascriptLanguage, scopeCompletionSource } from '@codemirror/lang-javascript'
import { schemaCompletionSource, StandardSQL } from '@codemirror/lang-sql'
import { EditorState, type Extension } from '@codemirror/state'
import type { Collection, Table } from '../api'

// Options carry no type on purpose: two sources offering the same word then merge into one
const options = (names: string) => names.split(' ').map((label) => ({ label }))
const offer = (source: CompletionSource) => EditorState.languageData.of(() => [{ autocomplete: source }])
const inCode = (source: CompletionSource) =>
  ifNotIn(['String', 'string', 'TemplateString', 'Comment', 'LineComment', 'BlockComment', 'comment'], source)

export const words: Extension = offer((context) => {
  const found = completeAnyWord(context) as CompletionResult | null
  return found && { ...found, options: found.options.map(({ label }) => ({ label })) }
})

/** Standard names, offered anywhere but after a dot */
function library(names: string): Extension {
  const list = options(names)
  return offer(
    inCode((context) => {
      const word = context.matchBefore(/[$A-Za-z_]\w*/)
      if (!word && !context.explicit) return null
      const from = word?.from ?? context.pos
      if (/(\.|::|->)$/.test(context.state.sliceDoc(Math.max(0, from - 2), from))) return null
      return { from, options: list, validFor: /^[$\w]*$/ }
    }),
  )
}

/** After "name." or "name::": what that name is known to hold, else the usual methods */
function members(known: Record<string, string>, usual = ''): Extension {
  return offer(
    inCode((context: CompletionContext) => {
      const found = context.matchBefore(/[\w.:)\]'"]*(\.|::)\w*/)
      if (!found) return null
      const [, path, separator, typed] = /^(.*)(\.|::)(\w*)$/.exec(found.text)!
      // A decimal point is not a member
      if (/^\d+$/.test(path)) return null
      const own = known[path]
      // The general list only once something is typed, or every full stop would open it
      const names = own ?? (separator === '.' && (typed || context.explicit) ? usual : '')
      if (!names) return null
      return {
        from: context.pos - typed.length,
        options: names.split(' ').map((label) => ({ label, boost: own ? 2 : -2 })),
        validFor: /^\w*$/,
      }
    }),
  )
}

function javascriptScope() {
  const noop = () => {}
  const process = { argv: [], env: {}, platform: '', cwd: noop, exit: noop, on: noop, stdin: { on: noop, setEncoding: noop }, stdout: { write: noop }, nextTick: noop }
  // Picked by hand, so nothing of Quadra's own page is offered
  return {
    console, document, Math, JSON, Array, Object, String, Number, Boolean, Promise, Date, Map, Set, RegExp,
    Error, Symbol, Intl, URL, URLSearchParams, FormData, navigator, location, history, fetch, alert,
    setTimeout, setInterval, clearTimeout, clearInterval, parseInt, parseFloat,
    localStorage: Storage.prototype,
    process,
    require: noop,
    module: { exports: {} },
  }
}

export function javascriptHelp(): Extension {
  const source = scopeCompletionSource(javascriptScope())
  return javascriptLanguage.data.of({
    autocomplete: async (context: CompletionContext) => {
      const found = await source(context)
      // Names like __lookupGetter__ come with every object and help nobody
      return found && { ...found, options: found.options.filter((option) => !option.label.startsWith('__')) }
    },
  })
}

export const pythonHelp: Extension = [
  words,
  members(
    {
      math: 'sqrt pow floor ceil pi e inf isqrt gcd factorial log log2 log10 exp sin cos tan radians degrees fabs prod dist hypot',
      random: 'randint random choice choices shuffle sample uniform randrange seed',
      os: 'path getcwd listdir mkdir makedirs remove rename walk environ system',
      'os.path': 'join exists isfile isdir basename dirname splitext abspath getsize',
      sys: 'argv exit stdin stdout stderr path setrecursionlimit getsizeof version',
      re: 'match search findall finditer sub split compile fullmatch escape IGNORECASE MULTILINE',
      json: 'load loads dump dumps JSONDecodeError',
      time: 'time sleep perf_counter strftime localtime monotonic',
      datetime: 'datetime date timedelta now today strptime strftime',
      collections: 'Counter defaultdict deque OrderedDict namedtuple',
      itertools: 'permutations combinations product accumulate chain groupby cycle count',
    },
    'append extend insert remove pop sort reverse index count copy clear split join strip lstrip rstrip replace find startswith endswith lower upper title format isdigit isalpha keys values items get update setdefault add discard union intersection difference read readline readlines write close',
  ),
]

export const cHelp: Extension = [
  words,
  library(
    'auto break case char const continue default do double else enum extern float for goto if int long register return short signed sizeof static struct switch typedef union unsigned void volatile while include define printf scanf puts gets fgets getchar putchar sprintf snprintf fopen fclose fprintf fscanf fread fwrite malloc calloc realloc free memset memcpy memmove strlen strcpy strncpy strcmp strncmp strcat strchr strstr strtok atoi atof strtol abs rand srand time exit qsort bsearch sqrt pow floor ceil fabs NULL EOF size_t FILE stdio.h stdlib.h string.h math.h ctype.h stdbool.h stdint.h limits.h time.h',
  ),
]

export const cppHelp: Extension = [
  words,
  library(
    'auto bool break case catch char class const constexpr continue default delete do double else enum explicit false float for friend if inline int long namespace new noexcept nullptr operator override private protected public return short signed sizeof static struct switch template this throw true try typedef typename unsigned using virtual void volatile while include iostream vector string map unordered_map set unordered_set algorithm queue stack deque memory cmath fstream sstream iomanip',
  ),
  members(
    {
      std: 'cout cin cerr endl string vector map unordered_map set unordered_set pair queue stack deque priority_queue array unique_ptr shared_ptr make_unique make_shared make_pair sort find reverse max min swap accumulate getline to_string stoi stod move function optional',
    },
    'push_back pop_back emplace_back size empty clear begin end front back insert erase find count at length substr append push pop top first second resize reserve c_str',
  ),
]

export const csharpHelp: Extension = [
  words,
  library(
    'abstract async await base bool break byte case catch char class const continue decimal default delegate do double else enum event false finally float for foreach if in int interface internal is lock long namespace new null object out override private protected public readonly record ref return sealed short static string struct switch this throw true try typeof using var virtual void while yield Console Math List Dictionary HashSet Queue Stack StringBuilder DateTime Task Exception Random Convert Enumerable System',
  ),
  members(
    {
      Console: 'WriteLine Write ReadLine ReadKey Clear ForegroundColor ResetColor',
      Math: 'Abs Max Min Sqrt Pow Floor Ceiling Round PI Log Sin Cos',
      int: 'Parse TryParse MaxValue MinValue',
      double: 'Parse TryParse MaxValue MinValue',
      string: 'Join Format IsNullOrEmpty IsNullOrWhiteSpace Concat Empty',
      Convert: 'ToInt32 ToDouble ToString ToBoolean',
    },
    'Length Count Add Remove RemoveAt Contains IndexOf Insert Clear Sort Reverse ToArray ToList ToString Substring Split Trim Replace ToUpper ToLower StartsWith EndsWith Where Select OrderBy First FirstOrDefault Any All Sum Max Min ContainsKey TryGetValue Keys Values',
  ),
]

export const javaHelp: Extension = [
  words,
  library(
    'abstract boolean break byte case catch char class continue default do double else enum extends false final finally float for if implements import instanceof int interface long new null package private protected public record return short static super switch this throw throws true try var void while String Math Integer Double Boolean Character System Scanner ArrayList LinkedList HashMap HashSet TreeMap Arrays Collections List Map Set Optional StringBuilder Exception RuntimeException Thread',
  ),
  members(
    {
      System: 'out in err currentTimeMillis nanoTime exit arraycopy',
      'System.out': 'println print printf',
      Math: 'abs max min sqrt pow floor ceil round random PI log sin cos',
      Arrays: 'sort asList toString fill copyOf stream binarySearch equals',
      Collections: 'sort reverse shuffle max min unmodifiableList',
      Integer: 'parseInt valueOf MAX_VALUE MIN_VALUE toString compare',
      String: 'valueOf format join',
    },
    'length charAt substring indexOf equals equalsIgnoreCase contains startsWith endsWith trim split replace toUpperCase toLowerCase compareTo add get set remove size isEmpty clear put containsKey getOrDefault keySet values entrySet stream append toString reverse nextInt nextDouble nextLine next hasNext close',
  ),
]

export const phpHelp: Extension = [
  words,
  library(
    'abstract array break case catch class const continue declare default do echo else elseif empty endforeach endif extends final finally fn for foreach function global if implements include instanceof interface isset match namespace new print private protected public readonly require require_once return static switch throw trait try unset use while yield strlen str_replace str_contains str_starts_with substr strpos explode implode trim strtoupper strtolower ucfirst sprintf printf number_format count array_push array_pop array_shift array_merge array_keys array_values array_map array_filter array_reduce array_slice array_search in_array sort rsort usort ksort range max min abs round floor ceil rand random_int intval floatval strval is_array is_numeric is_string json_encode json_decode var_dump print_r htmlspecialchars file_get_contents file_put_contents fopen fclose fgets readline date time header session_start $_GET $_POST $_SERVER $_SESSION $_COOKIE $_REQUEST PDO Exception',
  ),
]

/** Filled by the extensions, which know their own */
let extraSnippets = (_extension: string) => [] as { prefix: string; detail: string; body: string }[]

export function snippetsFrom(source: typeof extraSnippets) {
  extraSnippets = source
}

export const extensionSnippets = (extension: string): Extension =>
  offer((context) => {
    const found = extraSnippets(extension)
    if (!found.length) return null
    return completeFromList(found.map((each) => snippetCompletion(each.body, { label: each.prefix, detail: each.detail })))(context)
  })

/** Filled by the Data screen, which knows what is in the database */
let database = () => ({ tables: [] as Table[], collections: [] as Collection[] })

export function completeFrom(source: typeof database) {
  database = source
}

export const sqlHelp: Extension = StandardSQL.language.data.of({
  autocomplete: (context: CompletionContext) => {
    const schema = Object.fromEntries(database().tables.map((table) => [table.name, table.columns.map((column) => column.name)]))
    return schemaCompletionSource({ schema, dialect: StandardSQL })(context)
  },
})

export const mongoHelp: Extension = offer(
  inCode((context) => {
    const found = context.matchBefore(/\bdb\.(\w+\.)?\w*/)
    if (!found) return null
    const [, collection, typed] = /^db\.(?:(\w+)\.)?(\w*)$/.exec(found.text)!
    const names = collection
      ? 'find findOne insertOne insertMany updateOne updateMany replaceOne deleteOne deleteMany countDocuments distinct aggregate createIndex drop sort limit'
      : `${database().collections.map((each) => each.name).join(' ')} getCollection getCollectionNames createCollection dropDatabase getSiblingDB stats`
    return {
      from: context.pos - typed.length,
      options: options(names.trim()).map((option) => ({ ...option, boost: 2 })),
      validFor: /^\w*$/,
    }
  }),
)
