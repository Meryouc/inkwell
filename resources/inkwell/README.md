# Inkwell — branding assets

- `inkwell-icon.svg` — the master icon, 256×256, with a quill, paper-cream
  rounded square background, and "Inkwell" wordmark in serif italic.

## Generating platform icons

The Electron installer wants per-platform icon formats. To regenerate them from
the SVG, install `sharp` and `electron-icon-builder` (or use ImageMagick), then:

```bash
# PNG sizes
for size in 16 32 48 64 128 256 512 1024; do
  npx sharp-cli -i inkwell-icon.svg -o inkwell-${size}.png resize ${size} ${size}
done

# Windows .ico
npx png-to-ico inkwell-16.png inkwell-32.png inkwell-48.png inkwell-64.png \
  inkwell-128.png inkwell-256.png > inkwell.ico

# macOS .icns
iconutil --convert icns --output inkwell.icns inkwell.iconset
```

For development the SVG alone is enough — Electron's `BrowserWindow` accepts a
PNG path via `icon:`, and the Welcome screen + About dialog use the SVG
inline.
