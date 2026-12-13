// Keeps only the newest build: copies the exe to build/ and deletes Cargo's cache,
// which otherwise grows by gigabytes. The next build compiles from scratch.
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, rmSync } from 'node:fs'

mkdirSync('build', { recursive: true })
copyFileSync('src-tauri/target/release/quadra.exe', 'build/Quadra.exe')
execFileSync('cargo', ['clean', '--manifest-path', 'src-tauri/Cargo.toml'], { stdio: 'inherit' })
rmSync('dist', { recursive: true, force: true })
console.log('Latest build: build/Quadra.exe')
