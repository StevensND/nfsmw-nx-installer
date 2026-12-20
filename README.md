# NFSMW-NX Installer

The installer page of [NFSMW-NX](https://github.com/StevensND/nfsmw-nx), the native Nintendo Switch port of Need for
Speed: Most Wanted: **https://stevensnd.github.io/nfsmw-nx-installer/**

You give it your own copy of the Xbox 360 game (an ISO, or the extracted disc with its `default.xex`) and it gives you
a zip ready to extract into `sdmc:/switch/`. Everything runs in your browser: the game files never leave your
computer.

## What it does

1. Identifies the edition by the SHA-256 of `default.xex` in `release/manifest.json`. One NRO runs every edition in
   that list. When that fingerprint is unknown, it decompresses the
   executable and uses the fingerprint of its image: the same program rebuilt by another tool (without encryption
   or compression, as fan translations often do) is still recognised. Known one-word patches of fan translations
   are put back before that fingerprint is taken, and pick the build compiled with them (the Polish translation
   turns cutscene subtitles on this way).
2. Downloads that NRO and checks its SHA-256.
3. Copies the game files into the zip (first installation), or only reads them (update: program, settings and shaders).
4. Finds the shader containers in the disc files and makes `deko3d_glsl.bin` from them: the Xbox 360 microcode to HLSL
   (XenosRecomp), to SPIR-V (DXC), to the GLSL the console compiles (SPIRV-Cross and the Python tools of `py/`, run in
   Pyodide). The program has no shaders of the game inside.
5. Compiles that GLSL for the Switch into `deko3d_shaders.bin`, with the console's own shader compiler (uam), so the game
   does not stop to compile each shader the first time it is drawn. `release/variants.txt` lists which variants.
6. Streams the zip to disk through the service worker, so a package of several GB never has to fit in memory.

The page and the downloaded program are cached by the service worker: after the first visit it also works without a
connection.

## Layout

| Path | Contents |
|---|---|
| `index.html`, `app.js` | The page and its interface (nine languages, `lib/i18n.js`) |
| `worker.js` | Builds the package off the main thread |
| `sw.js` | Offline cache and the download stream |
| `lib/` | ISO and XEX readers, shader container scanner, shader translation, MEGA link, zip writer |
| `music.js`, `music.json` | The page that links a MEGA folder with the console (opened by the QR code of the game's menu) |
| `glsl_worker.js`, `py/` | The shader translation in parallel, and its Python tools |
| `uam_worker.js`, `lib/variants.js` | The shaders compiled for the Switch, in parallel |
| `vendor/` | Pyodide, NumPy and megajs |
| `wasm/` | WebAssembly builds of the shader translators, DXC, SPIRV-Cross, uam and the LZX decoder; `wasm/src` has the sources of the new ones |
| `release/` | The list of builds, the configuration file that goes into the zip, and the licenses of the NRO |
| `test/` | Node scripts that run the same code as the page |

The sources of the other modules are in `shaders/` of the source repository.

## Deployment

The NRO is not stored here. It is an asset of a release of
[StevensND/nfsmw-nx](https://github.com/StevensND/nfsmw-nx/releases), `nfsmw-nx.nro`, the same one for every edition.
The workflow in `.github/workflows/deploy.yml` downloads it from
the latest release, checks its SHA-256 against the list, and publishes the page on GitHub Pages. It runs on every
push to `main`; after publishing a new release, run it by hand from the Actions tab. Pages must be set to deploy
from GitHub Actions (Settings > Pages > Source).

To publish a new version, put the new SHA-256 of the NRO in every entry of `release/manifest.json`. To add an edition,
add its entry with the SHA-256 of its executable, and then the fingerprint of the decompressed image (`image_sha256`, and
`patches` when the executable carries a known patch):

```sh
node test/image_fingerprints.mjs <default.xex>... --write
```

## Testing locally

Put `nfsmw-nx.nro` in `release/` and serve the folder (any static server works; this one sets the right MIME types):

```sh
python serve.py 8193
```

Then open http://127.0.0.1:8193/. The same code runs in Node:

```sh
node test/package_node.mjs <extracted game folder> <output zip>
node test/single_nro_node.mjs <extracted game folder> <output update zip>
node test/rebuilt_executables_node.mjs <PAL English default.xex> <Polish default.xex> <PAL Spanish default.xex>
```

## License

GPL-3.0 (see [LICENSE](LICENSE)). Third-party components are listed in [NOTICES.md](NOTICES.md).

Need for Speed and Need for Speed: Most Wanted are trademarks of Electronic Arts Inc. This project is not affiliated
with or endorsed by Electronic Arts, Nintendo or Microsoft.
