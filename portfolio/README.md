# Portfolio page

Portfolio of Léo Deschaux-Beaume — gameplay and engine programmer, with concept art, 3D art, animation and sound design.

Served at <https://leodeschaux.github.io/portfolio/>.

## Stack

Static HTML, CSS and JavaScript. No build step, no framework, no external requests. Fonts, images and icons are self-hosted.

```
index.html                  portfolio markup and English copy
assets/css/style.css        design tokens, layout, components, responsive rules
assets/js/main.js           French translations, language switch, galleries,
                            lightbox, mobile menu, scroll reveals, copy email
assets/fonts/               self-hosted woff2 (Bricolage Grotesque,
                            Instrument Sans, Instrument Serif)
assets/img/                 optimised webp screenshots, gifs, favicon, og image
```

## Local preview

From this directory:

```sh
python3 -m http.server 8765
```

Then open <http://localhost:8765/>. To preview the whole site with the homepage links, serve the repository root instead and open <http://localhost:8765/portfolio/>.

## Editing

- English copy lives in `index.html`. Text nodes use `data-i18n="key"`; headings with an italic serif accent use `data-i18n-html="key"`.
- French copy lives in the `fr` object at the top of `assets/js/main.js`. Missing keys fall back to English.
- Image alt text is stored per language in `data-alt-en` / `data-alt-fr`.
- Colours and fonts are set in the `:root` block of `assets/css/style.css`.
- Galleries, lightbox and language toggle are automatic: each project is an `<article class="project" data-project="pX">` with a `.frame` button and `.thumb` buttons carrying `data-full`.

## Deployment

Pushing to `main` publishes the repository through GitHub Pages. The page is reachable at `/portfolio/`.

If the domain or path changes, update the canonical, Open Graph and JSON-LD URLs in `index.html`.

## Credits

All games, screenshots, pixel art and illustrations © Léo Deschaux-Beaume, unless credited on the individual itch.io pages. Party Intruder and the jam games were made with their respective teams; their pages are linked from the portfolio.

Fonts are Bricolage Grotesque, Instrument Sans and Instrument Serif, licensed under the SIL Open Font License.
