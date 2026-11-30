# QR Code Generator

Make a QR code for a website link. Choose a pattern, colors, and an optional logo, then download a PNG or SVG at any square size from 128 to 4096 pixels.

[Open the QR Code Generator](https://alexstrugacz.github.io/qr-code-generator/)

The site runs in your browser. It encodes the destination URL directly and keeps your links and logo files on your device.

## Run locally

Use Node 22 and run the following commands.

```sh
npm ci
npm run dev
```

Run `npm run build` for the static site in `dist/`, and `npm run preview` to check the production build.

## GitHub Pages

Set the repository’s Pages source to **GitHub Actions**. The Pages workflow builds and publishes on pushes to `main`. You can also run it from the Actions tab.
