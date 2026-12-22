# Making a release

A release is a tarball attached to a GitHub release. People install it by its address, with no registry account. Publishing to npm is a separate, later step.

You need Node 22.18 or later to build (the compiler runs TypeScript files directly), and Edge or Chrome for the browser checks. Using the package needs only Node 18 or later, or any bundler.

## Steps

1. Set the version in `package.json`. The tag will be `v` plus that version.

2. Install and check. Every line must pass. The repository has no lockfile, so a clean-install command that needs one will not run.

   ```bash
   npm install
   npm run build
   npm test
   npm run test:browser
   npm run size
   ```

3. Pack. This builds again and checks what is inside the tarball.

   ```bash
   npm run test:pack -- release
   ```

   It leaves `release/spacechild.love-glyphs-<version>.tgz`. That folder is in `.gitignore`.

4. Try the tarball in an empty project, away from this folder.

   ```bash
   mkdir try && cd try && npm init -y
   npm install /path/to/release/spacechild.love-glyphs-<version>.tgz react react-dom
   node --input-type=module -e "import { STATES, toSvg, developmentSigil } from '@spacechild.love/glyphs'; import '@spacechild.love/glyphs/react'; console.log(STATES.length, toSvg(developmentSigil).length)"
   ```

   It should print `9` and a length.

5. Commit, tag and push.

   ```bash
   git commit -am "v<version>"
   git tag v<version>
   git push origin main v<version>
   ```

6. Make the GitHub release and attach the tarball.

   ```bash
   gh release create v<version> release/spacechild.love-glyphs-<version>.tgz --title "v<version>" --notes "See README."
   ```

7. Check the address the README gives. It must download and install.

   ```bash
   npm install https://github.com/spacechild-labs/spacechild-glyphs/releases/download/v<version>/spacechild.love-glyphs-<version>.tgz
   ```

8. Write down the tarball's sha256 in the release notes, so a copy can be checked.

   ```bash
   sha256sum release/spacechild.love-glyphs-<version>.tgz
   ```

## npm, when the time comes

It needs an npm account that owns the `@spacechild` scope. A scoped package is private unless told otherwise.

```bash
npm publish release/spacechild.love-glyphs-<version>.tgz --access public
```

Publish the same tarball that is attached to the GitHub release, not a new pack.

## What is in the tarball

`dist` (modules, types, `motion.css`, `manifest.json`, the SVG files, `preview.html`), `source`, `spec`, `examples`, `docs`, `LICENSE`, `NOTICE`, `README.md`. Not the compiler, the TypeScript sources or the tests.
