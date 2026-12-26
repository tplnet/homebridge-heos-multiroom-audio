// Test coverage with the built-in runner of Node.js (no extra dependency): node scripts/coverage.mjs <test files or patterns>
// Runs the tests, fails like them, and shows a summary (on GitHub on the page of the workflow run).
// The coverage is only information, there is no minimum value.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FOLDERS = ['dist', 'homebridge-ui'];

/** Path in the repository; Node.js may report the compiled file or, with source maps, the source file. */
const nameOf = (path) => relative(root, path).split(sep).join('/').replace(/^src\/(.*)\.ts$/, 'dist/$1.js');

/** Reporter for `node --test`: the coverage as a Markdown table. */
export default async function* summary(events) {
    for await (const event of events) {
        if (event.type !== 'test:coverage') {
            continue;
        }
        const { files, totals } = event.data.summary;
        const percent = (value) => `${value.toFixed(1)} %`;
        const row = (name, file) => `| ${name} | ${percent(file.coveredLinePercent)} | ${percent(file.coveredBranchPercent)} |\n`;
        const loaded = new Set(files.map((file) => nameOf(file.path)));
        const missing = FOLDERS
            .flatMap((folder) => readdirSync(join(root, folder), { recursive: true }).map((file) => nameOf(join(root, folder, file))))
            .filter((file) => file.endsWith('.js') && !loaded.has(file))
            .sort();

        yield '### Test coverage\n\n| | Lines | Branches |\n| --- | ---: | ---: |\n' + row('**All files loaded by the tests**', totals);
        yield '\n<details><summary>Files, lowest coverage first</summary>\n\n| File | Lines | Branches |\n| --- | ---: | ---: |\n';
        for (const file of [...files].sort((a, b) => a.coveredLinePercent - b.coveredLinePercent)) {
            yield row(nameOf(file.path), file);
        }
        yield '\n</details>\n';
        if (missing.length > 0) {
            yield `\nNot loaded by any test, not part of the numbers above: ${missing.map((file) => `\`${file}\``).join(', ')}\n`;
        }
    }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const { status } = spawnSync(process.execPath, [
        '--test',
        '--test-concurrency=1',
        '--experimental-test-coverage',
        ...['src/**', ...FOLDERS.map((folder) => `${folder}/**`)].map((pattern) => `--test-coverage-include=${pattern}`),
        '--test-reporter=spec', '--test-reporter-destination=stdout',
        `--test-reporter=${new URL(import.meta.url).href}`, `--test-reporter-destination=${process.env.GITHUB_STEP_SUMMARY || 'stdout'}`,
        ...process.argv.slice(2),
    ], { cwd: root, stdio: 'inherit' });
    process.exit(status ?? 1);
}
