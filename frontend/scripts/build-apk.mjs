// Builds the staff app's release APK and copies it to frontend/release/janai-staff-<version>.apk.
// Run with `npm run android:apk` (which first rebuilds the web bundle and syncs it into android/).
//
// Needs Java 21 (JAVA_HOME, or a JDK unpacked in ~/.jdks) and the Android SDK (ANDROID_HOME, or the
// default %LOCALAPPDATA%\Android\Sdk). Gradle downloads everything else on the first run.
// Signed when android/keystore.properties exists; otherwise the APK is unsigned and cannot be installed.
import { execFileSync, execSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const android = join(root, 'android')
const env = { ...process.env }

function fail(message) {
  console.error(`\n${message}\n`)
  process.exit(1)
}

if (!env.JAVA_HOME) {
  const jdks = join(homedir(), '.jdks')
  const jdk = existsSync(jdks) ? readdirSync(jdks).filter((name) => name.startsWith('jdk-21')).sort().pop() : null
  if (jdk) env.JAVA_HOME = join(jdks, jdk)
}
if (!env.JAVA_HOME) fail('Java 21 was not found. Install a JDK 21 (for example Eclipse Temurin 21) and set JAVA_HOME.')

if (!env.ANDROID_HOME && !env.ANDROID_SDK_ROOT) {
  const sdk = join(env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'Android', 'Sdk')
  if (existsSync(sdk)) env.ANDROID_HOME = sdk
}
if (!env.ANDROID_HOME && !env.ANDROID_SDK_ROOT) fail('The Android SDK was not found. Install Android Studio (or the command-line tools) and set ANDROID_HOME.')

const signed = existsSync(join(android, 'keystore.properties'))
if (!signed) console.warn('android/keystore.properties is missing: building an UNSIGNED release APK.')

const windows = process.platform === 'win32'
// --no-daemon: no Gradle process is left running in the background after the build.
// Full path: Windows may be set not to run programs from the current folder. A .bat file only runs
// through cmd.exe, so on Windows it is one quoted command line (no user input in it).
const gradlew = join(android, windows ? 'gradlew.bat' : 'gradlew')
if (windows) execSync(`"${gradlew}" assembleRelease --no-daemon`, { cwd: android, env, stdio: 'inherit' })
else execFileSync(gradlew, ['assembleRelease', '--no-daemon'], { cwd: android, env, stdio: 'inherit' })

const gradle = readFileSync(join(android, 'app', 'build.gradle'), 'utf8')
const version = gradle.match(/versionName\s+"([^"]+)"/)?.[1] || 'dev'
const built = join(android, 'app', 'build', 'outputs', 'apk', 'release', signed ? 'app-release.apk' : 'app-release-unsigned.apk')
if (!existsSync(built)) fail(`The build finished but ${built} was not found.`)
mkdirSync(join(root, 'release'), { recursive: true })
const target = join(root, 'release', `janai-staff-${version}${signed ? '' : '-unsigned'}.apk`)
copyFileSync(built, target)
console.log(`\nAPK ready: ${target}`)
