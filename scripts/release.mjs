// Turns the built exe into what gets handed out: the exe itself, a portable zip
// and a setup file, all in build/. Then deletes Cargo's cache, which otherwise
// grows by gigabytes, so the next build compiles from scratch.
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'

// The copy of NSIS that Tauri keeps for its own installers
const makensis = join(process.env.LOCALAPPDATA, 'tauri', 'NSIS', 'makensis.exe')
if (!existsSync(makensis)) {
  console.error('NSIS is missing. Run `npx tauri build --bundles nsis` once to fetch it, then ship again.')
  process.exit(1)
}

const { version } = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'))
const exe = resolve('build/Quadra.exe')
const zip = resolve('build/Quadra-portable.zip')
const setup = resolve('build/Quadra-Setup.exe')

mkdirSync('build', { recursive: true })
copyFileSync('src-tauri/target/release/quadra.exe', exe)

// The zip holds one folder, so unzipping never scatters files about
const staging = resolve('build/zip')
rmSync(staging, { recursive: true, force: true })
mkdirSync(join(staging, 'Quadra'), { recursive: true })
copyFileSync(exe, join(staging, 'Quadra', 'Quadra.exe'))
copyFileSync('installer/Read me.txt', join(staging, 'Quadra', 'Read me.txt'))
rmSync(zip, { force: true })
execFileSync('powershell', ['-NoProfile', '-Command', 'Compress-Archive -Path $env:FROM -DestinationPath $env:TO -CompressionLevel Optimal'], {
  env: { ...process.env, FROM: join(staging, 'Quadra'), TO: zip },
  stdio: 'inherit',
})
rmSync(staging, { recursive: true, force: true })

execFileSync(makensis, ['/V2', `/DVERSION=${version}`, `/DAPP=${exe}`, `/DOUTPUT=${setup}`, 'installer/setup.nsi'], { stdio: 'inherit' })

execFileSync('cargo', ['clean', '--manifest-path', 'src-tauri/Cargo.toml'], { stdio: 'inherit' })
rmSync('dist', { recursive: true, force: true })
console.log('Latest build: build/Quadra.exe, build/Quadra-portable.zip and build/Quadra-Setup.exe')
