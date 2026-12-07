# LOG Agencia Digital — Landing con Scroll-Driven Video Scrubbing

Estructura:
```
index.html
css/style.css
js/main.js
videos/video1.mp4  (rascacielos)
videos/video2.mp4  (vestíbulo con logo)
videos/video3.mp4  (sala de estrategia)
```
Ya incluye tus 3 videos re-codificados. Para probar en local NO abras el HTML con doble clic: usa un servidor
(`npx serve .` o `python3 -m http.server`) o súbelo a Vercel.

## 3 comandos FFmpeg (all-intra, `-g 1`) para tus archivos originales
```bash
ffmpeg -i Camera_moving_toward_skyscraper_f14318bd.mp4 -an -c:v libx264 -profile:v high -pix_fmt yuv420p -g 1 -keyint_min 1 -sc_threshold 0 -crf 20 -preset slow -movflags +faststart video1.mp4
ffmpeg -i "Cámara_avanzando_hacia_logo_agencia_c8e52e47.mp4" -an -c:v libx264 -profile:v high -pix_fmt yuv420p -g 1 -keyint_min 1 -sc_threshold 0 -crf 20 -preset slow -movflags +faststart video2.mp4
ffmpeg -i Camera_moving_toward_laptop_fc107b1b.mp4 -an -c:v libx264 -profile:v high -pix_fmt yuv420p -g 1 -keyint_min 1 -sc_threshold 0 -crf 20 -preset slow -movflags +faststart video3.mp4
```
- `-g 1 -keyint_min 1 -sc_threshold 0`: cada fotograma es keyframe => buscar un frame es instantáneo, hacia adelante y hacia atrás.
- `-an`: sin audio (menos peso). `-movflags +faststart`: metadatos al inicio.
- Más ligero: sube `-crf 20` a `-crf 24`.

## Línea de tiempo (editable en `T` dentro de js/main.js)
0–29 % video1 · 25–39 % Conector 1 (zoom 1.15 + blur + humo; corte oculto en 31.5 %) · 31.5–64 % video2 ·
60–73 % Conector 2 (fundido por negro/humo) · 64–90 % video3 · 90–97 % Conector 3 (oscurece, regresa al logo) · 90–100 % cierre/contacto.
